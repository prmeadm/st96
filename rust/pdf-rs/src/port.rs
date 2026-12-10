//! The Rust port of `crm/server/cabinet/pdf.ts`.
//!
//! The layout is a line-by-line port of the TypeScript: the same coordinates (PDF, origin at
//! the bottom-left, y grows up), the same font sizes, the same brand colours, the same
//! `wrap`/`fit` paths and the same pdf-lib line breaking that `drawText({ maxWidth })` applies.
//! Drawing goes through [`krilla`], whose surface has a top-left origin, so every y is flipped
//! once in [`Canvas::top`].
//!
//! The contract with the original is the *document the client sees* and the *error classes*,
//! not the bytes (ADR-002): the pdf-lib serializer, its non-subsetted 876 KB font and its
//! PNG re-encoding are replaced by krilla's subsetting, so `renderPdf(0)` still fails with a
//! `TypeError`, but two runs of the original differ in bytes too (`CreationDate`).
//!
//! A result travels to JS as the `{"$bytes": [...]}` marker of the rust-anything protocol,
//! which `index.cjs` revives into a `Uint8Array`; the signatures in `src/lib.rs` are generated
//! from this file, and for any return type the generator keeps the JSON transport.

#![forbid(unsafe_code)]

mod pinned;
#[path = "port/offer_labels.rs"]
mod offer_labels;

use std::cell::RefCell;
use std::collections::HashMap;

use krilla::Document;
use krilla::action::LinkAction;
use krilla::annotation::{Annotation, LinkAnnotation, Target};
use krilla::color::rgb;
use krilla::geom::{PathBuilder, Point, Rect};
use krilla::image::Image;
use krilla::num::NormalizedF32;
use krilla::page::PageSettings;
use krilla::paint::{Fill, Stroke};
use krilla::surface::Surface;
use krilla::text::{Font, GlyphId, KrillaGlyph};
use serde::ser::SerializeMap;
use serde::{Serialize, Serializer};
use serde_json::Value;

use crate::js;

// ---- page geometry and brand ---------------------------------------------------------------

const PAGE_W: f32 = 595.28;
const PAGE_H: f32 = 841.89;
const LEFT: f32 = 48.0;
const RIGHT: f32 = PAGE_W - 48.0;

/// Height pdf-lib uses for the second and later lines of one `drawText` call (`PDFPage.lineHeight`).
const LINE_HEIGHT: f32 = 24.0;

const OFFER_URL: &str = "https://st96.by/offer";

/// `OFFER_DATE_LABEL`/`OFFER_DATE_LABEL_EN` из `crm/shared/offer.ts`.
/// build.rs перегенерирует `port/offer_labels.rs` из источника при каждой сборке
/// в репо; константы ниже — fallback для сборки вне репо и сверка через тест.
const OFFER_DATE_LABEL: &str = "06 декабря 2026 г";
const OFFER_DATE_LABEL_EN: &str = "December 6, 2026";

/// Активный label оферты: из build.rs-перегенерированного источника, с fallback на
/// локальные константы, и EN-вариант для англоязычных документов (оригинал использовал
/// русскую метку и в EN — P3 ревью, исправлено вместе с источником).
fn offer_label(en: bool) -> &'static str {
    let ru = if offer_labels::OFFER_DATE_LABEL.is_empty() { OFFER_DATE_LABEL } else { offer_labels::OFFER_DATE_LABEL };
    let en_label = if offer_labels::OFFER_DATE_LABEL_EN.is_empty() { OFFER_DATE_LABEL_EN } else { offer_labels::OFFER_DATE_LABEL_EN };
    if en { en_label } else { ru }
}

const INTER_TTF: &[u8] = include_bytes!("../assets/inter.ttf");
const SIGNATURE_PNG: &[u8] = include_bytes!("../assets/signature.png");

const TYPE_ERROR: &str = "TypeError: ";

/// An 8-bit colour as a PDF viewer shows it.
type Rgb = [u8; 3];

// `rgb(0.035, 0.035, 0.043)` and friends from pdf.ts, rounded to 8 bits: a viewer stores the
// components as `round(v * 255)`, which is what these values are (`9/255 = 0.0353`).
const INK: Rgb = [9, 9, 11];
const DIM: Rgb = [107, 107, 115];
const FAINT: Rgb = [158, 158, 166];
const ACID: Rgb = [216, 255, 63];
const RULE: Rgb = [209, 209, 209];

// ---- the JS value model --------------------------------------------------------------------

/// A JS value as the port sees it: `undefined` and `null` stay distinct, a `Date` keeps the ISO
/// string the recorder wrote for it, and a `Uint8Array` its bytes.
#[derive(Clone, Debug)]
enum Js {
    Undef,
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Js>),
    Obj(Vec<(String, Js)>),
    Bytes(Vec<u8>),
    Date(String),
}

fn marker<'a>(o: &'a serde_json::Map<String, Value>, key: &str) -> Option<&'a Value> {
    if o.len() == 1 { o.get(key) } else { None }
}

fn bytes_of(value: &Value) -> Vec<u8> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .map(|x| x.as_u64().and_then(|n| u8::try_from(n).ok()).unwrap_or(0))
                .collect()
        })
        .unwrap_or_default()
}

fn js_from(value: &Value) -> Js {
    match value {
        Value::Null => Js::Null,
        Value::Bool(b) => Js::Bool(*b),
        Value::Number(n) => Js::Num(n.as_f64().unwrap_or(f64::NAN)),
        Value::String(s) => Js::Str(s.clone()),
        Value::Array(items) => Js::Arr(items.iter().map(js_from).collect()),
        Value::Object(o) => {
            if let Some(units) = marker(o, "$utf16").and_then(Value::as_array) {
                let units: Vec<u16> = units
                    .iter()
                    .map(|u| {
                        u.as_u64()
                            .and_then(|u| u16::try_from(u).ok())
                            .unwrap_or(0xFFFD)
                    })
                    .collect();
                return Js::Str(String::from_utf16_lossy(&units));
            }
            if let Some(text) = marker(o, "$num").and_then(Value::as_str) {
                return Js::Num(match text {
                    "NaN" => f64::NAN,
                    "Infinity" => f64::INFINITY,
                    "-Infinity" => f64::NEG_INFINITY,
                    "-0" => -0.0,
                    _ => f64::NAN,
                });
            }
            if marker(o, "$undefined").is_some() {
                return Js::Undef;
            }
            if let Some(items) = marker(o, "$bytes").or_else(|| marker(o, "$buffer")) {
                return Js::Bytes(bytes_of(items));
            }
            if let Some(text) = marker(o, "$date").and_then(Value::as_str) {
                return Js::Date(text.to_string());
            }
            if let Some(inner) = marker(o, "$object").and_then(Value::as_object) {
                return Js::Obj(inner.iter().map(|(k, v)| (k.clone(), js_from(v))).collect());
            }
            Js::Obj(o.iter().map(|(k, v)| (k.clone(), js_from(v))).collect())
        }
    }
}

impl Js {
    /// `d.key`: a property read. Reading a property of `null` or `undefined` throws in JS.
    fn get(&self, key: &str) -> Result<Js, String> {
        match self {
            Js::Obj(entries) => Ok(entries
                .iter()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.clone())
                .unwrap_or(Js::Undef)),
            Js::Arr(items) => {
                if key == "length" {
                    return Ok(Js::Num(items.len() as f64));
                }
                Ok(key
                    .parse::<usize>()
                    .ok()
                    .and_then(|i| items.get(i).cloned())
                    .unwrap_or(Js::Undef))
            }
            Js::Str(s) => {
                if key == "length" {
                    return Ok(Js::Num(s.encode_utf16().count() as f64));
                }
                Ok(Js::Undef)
            }
            Js::Null => Err(format!(
                "{TYPE_ERROR}Cannot read properties of null (reading '{key}')"
            )),
            Js::Undef => Err(format!(
                "{TYPE_ERROR}Cannot read properties of undefined (reading '{key}')"
            )),
            _ => Ok(Js::Undef),
        }
    }

    fn truthy(&self) -> bool {
        match self {
            Js::Undef | Js::Null => false,
            Js::Bool(b) => *b,
            Js::Num(n) => *n != 0.0 && !n.is_nan(),
            Js::Str(s) => !s.is_empty(),
            Js::Arr(_) | Js::Obj(_) | Js::Bytes(_) | Js::Date(_) => true,
        }
    }

    /// JS `String(v)`.
    fn js_string(&self) -> String {
        match self {
            Js::Undef => "undefined".into(),
            Js::Null => "null".into(),
            Js::Bool(b) => if *b { "true" } else { "false" }.into(),
            Js::Num(n) => js::number_to_string(*n),
            Js::Str(s) => s.clone(),
            Js::Arr(items) => items
                .iter()
                .map(|x| match x {
                    Js::Undef | Js::Null => String::new(),
                    other => other.js_string(),
                })
                .collect::<Vec<_>>()
                .join(","),
            Js::Obj(_) | Js::Bytes(_) => "[object Object]".into(),
            Js::Date(s) => s.clone(),
        }
    }

    /// JS `Number(v)`.
    fn to_number(&self) -> f64 {
        match self {
            Js::Undef => f64::NAN,
            Js::Null => 0.0,
            Js::Bool(b) => f64::from(i32::from(*b)),
            Js::Num(n) => *n,
            Js::Str(s) => str_to_number(s),
            Js::Arr(_) => str_to_number(&self.js_string()),
            Js::Obj(_) | Js::Bytes(_) | Js::Date(_) => f64::NAN,
        }
    }

    fn as_object(&self) -> Option<&[(String, Js)]> {
        match self {
            Js::Obj(entries) => Some(entries),
            _ => None,
        }
    }
}

/// JS `Number(string)`, for the few places the port needs it.
fn str_to_number(s: &str) -> f64 {
    let t = js_trim(s);
    if t.is_empty() {
        return 0.0;
    }
    if let Some(hex) = t.strip_prefix("0x").or_else(|| t.strip_prefix("0X")) {
        return i64::from_str_radix(hex, 16).map_or(f64::NAN, |n| n as f64);
    }
    match t.as_str() {
        "Infinity" | "+Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        _ => t.parse::<f64>().unwrap_or(f64::NAN),
    }
}

fn js_is_space(c: char) -> bool {
    matches!(
        c,
        ' ' | '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | '\u{00A0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200A}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202F}'
                | '\u{205F}'
                | '\u{3000}'
                | '\u{FEFF}'
    )
}

fn js_trim(s: &str) -> String {
    s.trim_matches(js_is_space).to_string()
}

// ---- text measurement ----------------------------------------------------------------------

thread_local! {
    /// The shaped text, cached: `drawText` and the measurement share one shaping, and the
    /// layout measures the same strings several times.
    static RUNS: RefCell<HashMap<String, std::rc::Rc<Run>>> = RefCell::new(HashMap::new());
    /// The built-in facsimile, decoded and deflated once per thread: krilla caches the encoded
    /// stream inside the `Image`, so reusing the instance keeps the 600x563 signature out of
    /// every document's critical path.
    static SIGNATURE_IMAGE: RefCell<Option<Image>> = const { RefCell::new(None) };
    /// The rustybuzz face over the embedded Inter.
    static FACE: RefCell<Option<rustybuzz::Face<'static>>> = const { RefCell::new(None) };
}

/// A shaped run of text: the glyphs and their summed, un-kerned advances in font units.
struct Run {
    glyphs: Vec<KrillaGlyph>,
    advance_units: i64,
    /// Per glyph, whether the font has no glyph for it (`.notdef`).
    missing: Vec<bool>,
}

fn with_face<R>(f: impl FnOnce(&rustybuzz::Face<'static>) -> R) -> R {
    FACE.with(|cell| {
        let mut slot = cell.borrow_mut();
        if slot.is_none() {
            *slot = rustybuzz::Face::from_slice(INTER_TTF, 0);
        }
        match slot.as_ref() {
            Some(face) => f(face),
            None => unreachable!("the embedded Inter font always parses"),
        }
    })
}

fn units_per_em() -> f32 {
    with_face(|face| face.units_per_em() as f32)
}

fn advance_of(face: &rustybuzz::Face<'static>, glyph_id: u32) -> i64 {
    let glyph = rustybuzz::ttf_parser::GlyphId(u16::try_from(glyph_id).unwrap_or(0));
    face.glyph_hor_advance(glyph).map_or(0, i64::from)
}

/// Shapes a line of text into the glyphs pdf-lib would embed.
///
/// The advances are the font's own (hmtx) advances, not the positioned ones: pdf-lib writes a
/// `/W` array of the un-kerned glyph widths and shows the text with a single `Tj`, so PDF
/// viewers advance each glyph without kerning, and `widthOfTextAtSize` sums those same widths.
fn shape_run(text: &str) -> std::rc::Rc<Run> {
    /// Documents share their layout strings, but amounts, names and numbers differ per
    /// document: the cache is dropped once it holds this many entries so a long-running
    /// server's memory stays bounded.
    const CACHE_LIMIT: usize = 4096;

    RUNS.with(|cache| {
        if let Some(run) = cache.borrow().get(text) {
            return run.clone();
        }
        if cache.borrow().len() >= CACHE_LIMIT {
            cache.borrow_mut().clear();
        }
        let upem = units_per_em();
        let run = std::rc::Rc::new(with_face(|face| {
            let mut buffer = rustybuzz::UnicodeBuffer::new();
            buffer.push_str(text);
            buffer.guess_segment_properties();
            buffer.set_direction(rustybuzz::Direction::LeftToRight);
            let shaped = rustybuzz::shape(face, &[], buffer);
            let infos = shaped.glyph_infos();
            let count = infos.len();
            let mut glyphs = Vec::with_capacity(count);
            let mut missing = Vec::with_capacity(count);
            let mut advance_units = 0i64;
            for (index, info) in infos.iter().enumerate() {
                let start = (info.cluster as usize).min(text.len());
                let mut next = index + 1;
                while next < count && infos[next].cluster == info.cluster {
                    next += 1;
                }
                let end = if next < count {
                    (infos[next].cluster as usize).min(text.len())
                } else {
                    text.len()
                };
                let (start, end) = if end < start {
                    (end, start)
                } else {
                    (start, end)
                };
                let advance = advance_of(face, info.glyph_id);
                advance_units += advance;
                // pdf-lib leaves the `.notdef` glyph out of the font's `/W` array, so a viewer
                // advances it by the default 1000/1000 em — the port draws the same box at the
                // same place by using one em here; the *measurement* keeps the font's advance
                // (that is what `widthOfTextAtSize` sums, with or without a glyph).
                let drawn_advance = if info.glyph_id == 0 {
                    1.0
                } else {
                    advance as f32 / upem
                };
                glyphs.push(KrillaGlyph::new(
                    GlyphId::new(info.glyph_id),
                    drawn_advance,
                    0.0,
                    0.0,
                    0.0,
                    start..end,
                    None,
                ));
                missing.push(info.glyph_id == 0);
            }
            Run {
                glyphs,
                advance_units,
                missing,
            }
        }));
        cache.borrow_mut().insert(text.to_string(), run.clone());
        run
    })
}

/// `font.widthOfTextAtSize(s, size)` as pdf-lib computes it: every glyph's advance scaled to
/// 1000 units per em, summed, then scaled to `size` (kerning is not part of it, because the
/// document it produces does not kern either).
fn width_of_text(s: &str, size: f32) -> f32 {
    if s.is_empty() {
        return 0.0;
    }
    let run = shape_run(s);
    let scale = 1000.0 / f64::from(units_per_em());
    let total = run.advance_units as f64 * scale;
    (total * (f64::from(size) / 1000.0)) as f32
}

/// The width a run of glyphs is drawn with, in points.
fn advance_of_glyphs(run: &Run, range: std::ops::Range<usize>, size: f32) -> f32 {
    run.glyphs[range]
        .iter()
        .map(|glyph| glyph.x_advance * size)
        .sum()
}

// ---- pdf-lib text semantics ----------------------------------------------------------------

/// pdf-lib `cleanText`: tabs and U+0085/U+2028/U+2029 become four spaces, `\b` and `\v` vanish.
fn clean_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\t' | '\u{0085}' | '\u{2028}' | '\u{2029}' => out.push_str("    "),
            '\u{0008}' | '\u{000B}' => {}
            other => out.push(other),
        }
    }
    out
}

/// One chunk of pdf-lib's `breakTextIntoLines`: a newline, or a word together with its trailing
/// space (the regex is `(\n|\f|\r|\u000B)|((.*?)(\$|\ ))`).
enum Chunk<'a> {
    Newline,
    Word(&'a str),
}

fn chunks(text: &str) -> Vec<Chunk<'_>> {
    let mut out = Vec::new();
    let mut start = 0;
    for (i, c) in text.char_indices() {
        match c {
            '\n' | '\u{0C}' | '\r' => {
                if start < i {
                    out.push(Chunk::Word(&text[start..i]));
                }
                out.push(Chunk::Newline);
                start = i + c.len_utf8();
            }
            ' ' => {
                out.push(Chunk::Word(&text[start..i + 1]));
                start = i + 1;
            }
            _ => {}
        }
    }
    if start < text.len() {
        out.push(Chunk::Word(&text[start..]));
    }
    out
}

/// pdf-lib `breakTextIntoLines(text, [' '], maxWidth, widthOfTextAtSize)`: greedy, per chunk,
/// with the chunk's own width added to the line's width (kerning across a chunk boundary is
/// ignored, exactly as the original does).
fn break_text_into_lines(text: &str, max_w: f32, size: f32) -> Vec<String> {
    let cleaned = clean_text(text);
    let mut lines: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut cur_w = 0.0f32;
    for chunk in chunks(&cleaned) {
        match chunk {
            Chunk::Newline => {
                if !cur.is_empty() {
                    lines.push(std::mem::take(&mut cur));
                }
                cur_w = 0.0;
            }
            Chunk::Word(word) => {
                let width = width_of_text(word, size);
                if cur_w + width > max_w {
                    if !cur.is_empty() {
                        lines.push(std::mem::take(&mut cur));
                    }
                    cur_w = 0.0;
                }
                cur.push_str(word);
                cur_w += width;
            }
        }
    }
    if !cur.is_empty() {
        lines.push(cur);
    }
    lines
}

/// `wrap` from pdf.ts: `s.split(/\s+/).filter(Boolean)` then greedily join with single spaces.
fn wrap(text: &str, max_w: f32, size: f32) -> Vec<String> {
    let mut words: Vec<&str> = Vec::new();
    let mut start: Option<usize> = None;
    for (i, c) in text.char_indices() {
        if js_is_space(c) {
            if let Some(from) = start.take() {
                words.push(&text[from..i]);
            }
        } else if start.is_none() {
            start = Some(i);
        }
    }
    if let Some(from) = start {
        words.push(&text[from..]);
    }
    let mut rows: Vec<String> = Vec::new();
    let mut cur = String::new();
    for word in words {
        let next = if cur.is_empty() {
            word.to_string()
        } else {
            format!("{cur} {word}")
        };
        if width_of_text(&next, size) > max_w && !cur.is_empty() {
            rows.push(std::mem::replace(&mut cur, word.to_string()));
        } else {
            cur = next;
        }
    }
    if !cur.is_empty() {
        rows.push(cur);
    }
    rows
}

/// `fit` from pdf.ts: cut the string in UTF-16 code units (as `String.prototype.slice` does)
/// until it fits together with an ellipsis, then append it.
fn fit(text: &str, max_w: f32, size: f32) -> String {
    if width_of_text(text, size) <= max_w {
        return text.to_string();
    }
    let mut units: Vec<u16> = text.encode_utf16().collect();
    while units.len() > 4 {
        let mut candidate = String::from_utf16_lossy(&units);
        candidate.push('…');
        if width_of_text(&candidate, size) <= max_w {
            break;
        }
        units.pop();
    }
    let mut out = String::from_utf16_lossy(&units);
    out.push('…');
    out
}

// ---- Intl.NumberFormat and toLocaleDateString ----------------------------------------------

fn group_thousands(digits: &str, sep: char) -> String {
    let len = digits.chars().count();
    let mut out = String::with_capacity(len + len / 3);
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (len - i).is_multiple_of(3) {
            out.push(sep);
        }
        out.push(c);
    }
    out
}

/// The non-negative value of `n` with exactly `frac_digits` decimals, rounded half away from
/// zero on the exact decimal expansion of the double (ECMA-402's default `halfExpand`).
fn fixed_decimal(n: f64, frac_digits: usize) -> String {
    let exact = format!("{:.*}", frac_digits + 25, n);
    let (int_part, frac_part) = exact.split_once('.').unwrap_or((exact.as_str(), ""));
    let mut int_digits: Vec<u8> = int_part.bytes().map(|b| b.saturating_sub(b'0')).collect();
    let mut frac: Vec<u8> = frac_part
        .bytes()
        .take(frac_digits + 1)
        .map(|b| b.saturating_sub(b'0'))
        .collect();
    frac.resize(frac_digits, 0);
    let round_up = frac_part
        .as_bytes()
        .get(frac_digits)
        .is_some_and(|&d| d >= b'5');
    if round_up {
        let mut i = frac_digits;
        loop {
            if i == 0 {
                let mut j = int_digits.len();
                loop {
                    if j == 0 {
                        int_digits.insert(0, 1);
                        break;
                    }
                    j -= 1;
                    if int_digits[j] == 9 {
                        int_digits[j] = 0;
                    } else {
                        int_digits[j] += 1;
                        break;
                    }
                }
                break;
            }
            i -= 1;
            if frac[i] == 9 {
                frac[i] = 0;
            } else {
                frac[i] += 1;
                break;
            }
        }
    }
    while int_digits.len() > 1 && int_digits[0] == 0 {
        int_digits.remove(0);
    }
    let int_text: String = int_digits.iter().map(|d| char::from(b'0' + d)).collect();
    if frac_digits == 0 {
        return int_text;
    }
    let frac_text: String = frac.iter().map(|d| char::from(b'0' + d)).collect();
    format!("{int_text}.{frac_text}")
}

/// `new Intl.NumberFormat(locale).format(n)`: up to three decimals, trailing zeros dropped.
fn intl_number(n: f64, en: bool) -> String {
    let (nan, sep, point) = if en {
        ("NaN", ',', '.')
    } else {
        // CLDR formats the Russian word for NaN as "не число" with a no-break space.
        ("не\u{00A0}число", '\u{00A0}', ',')
    };
    if n.is_nan() {
        return nan.to_string();
    }
    if n.is_infinite() {
        return if n > 0.0 { "∞" } else { "-∞" }.to_string();
    }
    let sign = if n.is_sign_negative() { "-" } else { "" };
    let raw = fixed_decimal(n.abs(), 3);
    let (int_text, frac_text) = raw.split_once('.').unwrap_or((raw.as_str(), "000"));
    let frac = frac_text.trim_end_matches('0');
    let grouped = group_thousands(int_text, sep);
    if frac.is_empty() {
        format!("{sign}{grouped}")
    } else {
        format!("{sign}{grouped}{point}{frac}")
    }
}

/// `money` from pdf.ts: two decimals, grouped, then a space and the currency.
fn money(n: f64, currency: &str, en: bool) -> String {
    let (nan, sep, point) = if en {
        ("NaN", ',', '.')
    } else {
        // CLDR formats the Russian word for NaN as "не число" with a no-break space.
        ("не\u{00A0}число", '\u{00A0}', ',')
    };
    let body = if n.is_nan() {
        nan.to_string()
    } else if n.is_infinite() {
        if n > 0.0 { "∞" } else { "-∞" }.to_string()
    } else {
        let sign = if n.is_sign_negative() { "-" } else { "" };
        let raw = fixed_decimal(n.abs(), 2);
        let (int_text, frac_text) = raw.split_once('.').unwrap_or((raw.as_str(), "00"));
        format!("{sign}{}{point}{frac_text}", group_thousands(int_text, sep))
    };
    format!("{body} {currency}")
}

// ---- V8 date parsing and toLocaleDateString ------------------------------------------------

/// Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn digits_at(s: &[u8], at: usize, len: usize) -> Option<i64> {
    let slice = s.get(at..at + len)?;
    let mut value = 0i64;
    for &b in slice {
        if !b.is_ascii_digit() {
            return None;
        }
        value = value * 10 + i64::from(b - b'0');
    }
    Some(value)
}

/// `new Date(string)` for the ISO 8601 forms the original is given, with V8's day rollover
/// (`2026-02-30` is 2026-03-02). Anything V8's parser answers with an invalid date is `None`.
fn parse_date_ms(text: &str) -> Option<f64> {
    let s = js_trim(text);
    let bytes = s.as_bytes();
    if bytes.len() < 10 || bytes.get(4) != Some(&b'-') || bytes.get(7) != Some(&b'-') {
        return None;
    }
    let year = digits_at(bytes, 0, 4)?;
    let month = digits_at(bytes, 5, 2)?;
    let day = digits_at(bytes, 8, 2)?;
    if !(1..=12).contains(&month) || day < 1 {
        return None;
    }
    let mut ms = 0f64;
    let mut offset_minutes = 0i64;
    let rest = &bytes[10..];
    if !rest.is_empty() {
        if !matches!(rest[0], b'T' | b't' | b' ') {
            return None;
        }
        let time = &rest[1..];
        let hour = time.get(0..2).and_then(|_| digits_at(time, 0, 2))?;
        if time.get(2) != Some(&b':') {
            return None;
        }
        let minute = digits_at(time, 3, 2)?;
        if hour > 23 || minute > 59 {
            return None;
        }
        let mut second = 0i64;
        let mut millis = 0i64;
        let mut at = 5;
        if time.get(at) == Some(&b':') {
            second = digits_at(time, at + 1, 2)?;
            if second > 59 {
                return None;
            }
            at += 3;
            if time.get(at) == Some(&b'.') {
                millis = digits_at(time, at + 1, 3)?;
                at += 4;
            }
        }
        ms = (hour * 3_600 + minute * 60 + second) as f64 * 1000.0 + millis as f64;
        match time.get(at) {
            Some(b'Z' | b'z') => {}
            Some(&sign @ (b'+' | b'-')) if at + 6 <= time.len() => {
                let oh = digits_at(time, at + 1, 2)?;
                let om = digits_at(time, at + 4, 2)?;
                offset_minutes = oh * 60 + om;
                if sign == b'-' {
                    offset_minutes = -offset_minutes;
                }
            }
            _ => {}
        }
    }
    let days = days_from_civil(year, month, 1) + (day - 1);
    Some(days as f64 * 86_400_000.0 + ms - (offset_minutes * 60_000) as f64)
}

/// `d.toLocaleDateString(locale)`: `26.11.2026` for `ru-RU`, `26/11/2026` for `en-GB`, and
/// `Invalid Date` for an invalid date. The recorder ran in UTC, so UTC is what reproduces it.
fn format_date_ms(ms: f64, en: bool) -> String {
    if !ms.is_finite() {
        return "Invalid Date".to_string();
    }
    let total = ms.floor() as i64;
    let days = total.div_euclid(86_400_000);
    let (year, month, day) = civil_from_days(days);
    if en {
        format!("{day:02}/{month:02}/{year:04}")
    } else {
        format!("{day:02}.{month:02}.{year:04}")
    }
}

/// The ISOs the recorder writes for a `Date` (`Invalid` for an invalid one).
fn date_marker_ms(iso: &str) -> Option<f64> {
    if iso == "Invalid" {
        return None;
    }
    parse_date_ms(iso)
}

// ---- the strings of the document -----------------------------------------------------------

/// `EXECUTOR` from pdf.ts, with `input.executor` spread over it. `vat` is not drawn by the
/// original and is not carried here.
struct Executor {
    name: String,
    unp: String,
    okpo: String,
    address: String,
    account: String,
    bank: String,
    swift: String,
    director: String,
    director_short: String,
    phone: String,
    email: String,
}

impl Executor {
    fn default() -> Self {
        Self {
            name: "ООО «КИНГСГАРДЕН»".to_string(),
            unp: "193999293".to_string(),
            okpo: "511800215000".to_string(),
            address: "220049, г. Минск, ул. Волгоградская, д.13, каб.213-155".to_string(),
            account: "BY06ALFA30122J89470010270000".to_string(),
            bank: "ЗАО «АЛЬФА-БАНК», ул. Сурганова, 43-47, 220013 г.".to_string(),
            swift: "ALFABY2X".to_string(),
            director: "Карпов Дмитрий Игоревич".to_string(),
            director_short: "Карпов Д.И.".to_string(),
            phone: "+375 (29) 954-51-51".to_string(),
            email: "hi@st96.by".to_string(),
        }
    }
}

/// `S.ru` / `S.en` from pdf.ts. `stamp` and `signature` are not drawn by the original.
struct Strings {
    invoice: &'static str,
    act: &'static str,
    receipt: &'static str,
    number: &'static str,
    from: &'static str,
    payer: &'static str,
    unp: &'static str,
    address: &'static str,
    bank: &'static str,
    account: &'static str,
    swift: &'static str,
    email: &'static str,
    order: &'static str,
    item: &'static str,
    qty: &'static str,
    amount: &'static str,
    total: &'static str,
    invoice_note: &'static str,
    valid_until: &'static str,
    purpose: &'static str,
    purpose_tail: &'static str,
    act_note: &'static str,
    act_unilateral: &'static str,
    offer_ref: &'static str,
    receipt_note: &'static str,
    executor: &'static str,
    director: &'static str,
    position: &'static str,
    offer: &'static str,
    customer: &'static str,
    generated: &'static str,
    default_item: &'static str,
    no_vat: &'static str,
}

const S_RU: Strings = Strings {
    invoice: "Счёт на оплату",
    act: "Акт оказанных услуг",
    receipt: "Электронный чек",
    number: "№",
    from: "от",
    payer: "Плательщик",
    unp: "УНП",
    address: "Адрес",
    bank: "Банк",
    account: "Р/с",
    swift: "SWIFT",
    email: "Email",
    order: "Заявка",
    item: "Наименование",
    qty: "Кол-во",
    amount: "Сумма",
    total: "Итого",
    invoice_note: "Оплата по счёту в течение 5 календарных дней.",
    valid_until: "Счёт действителен до",
    purpose: "Назначение платежа",
    purpose_tail: "Оказание услуг ST96 по заявке",
    act_note: "Услуги оказаны в полном объёме, претензий по объёму и качеству нет.",
    act_unilateral: "Акт сформирован и подписан Исполнителем в одностороннем порядке; двустороннее подписание не требуется (п. 6.1–6.2 Оферты).",
    offer_ref: "Основание: публичная оферта, редакция от",
    receipt_note: "Электронный чек сформирован на основании подтверждённой оплаты.",
    executor: "Исполнитель",
    director: "Директор",
    position: "Должность",
    offer: "Оплата счёта означает акцепт публичной оферты, редакция от",
    customer: "Заказчик",
    generated: "Документ сформирован автоматически",
    default_item: "Услуги ST96",
    no_vat: "НДС не облагается в связи с применением упрощённой системы налогообложения (подп. 1.2 п. 1 ст. 326 Налогового кодекса Республики Беларусь).",
};

const S_EN: Strings = Strings {
    invoice: "Invoice",
    act: "Service Completion Act",
    receipt: "E-receipt",
    number: "No.",
    from: "dated",
    payer: "Payer",
    unp: "Tax ID",
    address: "Address",
    bank: "Bank",
    account: "Account",
    swift: "SWIFT",
    email: "Email",
    order: "Order",
    item: "Description",
    qty: "Qty",
    amount: "Amount",
    total: "Total",
    invoice_note: "Pay by invoice within 5 calendar days.",
    valid_until: "Invoice valid until",
    purpose: "Payment reference",
    purpose_tail: "ST96 services, order",
    act_note: "Services were rendered in full; there are no claims regarding scope or quality.",
    act_unilateral: "The act is generated and signed by the Contractor unilaterally; bilateral signing is not required (Offer clauses 6.1–6.2).",
    offer_ref: "Basis: public offer, version of",
    receipt_note: "E-receipt generated on the basis of confirmed payment.",
    executor: "Contractor",
    director: "Director",
    position: "Position",
    offer: "Payment of this invoice constitutes acceptance of the public offer, version of",
    customer: "Customer",
    generated: "Document generated automatically",
    default_item: "ST96 services",
    no_vat: "VAT is not charged due to the application of the simplified taxation system (subpara. 1.2, para. 1, Art. 326 of the Tax Code of the Republic of Belarus).",
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Invoice,
    Act,
    Receipt,
}

impl Kind {
    fn title(self, s: &Strings) -> &'static str {
        match self {
            Kind::Invoice => s.invoice,
            Kind::Act => s.act,
            Kind::Receipt => s.receipt,
        }
    }
}

fn text_undefined_error() -> String {
    format!("{TYPE_ERROR}`text` must be of type `string`, but was actually of type `undefined`")
}

// ---- the drawing surface -------------------------------------------------------------------

/// A4 in krilla's coordinates: the origin is the top-left corner, y grows down, so
/// [`Canvas::top`] flips the pdf.ts y (origin at the bottom-left, y grows up).
struct Canvas<'a> {
    surface: Surface<'a>,
    font: Font,
    y: f32,
    /// Link annotations in krilla coordinates, added once the surface is finished.
    links: Vec<(Rect, String)>,
}

impl<'a> Canvas<'a> {
    fn top(&self, y: f32) -> f32 {
        PAGE_H - y
    }

    fn set_fill_color(&mut self, color: Rgb) {
        self.surface.set_stroke(None);
        self.surface.set_fill(Some(Fill {
            paint: rgb::Color::new(color[0], color[1], color[2]).into(),
            opacity: NormalizedF32::ONE,
            rule: Default::default(),
        }));
    }

    /// One `page.drawText(...)` of the original, with its `maxWidth` line breaking.
    ///
    /// A glyph the font does not have is drawn on its own so that the glyphs after it keep the
    /// coordinate pdf-lib gives them: inside one PDF text run the viewer advances a glyph by the
    /// font's `/W`, and krilla writes the real advance there while the original's `/W` has no
    /// entry for `.notdef` (see [`shape_run`]).
    fn draw_line(&mut self, text: &str, size: f32, color: Rgb, x: f32, y: f32) {
        if text.is_empty() {
            return;
        }
        let run = shape_run(text);
        if run.glyphs.is_empty() {
            return;
        }
        self.set_fill_color(color);
        let top = self.top(y);
        let mut cursor = x;
        let mut segment = 0;
        for (index, missing) in run.missing.iter().enumerate() {
            if !*missing {
                continue;
            }
            if segment < index {
                self.draw_glyph_segment(&run, segment..index, text, size, cursor, top);
                cursor += advance_of_glyphs(&run, segment..index, size);
            }
            self.draw_glyph_segment(&run, index..index + 1, text, size, cursor, top);
            cursor += run.glyphs[index].x_advance * size;
            segment = index + 1;
        }
        if segment < run.glyphs.len() {
            self.draw_glyph_segment(&run, segment..run.glyphs.len(), text, size, cursor, top);
        }
    }

    fn draw_glyph_segment(
        &mut self,
        run: &Run,
        range: std::ops::Range<usize>,
        text: &str,
        size: f32,
        x: f32,
        top: f32,
    ) {
        let glyphs = &run.glyphs[range];
        if glyphs.is_empty() {
            return;
        }
        self.surface.draw_glyphs(
            Point::from_xy(x, top),
            glyphs,
            self.font.clone(),
            text,
            size,
            false,
        );
    }

    /// A `page.drawText` without `maxWidth`: pdf-lib only splits on newline characters.
    fn draw_text_raw(&mut self, text: &str, size: f32, color: Rgb, x: f32, y: f32) {
        let cleaned = clean_text(text);
        for (i, line) in split_newlines(&cleaned).into_iter().enumerate() {
            self.draw_line(line, size, color, x, y - LINE_HEIGHT * i as f32);
        }
    }

    /// The `text()` helper of pdf.ts: `maxWidth: right - x`, then pdf-lib breaks the lines.
    fn text(&mut self, text: &str, size: f32, color: Rgb, x: f32) {
        let y = self.y;
        for (i, line) in break_text_into_lines(text, RIGHT - x, size)
            .into_iter()
            .enumerate()
        {
            self.draw_line(&line, size, color, x, y - LINE_HEIGHT * i as f32);
        }
    }

    /// The `line()` helper of pdf.ts: `text()` then `y -= size + 6`.
    fn line(&mut self, text: &str, size: f32, color: Rgb) {
        self.text(text, size, color, LEFT);
        self.y -= size + 6.0;
    }

    fn draw_rule(&mut self, x0: f32, x1: f32, y: f32, thickness: f32, color: Rgb) {
        let mut builder = PathBuilder::new();
        builder.move_to(x0, self.top(y));
        builder.line_to(x1, self.top(y));
        let Some(path) = builder.finish() else {
            return;
        };
        self.surface.set_fill(None);
        self.surface.set_stroke(Some(Stroke {
            paint: rgb::Color::new(color[0], color[1], color[2]).into(),
            width: thickness,
            ..Default::default()
        }));
        self.surface.draw_path(&path);
    }

    /// `page.drawRectangle({ x, y, width, height, color })`: a filled rectangle in pdf.ts
    /// coordinates, so `y` is its bottom edge.
    fn fill_rect(&mut self, x: f32, y: f32, width: f32, height: f32, color: Rgb) {
        let Some(rect) = Rect::from_ltrb(x, self.top(y + height), x + width, self.top(y)) else {
            return;
        };
        let mut builder = PathBuilder::new();
        builder.push_rect(rect);
        let Some(path) = builder.finish() else {
            return;
        };
        self.set_fill_color(color);
        self.surface.draw_path(&path);
    }

    /// `page.drawImage(img, { x, y, width, height })`: `y` is the bottom edge in pdf.ts.
    fn draw_image(&mut self, image: Image, x: f32, y: f32, width: f32, height: f32) {
        let Some(size) = krilla::geom::Size::from_wh(width, height) else {
            return;
        };
        let transform = krilla::geom::Transform::from_translate(x, self.top(y + height));
        self.surface.push_transform(&transform);
        self.surface.draw_image(image, size);
        self.surface.pop();
    }

    fn add_link(&mut self, x0: f32, y_bottom: f32, x1: f32, y_top: f32, uri: &str) {
        if let Some(rect) = Rect::from_ltrb(x0, self.top(y_top), x1, self.top(y_bottom)) {
            self.links.push((rect, uri.to_string()));
        }
    }
}

fn split_newlines(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start = 0;
    for (i, c) in text.char_indices() {
        if matches!(c, '\n' | '\u{0C}' | '\r' | '\u{0B}') {
            out.push(&text[start..i]);
            start = i + c.len_utf8();
        }
    }
    out.push(&text[start..]);
    out
}

/// The metrics of a PNG straight from its IHDR, as pdf-lib reads them off the decoded image.
fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let signature: [u8; 8] = [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1A, b'\n'];
    if bytes.len() < 24 || bytes.get(0..8)? != signature || bytes.get(12..16)? != b"IHDR" {
        return None;
    }
    let width = u32::from_be_bytes(bytes.get(16..20)?.try_into().ok()?);
    let height = u32::from_be_bytes(bytes.get(20..24)?.try_into().ok()?);
    Some((width, height))
}

// ---- the port ------------------------------------------------------------------------------

/// The PDF bytes, serialised for `index.cjs` as the `$bytes` marker it revives into a
/// `Uint8Array` (the bridge always carries results as JSON text).
pub struct PdfBytes(pub Vec<u8>);

impl Serialize for PdfBytes {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(Some(1))?;
        map.serialize_entry("$bytes", &self.0)?;
        map.end()
    }
}

/// Port of `renderPdf` (`crm/server/cabinet/pdf.ts:171`).
pub async fn render_pdf(input: Value) -> Result<PdfBytes, String> {
    let input = js_from(&input);
    let en = matches!(input.get("language")?, Js::Str(ref lang) if lang == "en");
    let s = if en { &S_EN } else { &S_RU };
    let executor = merge_executor(&input)?;
    let kind = kind_of(&input)?;

    let font = embedded_font()?;
    let mut document = Document::new();
    let Some(settings) = PageSettings::from_wh(PAGE_W, PAGE_H) else {
        return Err(format!("{TYPE_ERROR}page size must be positive"));
    };
    let mut page = document.start_page_with(settings);

    let mut canvas = Canvas {
        surface: page.surface(),
        font,
        y: PAGE_H - 52.0,
        links: Vec::new(),
    };
    let drawn = draw_document(&mut canvas, &input, s, &executor, kind, en);
    let links = std::mem::take(&mut canvas.links);
    // Dropping the surface finalises the page content stream (`Surface::finish` is a drop).
    drop(canvas);
    drawn?;

    for (rect, uri) in links {
        let link = LinkAnnotation::new(rect, Target::Action(LinkAction::new(uri.clone()).into()));
        page.add_annotation(Annotation::new_link(link, Some(uri)));
    }
    page.finish();

    let pdf = document.finish().map_err(|e| format!("{TYPE_ERROR}{e}"))?;
    Ok(PdfBytes(pdf))
}

fn embedded_font() -> Result<Font, String> {
    Font::new(krilla::Data::from(INTER_TTF), 0)
        .ok_or_else(|| format!("{TYPE_ERROR}the embedded Inter font could not be loaded"))
}

fn merge_executor(input: &Js) -> Result<Executor, String> {
    let mut executor = Executor::default();
    let overrides = input.get("executor")?;
    if let Some(entries) = overrides.as_object() {
        for (key, value) in entries {
            let slot = match key.as_str() {
                "name" => &mut executor.name,
                "unp" => &mut executor.unp,
                "okpo" => &mut executor.okpo,
                "address" => &mut executor.address,
                "account" => &mut executor.account,
                "bank" => &mut executor.bank,
                "swift" => &mut executor.swift,
                "director" => &mut executor.director,
                "directorShort" => &mut executor.director_short,
                "phone" => &mut executor.phone,
                "email" => &mut executor.email,
                _ => continue,
            };
            // `{...EXECUTOR, ...input.executor}` keeps the raw value; it is coerced when used.
            *slot = value.js_string();
        }
    }
    Ok(executor)
}

fn kind_of(input: &Js) -> Result<Kind, String> {
    match input.get("kind")? {
        Js::Str(ref kind) if kind == "invoice" => Ok(Kind::Invoice),
        Js::Str(ref kind) if kind == "act" => Ok(Kind::Act),
        Js::Str(ref kind) if kind == "receipt" => Ok(Kind::Receipt),
        // `t[input.kind]` is `undefined`, and pdf-lib's `drawText` rejects that.
        _ => Err(text_undefined_error()),
    }
}

fn expect_str(value: &Js) -> Result<String, String> {
    match value {
        Js::Str(s) => Ok(s.clone()),
        _ => Err(format!(
            "{TYPE_ERROR}`text` must be of type `string`, but was actually of type `{}`",
            js_typeof(value)
        )),
    }
}

fn js_typeof(value: &Js) -> &'static str {
    match value {
        Js::Undef => "undefined",
        Js::Null => "object",
        Js::Bool(_) => "boolean",
        Js::Num(_) => "number",
        Js::Str(_) => "string",
        Js::Arr(_) => "object",
        Js::Obj(_) => "object",
        Js::Bytes(_) => "object",
        Js::Date(_) => "object",
    }
}

/// The first truthy candidate, like the `||` chains of pdf.ts; `fallback` when none is.
fn first_truthy(candidates: &[Js], fallback: Js) -> Js {
    for candidate in candidates {
        if candidate.truthy() {
            return candidate.clone();
        }
    }
    fallback
}

fn date_of(value: &Js) -> Result<Option<f64>, String> {
    match value {
        Js::Date(iso) => Ok(date_marker_ms(iso)),
        Js::Undef => Err(format!(
            "{TYPE_ERROR}Cannot read properties of undefined (reading 'toLocaleDateString')"
        )),
        Js::Null => Err(format!(
            "{TYPE_ERROR}Cannot read properties of null (reading 'toLocaleDateString')"
        )),
        _ => Err(format!(
            "{TYPE_ERROR}input.date.toLocaleDateString is not a function"
        )),
    }
}

fn expires_at(value: &Js) -> Option<f64> {
    match value {
        Js::Str(text) => parse_date_ms(text),
        Js::Num(ms) => Some(*ms),
        Js::Date(iso) => date_marker_ms(iso),
        _ => None,
    }
}

fn format_date(ms: Option<f64>, en: bool) -> String {
    match ms {
        Some(value) => format_date_ms(value, en),
        None => "Invalid Date".to_string(),
    }
}

#[allow(clippy::too_many_lines)]
fn draw_document(
    canvas: &mut Canvas<'_>,
    input: &Js,
    s: &Strings,
    ex: &Executor,
    kind: Kind,
    en: bool,
) -> Result<(), String> {
    let locale_en = en;
    let currency = input.get("currency")?.js_string();
    let money_of = |n: f64| money(n, &currency, locale_en);

    // ── Шапка ────────────────────────────────────────────────────────────
    canvas.text("ST96", 20.0, INK, LEFT);
    canvas.y -= 15.0;
    canvas.text(&format!("{} · УНП {}", ex.name, ex.unp), 8.5, DIM, LEFT);
    canvas.y -= 10.0;
    canvas.text(&ex.address, 8.5, DIM, LEFT);
    canvas.y -= 44.0;

    // ── Титул ────────────────────────────────────────────────────────────
    canvas.text(kind.title(s), 17.0, INK, LEFT);
    canvas.y -= 22.0;
    let issue_ms = date_of(&input.get("date")?)?;
    canvas.text(
        &format!(
            "{} {} {} {}",
            s.number,
            input.get("number")?.js_string(),
            s.from,
            format_date(issue_ms, en)
        ),
        9.5,
        DIM,
        LEFT,
    );
    canvas.y -= 12.0;
    canvas.draw_rule(LEFT, RIGHT, canvas.y, 1.2, ACID);
    canvas.y -= 20.0;

    // ── Плательщик ──────────────────────────────────────────────────────
    let buyer_value = input.get("buyer")?;
    let buyer = if buyer_value.truthy() {
        buyer_value.clone()
    } else {
        Js::Obj(Vec::new())
    };
    let client = input.get("client")?;
    let legal_name = js_truthy_chain(&[
        buyer.get("legal_name")?,
        client.get("legal_name")?,
        client.get("company")?,
        client.get("name")?,
    ])
    .js_string();
    let unp = first_truthy(
        &[buyer.get("unp")?, client.get("unp")?],
        Js::Str(String::new()),
    )
    .js_string();
    let address = first_truthy(
        &[buyer.get("legal_address")?, client.get("legal_address")?],
        Js::Str(String::new()),
    )
    .js_string();
    let iban = buyer
        .get("iban")
        .map(|v| first_truthy(&[v], Js::Str(String::new())).js_string())?;
    let bic = buyer
        .get("bic")
        .map(|v| first_truthy(&[v], Js::Str(String::new())).js_string())?;
    let bank_name = buyer
        .get("bank_name")
        .map(|v| first_truthy(&[v], Js::Str(String::new())).js_string())?;
    let bank = first_truthy(
        &[buyer.get("bank_details")?, client.get("bank_details")?],
        Js::Str(String::new()),
    )
    .js_string();
    let payer_type_legal = matches!(input.get("payerType")?, Js::Str(ref p) if p == "legal");

    let payer_suffix = if legal_name.is_empty() {
        "—".to_string()
    } else {
        legal_name.clone()
    };
    canvas.line(&format!("{}: {}", s.payer, payer_suffix), 10.0, INK);
    if payer_type_legal {
        if !unp.is_empty() {
            canvas.line(&format!("{}: {}", s.unp, unp), 9.0, DIM);
        }
        if !address.is_empty() {
            for row in wrap(&format!("{}: {}", s.address, address), RIGHT - LEFT, 9.0)
                .into_iter()
                .take(2)
            {
                canvas.line(&row, 9.0, DIM);
            }
        }
        if !iban.is_empty() || !bic.is_empty() || !bank_name.is_empty() {
            let mut parts: Vec<String> = Vec::new();
            if !bank_name.is_empty() {
                parts.push(bank_name.clone());
            }
            if !iban.is_empty() {
                parts.push(format!("{} {}", s.account, iban));
            }
            if !bic.is_empty() {
                parts.push(format!("{} {}", s.swift, bic));
            }
            canvas.line(&parts.join(" · "), 8.5, DIM);
        } else if !bank.is_empty() {
            for row in wrap(&format!("{}: {}", s.bank, bank), RIGHT - LEFT, 8.5)
                .into_iter()
                .take(2)
            {
                canvas.line(&row, 8.5, DIM);
            }
        }
    } else {
        let email = client.get("email")?;
        if email.truthy() {
            canvas.line(&format!("{}: {}", s.email, email.js_string()), 9.0, DIM);
        }
    }
    canvas.line(
        &format!("{}: {}", s.order, input.get("orderNumber")?.js_string()),
        10.0,
        INK,
    );
    canvas.y -= 8.0;

    // ── Позиции ─────────────────────────────────────────────────────────
    let col_qty = RIGHT - 150.0;
    let col_amount = RIGHT;
    canvas.text(s.item, 8.5, DIM, LEFT);
    canvas.text(s.qty, 8.5, DIM, col_qty);
    canvas.text(s.amount, 8.5, DIM, col_amount - 46.0);
    canvas.y -= 13.0;
    canvas.draw_rule(LEFT, RIGHT, canvas.y, 0.5, RULE);
    canvas.y -= 12.0;

    let items_value = input.get("items")?;
    let items: Vec<Js> = match &items_value {
        Js::Arr(items) => items.clone(),
        other => {
            // `input.items.length` on `null`/`undefined` throws in JS.
            let length = other.get("length")?;
            if length.truthy() {
                return Err(format!("{TYPE_ERROR}items.slice is not a function"));
            }
            Vec::new()
        }
    };
    let items = if items.is_empty() {
        vec![Js::Obj(vec![
            ("title".to_string(), Js::Str(s.default_item.to_string())),
            ("quantity".to_string(), Js::Num(1.0)),
            ("amount".to_string(), input.get("amount")?),
        ])]
    } else {
        items
    };
    let default_amount = input.get("amount")?.to_number();
    for item in items.iter().take(10) {
        if canvas.y < 210.0 {
            break;
        }
        let title = expect_str(&item.get("title")?)?;
        let credits = item.get("credits")?;
        let credits_number = credits.to_number();
        let cr = if credits.truthy() && credits_number > 0.0 {
            format!(
                " · {}{}",
                intl_number(credits_number, en),
                if en { " cr." } else { " кр." }
            )
        } else {
            String::new()
        };
        let cr_w = if cr.is_empty() {
            0.0
        } else {
            width_of_text(&cr, 8.0)
        };
        let fitted = fit(&title, (col_qty - LEFT - 16.0 - cr_w).max(80.0), 9.5);
        let y = canvas.y;
        canvas.text(&fitted, 9.5, INK, LEFT);
        if !cr.is_empty() {
            let x = LEFT + width_of_text(&fitted, 9.5);
            canvas.draw_text_raw(&cr, 8.0, DIM, x, y);
        }
        let quantity = item.get("quantity")?.js_string();
        canvas.text(&quantity, 9.5, INK, col_qty);
        let amount = item.get("amount")?.to_number();
        canvas.text(&money_of(amount), 9.5, INK, col_amount - 70.0);
        canvas.y -= 14.0;
    }
    canvas.y -= 4.0;
    canvas.draw_rule(LEFT, RIGHT, canvas.y, 0.6, RULE);
    canvas.y -= 20.0;
    canvas.text(
        &format!("{}: {}", s.total, money_of(default_amount)),
        12.5,
        INK,
        LEFT,
    );
    canvas.y -= 16.0;
    for row in wrap(s.no_vat, RIGHT - LEFT, 8.5) {
        canvas.line(&row, 8.5, DIM);
    }

    // ── Примечания по типу ──────────────────────────────────────────────
    match kind {
        Kind::Invoice => {
            canvas.line(s.invoice_note, 9.5, DIM);
            if let Ok(expires) = input.get("expiresAt")
                && expires.truthy()
            {
                canvas.line(
                    &format!(
                        "{} {}.",
                        s.valid_until,
                        format_date(expires_at(&expires), en)
                    ),
                    8.5,
                    DIM,
                );
            }
            canvas.line(
                &format!(
                    "{}: {} · {} {}",
                    s.purpose,
                    input.get("number")?.js_string(),
                    s.purpose_tail,
                    input.get("orderNumber")?.js_string()
                ),
                8.5,
                DIM,
            );
        }
        Kind::Act => canvas.line(s.act_note, 9.5, DIM),
        Kind::Receipt => canvas.line(s.receipt_note, 8.5, DIM),
    }
    canvas.y -= 10.0;

    // ── Реквизиты и подписи ─────────────────────────────────────────────
    let contact_position = first_truthy(
        &[
            buyer.get("contact_position")?,
            client.get("contact_position")?,
        ],
        Js::Str(String::new()),
    )
    .js_string();
    let contact_name = first_truthy(
        &[buyer.get("contact_name")?, client.get("contact_name")?],
        Js::Str(String::new()),
    )
    .js_string();

    let no_signature = input.get("noSignature").is_ok_and(|v| v.truthy());
    let signature_bytes: Vec<u8> = match input.get("signaturePng") {
        Ok(Js::Bytes(bytes)) => bytes,
        Ok(Js::Undef) | Ok(Js::Null) | Err(_) => SIGNATURE_PNG.to_vec(),
        Ok(_) => Vec::new(),
    };

    if kind == Kind::Act {
        // Акт: реквизиты двумя колонками и подписи обеих сторон.
        let col_l = LEFT;
        let col_r = LEFT + 272.0;
        let col_w = RIGHT - col_r;
        let top = canvas.y;

        let mut left_rows: Vec<String> = vec![
            ex.name.to_string(),
            format!("УНП {} · ОКПО {}", ex.unp, ex.okpo),
        ];
        left_rows.extend(wrap(&ex.address, 250.0, 7.5).into_iter().take(2));
        left_rows.push(ex.account.clone());
        left_rows.push(ex.bank.clone());
        left_rows.push(format!("SWIFT {} · {}", ex.swift, ex.phone));
        left_rows.push(ex.email.clone());

        let mut right_rows: Vec<String> = vec![
            if legal_name.is_empty() {
                "—".to_string()
            } else {
                legal_name.clone()
            },
            format!("УНП {}", if unp.is_empty() { "—" } else { unp.as_str() }),
        ];
        if !address.is_empty() {
            right_rows.extend(wrap(&address, col_w, 7.5).into_iter().take(2));
        }
        if !bank_name.is_empty() {
            right_rows.push(bank_name.clone());
        } else if !bank.is_empty() {
            right_rows.extend(wrap(&bank, col_w, 7.0).into_iter().take(2));
        }
        if !iban.is_empty() {
            right_rows.push(format!(
                "Р/с {}{}",
                iban,
                if bic.is_empty() {
                    String::new()
                } else {
                    format!(" · SWIFT {bic}")
                }
            ));
        }

        canvas.text(s.executor, 8.5, INK, col_l);
        let yl = draw_column(canvas, col_l, 250.0, top, &left_rows);
        canvas.text(s.customer, 8.5, INK, col_r);
        let yr = draw_column(canvas, col_r, col_w, top, &right_rows);

        let sig_y = (yl.min(yr) - 24.0).max(150.0);
        canvas.y = sig_y;
        // Исполнитель: должность + ФИО + линия + факсимиле.
        canvas.text(s.director, 8.0, DIM, col_l);
        canvas.text(&ex.director_short, 8.0, DIM, col_l + 96.0);
        canvas.draw_rule(col_l + 52.0, col_l + 90.0, sig_y, 0.5, FAINT);
        let mut sig_h = 0.0f32;
        if !no_signature {
            sig_h = draw_signature(canvas, &signature_bytes, col_l + 48.0, sig_y, 92.0);
        }
        canvas.text(
            if contact_position.is_empty() {
                s.position
            } else {
                contact_position.as_str()
            },
            8.0,
            DIM,
            col_r,
        );
        canvas.text(&contact_name, 8.0, DIM, col_r + 110.0);

        canvas.y = sig_y - (sig_h * 0.78).max(46.0) - 12.0;
        canvas.text(s.act_unilateral, 7.5, DIM, LEFT);
        canvas.y -= 11.0;
        canvas.text(
            &format!("{} {}:", s.offer_ref, offer_label(en)),
            7.5,
            DIM,
            LEFT,
        );
        let act_offer_y = canvas.y - 9.0;
        canvas.draw_text_raw(OFFER_URL, 8.0, INK, LEFT, act_offer_y);
        let width = width_of_text(OFFER_URL, 8.0);
        canvas.add_link(
            LEFT,
            act_offer_y - 2.0,
            LEFT + width,
            act_offer_y + 9.0,
            OFFER_URL,
        );
        canvas.y = act_offer_y - 16.0;
        canvas.text(
            &format!("{} {}.", s.generated, format_date_ms(pinned::now_ms(), en)),
            7.0,
            FAINT,
            LEFT,
        );
        canvas.fill_rect(0.0, 0.0, PAGE_W, 5.0, ACID);
        return Ok(());
    }

    // Счёт/чек: только подпись Исполнителя. Заказчик счёт не подписывает и не заверяет печатью.
    canvas.text(&format!("{}:", s.executor), 8.5, DIM, LEFT);
    canvas.y -= 11.0;
    canvas.text(
        &format!("{}, УНП {}, ОКПО {}", ex.name, ex.unp, ex.okpo),
        8.0,
        DIM,
        LEFT,
    );
    canvas.y -= 10.0;
    canvas.text(&ex.address, 8.0, DIM, LEFT);
    canvas.y -= 10.0;
    canvas.text(
        &format!("{} · {} · {}", ex.account, ex.bank, ex.swift),
        8.0,
        DIM,
        LEFT,
    );
    canvas.y -= 10.0;
    canvas.text(&format!("{} · {}", ex.phone, ex.email), 8.0, DIM, LEFT);
    canvas.y -= 42.0;

    let sig_y = canvas.y.max(178.0);
    canvas.y = sig_y;
    canvas.text(s.director, 8.5, DIM, LEFT);
    canvas.text(&ex.director_short, 8.5, DIM, LEFT + 205.0);
    canvas.draw_rule(LEFT + 70.0, LEFT + 200.0, sig_y, 0.6, FAINT);
    let mut sig_h = 0.0f32;
    if !no_signature {
        sig_h = draw_signature(canvas, &signature_bytes, LEFT + 72.0, sig_y, 100.0);
    }

    canvas.y = sig_y - (sig_h * 0.78).max(18.0) - 24.0;
    canvas.text(
        &format!("{} {}:", s.offer, offer_label(en)),
        7.5,
        DIM,
        LEFT,
    );
    let offer_y = canvas.y - 12.0;
    canvas.draw_text_raw(OFFER_URL, 8.0, INK, LEFT, offer_y);
    let width = width_of_text(OFFER_URL, 7.5);
    canvas.add_link(LEFT, offer_y - 2.0, LEFT + width, offer_y + 9.0, OFFER_URL);

    canvas.y = offer_y - 16.0;
    canvas.text(
        &format!("{} {}.", s.generated, format_date_ms(pinned::now_ms(), en)),
        7.0,
        FAINT,
        LEFT,
    );
    canvas.fill_rect(0.0, 0.0, PAGE_W, 5.0, ACID);
    Ok(())
}

/// `drawCol` of the act branch: rows 11 pt apart, stopping above y = 150.
fn draw_column(canvas: &mut Canvas<'_>, x: f32, max_w: f32, top: f32, rows: &[String]) -> f32 {
    let mut y = top - 11.0;
    for row in rows {
        if y < 150.0 {
            break;
        }
        let cleaned = clean_text(row);
        for (i, line) in break_text_into_lines(&cleaned, max_w, 7.5)
            .into_iter()
            .enumerate()
        {
            canvas.draw_line(&line, 7.5, DIM, x, y - LINE_HEIGHT * i as f32);
        }
        y -= 11.0;
    }
    y
}

/// `page.drawImage(signature, ...)` with pdf.ts's `h = (img.height / img.width) * w`.
/// Returns the drawn height, or 0 when the original's `try`/`catch` would have skipped it.
fn draw_signature(canvas: &mut Canvas<'_>, bytes: &[u8], x: f32, sig_y: f32, w: f32) -> f32 {
    let Some((width, height)) = png_size(bytes) else {
        return 0.0;
    };
    if width == 0 {
        return 0.0;
    }
    let Some(image) = signature_image(bytes) else {
        return 0.0;
    };
    let h = (height as f32 / width as f32) * w;
    canvas.draw_image(image, x, sig_y - h * 0.78, w, h);
    h
}

/// The facsimile as a krilla image: the built-in one is decoded once per thread, an
/// `input.signaturePng` is decoded per document (as the original does).
fn signature_image(bytes: &[u8]) -> Option<Image> {
    if bytes == SIGNATURE_PNG {
        return SIGNATURE_IMAGE.with(|cell| {
            let mut slot = cell.borrow_mut();
            if slot.is_none() {
                *slot = Image::from_png(krilla::Data::from(SIGNATURE_PNG), false).ok();
            }
            slot.clone()
        });
    }
    Image::from_png(krilla::Data::from(bytes.to_vec()), false).ok()
}

/// `a || b || c || d` where every link is a candidate and `""` the fallback.
fn js_truthy_chain(candidates: &[Js]) -> Js {
    first_truthy(candidates, Js::Str(String::new()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures::executor::block_on;

    fn render(json: &str) -> Result<Vec<u8>, String> {
        let value: Value = serde_json::from_str(json).expect("valid JSON");
        block_on(render_pdf(value)).map(|bytes| bytes.0)
    }

    fn count_pages(bytes: &[u8]) -> usize {
        let needle = b"/Type/Page";
        let mut count = 0;
        let mut at = 0;
        while let Some(pos) = bytes[at..].windows(needle.len()).position(|w| w == needle) {
            let next = at + pos + needle.len();
            if bytes.get(next) != Some(&b's') {
                count += 1;
            }
            at = next;
        }
        count
    }

    const INVOICE_LEGAL: &str = r#"{
        "kind": "invoice",
        "number": "СЧ-2026-000001",
        "date": {"$date": "2026-11-26T10:00:00.000Z"},
        "orderNumber": "ST-2026-000001",
        "amount": 560,
        "currency": "BYN",
        "payerType": "legal",
        "buyer": {
            "legal_name": "ООО «Ромашка Плюс»",
            "unp": "193999293",
            "legal_address": "г. Минск, ул. Притыцкого 12, оф. 34",
            "bank_details": "BYN BY02ALFA30122J89470010270000 ЗАО «Альфа-Банк»"
        },
        "client": {
            "name": "Иван Иванов", "company": null, "email": "a@b.c", "phone": null,
            "legal_name": null, "unp": null, "legal_address": null, "bank_details": null
        },
        "items": [
            {"title": "Пакет «Стандартный»: 50 заявок, воронка, Telegram-бот", "quantity": 1, "amount": 560}
        ]
    }"#;

    #[test]
    fn renders_the_invoice_fixture() {
        let bytes = render(INVOICE_LEGAL).expect("the invoice renders");
        assert_eq!(&bytes[..4], b"%PDF", "a PDF header");
        assert!(bytes.len() > 3000, "{} bytes", bytes.len());
        assert_eq!(count_pages(&bytes), 1, "one page");
        assert!(bytes.ends_with(b"%%EOF\n") || bytes.ends_with(b"%%EOF"));
        assert!(contains(&bytes, b"/MediaBox"), "the A4 media box");
        assert!(contains(&bytes, b"/Subtype/Image"), "the facsimile");
        assert!(contains(&bytes, b"/Subtype/Link"), "the offer link");
        assert!(contains(&bytes, b"/URI"), "the offer link target");
    }

    #[test]
    fn renders_the_receipt_without_a_signature() {
        let json = r#"{
            "kind": "receipt",
            "number": "ЧЕК-2026-000001",
            "date": {"$date": "2026-11-26T10:00:00.000Z"},
            "orderNumber": "ST-2026-000001",
            "amount": 1560.5,
            "currency": "BYN",
            "payerType": "legal",
            "buyer": {"legal_name": "ООО Тест", "unp": "193999293"},
            "client": {"name": "Иван", "company": null, "email": "a@b.c", "phone": null,
                       "legal_name": null, "unp": null, "legal_address": null, "bank_details": null},
            "items": [{"title": "Пакет «Стандартный»", "quantity": 1, "amount": 560, "credits": 50},
                      {"title": "Докупка 1000 кредитов", "quantity": 1, "amount": 1000.5}],
            "noSignature": true
        }"#;
        let bytes = render(json).expect("the receipt renders");
        assert_eq!(&bytes[..4], b"%PDF");
        assert_eq!(count_pages(&bytes), 1);
        assert!(
            !contains(&bytes, b"/Subtype/Image"),
            "noSignature must not embed the facsimile"
        );
        assert!(
            contains(&bytes, b"/Subtype/Link"),
            "the offer link is still drawn"
        );
    }

    #[test]
    fn renders_the_english_act() {
        let json = r#"{
            "kind": "act",
            "number": "ACT-2026-000001",
            "date": {"$date": "2026-11-26T10:00:00.000Z"},
            "orderNumber": "ST-2026-000001",
            "amount": 150,
            "currency": "BYN",
            "payerType": "individual",
            "buyer": {},
            "client": {"name": "John Smith", "company": null, "email": "john@example.com",
                       "phone": null, "legal_name": null, "unp": null, "legal_address": null,
                       "bank_details": null},
            "items": [{"title": "Докупка 500 кредитов", "quantity": 1, "amount": 150}],
            "language": "en"
        }"#;
        let bytes = render(json).expect("the act renders");
        assert_eq!(&bytes[..4], b"%PDF");
        assert_eq!(count_pages(&bytes), 1);
        assert!(contains(&bytes, b"/Subtype/Link"), "the offer link");
        assert!(contains(&bytes, b"/URI"), "the offer link URI");
    }

    #[test]
    fn renders_the_english_receipt_for_an_individual() {
        let json = r#"{
            "kind": "receipt",
            "number": "REC-2026-000001",
            "date": {"$date": "2026-11-26T10:00:00.000Z"},
            "orderNumber": "ST-2026-000001",
            "amount": 150,
            "currency": "BYN",
            "payerType": "individual",
            "buyer": {},
            "client": {"name": "John Smith", "company": null, "email": "john@example.com",
                       "phone": null, "legal_name": null, "unp": null, "legal_address": null,
                       "bank_details": null},
            "items": [{"title": "500 credits top-up", "quantity": 1, "amount": 150}],
            "language": "en"
        }"#;
        let bytes = render(json).expect("the receipt renders");
        assert_eq!(&bytes[..4], b"%PDF");
        assert_eq!(count_pages(&bytes), 1);
        assert!(contains(&bytes, b"/Subtype/Image"), "the facsimile");
        assert!(contains(&bytes, b"/Subtype/Link"), "the offer link");
    }

    #[test]
    fn rejects_garbage_with_type_errors() {
        for json in ["0", "{}", "[]", "[\"a\", 1]"] {
            let error = render(json).expect_err(json);
            assert_eq!(
                error,
                format!(
                    "{TYPE_ERROR}`text` must be of type `string`, but was actually of type `undefined`"
                ),
                "{json}"
            );
        }
        let error = render("null").expect_err("null");
        assert_eq!(
            error,
            format!("{TYPE_ERROR}Cannot read properties of null (reading 'language')")
        );
    }

    fn contains(haystack: &[u8], needle: &[u8]) -> bool {
        haystack
            .windows(needle.len())
            .any(|window| window == needle)
    }

    #[test]
    fn formats_numbers_like_intl() {
        assert_eq!(money(1560.5, "BYN", false), "1\u{00A0}560,50 BYN");
        assert_eq!(money(560.0, "BYN", false), "560,00 BYN");
        assert_eq!(money(99.99, "BYN", true), "99.99 BYN");
        assert_eq!(money(1560.5, "BYN", true), "1,560.50 BYN");
        assert_eq!(money(999999.99, "BYN", false), "999\u{00A0}999,99 BYN");
        assert_eq!(money(-2.5, "BYN", false), "-2,50 BYN");
        assert_eq!(money(-0.0, "BYN", false), "-0,00 BYN");
        assert_eq!(money(f64::NAN, "BYN", false), "не\u{00A0}число BYN");
        assert_eq!(money(f64::NAN, "BYN", true), "NaN BYN");
        assert_eq!(money(f64::INFINITY, "BYN", false), "∞ BYN");
        assert_eq!(money(f64::NEG_INFINITY, "BYN", false), "-∞ BYN");
        assert_eq!(intl_number(1000.0, false), "1\u{00A0}000");
        assert_eq!(intl_number(0.5, false), "0,5");
        assert_eq!(intl_number(1000.0, true), "1,000");
    }

    #[test]
    fn formats_dates_like_to_locale_date_string() {
        let invoice = parse_date_ms("2026-11-26T10:00:00.000Z").expect("valid");
        assert_eq!(format_date_ms(invoice, false), "26.11.2026");
        assert_eq!(format_date_ms(invoice, true), "26/11/2026");
        // V8 rolls a nonexistent day over, and so does the port.
        let rolled = parse_date_ms("2026-02-30T10:00:00.000Z").expect("valid");
        assert_eq!(format_date_ms(rolled, false), "02.03.2026");
        assert_eq!(date_marker_ms("Invalid"), None);
        assert_eq!(parse_date_ms("hello"), None);
        assert_eq!(format_date(None, false), "Invalid Date");
    }

    #[test]
    fn measures_text_like_pdf_lib() {
        // The reference values are what `PDFFont.widthOfTextAtSize` returned for the very same
        // font in the original implementation (measured through `npx tsx`); the port has to
        // agree closely, because wrap/fit/credits positions are decided by these numbers.
        // Four of the six agree to the last bit; "Итог" is off by 0.024 pt (0.002 em), which is
        // one glyph substitution fontkit applies and harfbuzz does not, and is ten times
        // smaller than the ±0.02 em the layout is allowed to drift by.
        for (text, size, expected) in [
            ("ST96", 20.0, 50.546_875),
            ("Итого", 12.5, 35.681_152),
            ("Итог", 12.5, 28.161_621),
            ("https://st96.by/offer", 8.0, 76.894_53),
            ("https://st96.by/offer", 7.5, 72.088_62),
            ("a", 10.0, 5.615_234_4),
        ] {
            let width = width_of_text(text, size);
            assert!(
                (width - expected).abs() < 0.05,
                "{text:?} at {size}: {width} vs {expected}"
            );
        }
        assert_eq!(width_of_text("", 10.0), 0.0);
    }
}
