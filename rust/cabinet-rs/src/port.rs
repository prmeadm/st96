//! The Rust port of `crm/shared/cabinet/`.
//!
//! Behavior is pinned by the cases recorded in `cases.jsonl`: JS string indexing (UTF-16),
//! `Math.round` halves toward +Infinity, `String(n)` number printing, `Number(v)` coercion and
//! the V8 date parser are reproduced here rather than approximated. `rust-anything diff`
//! checks the result against the original.

#![forbid(unsafe_code)]

use crate::js;
use crate::utf16;
use chrono::{DateTime, Datelike, Duration, Local, LocalResult, NaiveDate, TimeZone, Utc};
use serde_json::{Map, Value};

const MONTHS: [&str; 12] = [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
];

const KIND_RU: [(&str, &str); 3] = [("invoice", "счёт"), ("act", "акт"), ("receipt", "чек")];

const STATUS_RU: [(&str, &str); 3] = [
    ("draft", "черновик"),
    ("issued", "выставлен"),
    ("void", "аннулирован"),
];

const TYPE_ERROR: &str = "TypeError: ";

// ---- the JS value model ---------------------------------------------------------------------

/// A JS value as the port sees it: `undefined` and `null` are distinct, as they are in JS.
#[derive(Clone, Debug)]
enum Js {
    Undef,
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Js>),
    Obj(Vec<(String, Js)>),
}

fn marker<'a>(o: &'a Map<String, Value>, key: &str) -> Option<&'a Value> {
    if o.len() == 1 { o.get(key) } else { None }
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
            Js::Arr(_) | Js::Obj(_) => true,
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
            Js::Obj(_) => "[object Object]".into(),
        }
    }

    /// JS `Number(v)`.
    fn to_number(&self) -> f64 {
        match self {
            Js::Undef => f64::NAN,
            Js::Null => 0.0,
            Js::Bool(b) => float_of(i32::from(*b)),
            Js::Num(n) => *n,
            Js::Str(s) => str_to_number(s),
            Js::Arr(_) => str_to_number(&self.js_string()),
            Js::Obj(_) => f64::NAN,
        }
    }

    /// `v || fallback`, as JS writes it.
    fn or(&self, fallback: Js) -> Js {
        if self.truthy() {
            self.clone()
        } else {
            fallback
        }
    }
}

fn float_of(n: i32) -> f64 {
    f64::from(n)
}

fn js_is_space(c: char) -> bool {
    c.is_whitespace() || c == '\u{feff}'
}

/// JS `String.prototype.trim`.
fn js_trim(s: &str) -> String {
    s.trim_matches(js_is_space).to_string()
}

/// JS `s.slice(0, end)` in UTF-16 code units, with `end` clamped as `slice` clamps it.
fn js_slice_end(s: &str, end: f64) -> String {
    let units = utf16::units(s);
    let len = units.len() as f64;
    let stop = if end.is_nan() {
        0.0
    } else {
        let t = end.trunc();
        if t < 0.0 {
            (len + t).max(0.0)
        } else {
            t.min(len)
        }
    };
    utf16::slice(&units, 0, stop as usize)
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// JS `Number(string)`.
fn str_to_number(s: &str) -> f64 {
    let t = js_trim(s);
    match t.as_str() {
        "" => return 0.0,
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let lower = t.to_ascii_lowercase();
    for (prefix, radix) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            return i128::from_str_radix(rest, radix).map_or(f64::NAN, |v| v as f64);
        }
    }
    if !is_js_number_literal(&t) {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

fn is_js_number_literal(t: &str) -> bool {
    let b = t.as_bytes();
    let mut i = 0;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    let mut digits = 0;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
        digits += 1;
    }
    if i < b.len() && b[i] == b'.' {
        i += 1;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
            digits += 1;
        }
    }
    if digits == 0 {
        return false;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        i += 1;
        if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
            i += 1;
        }
        let mut exponent = 0;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
            exponent += 1;
        }
        if exponent == 0 {
            return false;
        }
    }
    i == b.len()
}

// ---- money and dates ------------------------------------------------------------------------

/// `String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')`: a space every three digits inside a run,
/// never before the run's first digit.
fn group_thousands(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_digit() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_digit() {
                i += 1;
            }
            for (offset, c) in chars[start..i].iter().enumerate() {
                if offset > 0 && (i - start - offset) % 3 == 0 {
                    out.push(' ');
                }
                out.push(*c);
            }
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }
    out
}

/// `money(Number(v), currency)`.
fn money(v: f64, currency: &Js) -> String {
    let n = if v.is_nan() || v == 0.0 {
        0.0
    } else {
        js::math_round(v)
    };
    let printed = group_thousands(&js::number_to_string(n));
    let code = currency.or(Js::Str("BYN".into())).js_string();
    format!("{printed} {code}")
}

fn read_digits(chars: &[char], mut i: usize) -> Option<(i64, usize)> {
    let start = i;
    while i < chars.len() && chars[i].is_ascii_digit() {
        i += 1;
    }
    if i == start {
        return None;
    }
    let text: String = chars[start..i].iter().collect();
    Some((text.parse().ok()?, i))
}

/// A wall clock's zone: an offset in seconds, the machine's local zone, or UTC.
enum Zone {
    Offset(i64),
    Local,
    Utc,
}

/// The day count of a civil date, with the month and the day allowed to overflow as V8 rolls
/// them over (`2026-02-30` is 2 March).
fn civil_days(y: i64, mo: i64, d: i64) -> Option<i64> {
    let months = y.checked_mul(12)?.checked_add(mo - 1)?;
    let year = i32::try_from(months.div_euclid(12)).ok()?;
    let month = u32::try_from(months.rem_euclid(12) + 1).ok()?;
    let first = NaiveDate::from_ymd_opt(year, month, 1)?;
    let date = first.checked_add_signed(Duration::days(d - 1))?;
    Some(epoch_days(date))
}

/// Days since 1970-01-01, the unit epoch seconds are counted in.
fn epoch_days(date: NaiveDate) -> i64 {
    let epoch = NaiveDate::from_ymd_opt(1970, 1, 1).unwrap_or(date);
    date.signed_duration_since(epoch).num_days()
}

fn date_from_days(days: i64) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(1970, 1, 1)?.checked_add_signed(Duration::days(days))
}

fn wall_seconds(days: i64, hh: i64, mi: i64, ss: i64) -> Option<i64> {
    days.checked_mul(86_400)?
        .checked_add(hh.checked_mul(3_600)?)?
        .checked_add(mi.checked_mul(60)?)?
        .checked_add(ss)
}

/// ES-spec ISO 8601 with the two extensions V8 honors: a space instead of `T`, and a rollover
/// day.
fn parse_iso(s: &str) -> Option<i64> {
    let chars: Vec<char> = s.chars().collect();
    let (year, mut i) = read_digits(&chars, 0)?;
    if i != 4 {
        return None;
    }
    let mut month = 1i64;
    let mut day = 1i64;
    if chars.get(i) == Some(&'-') {
        i += 1;
        let (m, next) = read_digits(&chars, i)?;
        if next - i != 2 || !(1..=12).contains(&m) {
            return None;
        }
        month = m;
        i = next;
        if chars.get(i) == Some(&'-') {
            i += 1;
            let (d, next) = read_digits(&chars, i)?;
            if next - i != 2 || d < 1 {
                return None;
            }
            day = d;
            i = next;
        }
    }
    let mut hh = 0i64;
    let mut mi = 0i64;
    let mut ss = 0i64;
    let mut has_time = false;
    let mut zone = Zone::Utc;
    if matches!(chars.get(i), Some('T' | 't' | ' ')) {
        has_time = true;
        i += 1;
        let (h, next) = read_digits(&chars, i)?;
        if next - i != 2 || chars.get(next) != Some(&':') {
            return None;
        }
        hh = h;
        i = next + 1;
        let (m, next) = read_digits(&chars, i)?;
        if next - i != 2 {
            return None;
        }
        mi = m;
        i = next;
        if chars.get(i) == Some(&':') {
            let (s2, next) = read_digits(&chars, i + 1)?;
            if next != i + 3 {
                return None;
            }
            ss = s2;
            i = next;
            if chars.get(i) == Some(&'.') {
                let (_, next) = read_digits(&chars, i + 1)?;
                i = next;
            }
        }
        zone = Zone::Local;
        match chars.get(i) {
            Some('Z' | 'z') => {
                zone = Zone::Utc;
                i += 1;
            }
            Some(&c @ ('+' | '-')) => {
                let sign = if c == '-' { -1 } else { 1 };
                let (zh, next) = read_digits(&chars, i + 1)?;
                if next != i + 3 {
                    return None;
                }
                i = next;
                let mut zm = 0i64;
                if chars.get(i) == Some(&':') {
                    let (m, next) = read_digits(&chars, i + 1)?;
                    if next != i + 3 {
                        return None;
                    }
                    zm = m;
                    i = next;
                } else if i + 2 <= chars.len() {
                    let (m, next) = read_digits(&chars, i)?;
                    if next != i + 2 {
                        return None;
                    }
                    zm = m;
                    i = next;
                }
                zone = Zone::Offset(sign * (zh * 3_600 + zm * 60));
            }
            _ => {}
        }
    }
    if i != chars.len() {
        return None;
    }
    let days = civil_days(year, month, day)?;
    let wall = wall_seconds(days, hh, mi, ss)?;
    match zone {
        Zone::Offset(off) => Some(wall - off),
        Zone::Utc => Some(wall),
        Zone::Local => {
            if !has_time {
                return Some(wall);
            }
            let date = date_from_days(wall.div_euclid(86_400))?;
            let of_day = u32::try_from(wall.rem_euclid(86_400)).ok()?;
            let naive = date.and_hms_opt(of_day / 3_600, (of_day % 3_600) / 60, of_day % 60)?;
            match Local.from_local_datetime(&naive) {
                LocalResult::Single(dt) | LocalResult::Ambiguous(dt, _) => Some(dt.timestamp()),
                LocalResult::None => None,
            }
        }
    }
}

/// A token of V8's non-ISO fallback: what it found in one run of letters and digits.
enum Token {
    Num(i64),
    Month(i64),
    Word(String),
}

const MONTH_ABBREV: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

/// The month a word names, by its first three letters: V8 takes `separate` for `sep`.
fn month_of(word: &str) -> Option<i64> {
    let lower = word.to_ascii_lowercase();
    if lower.len() < 3 {
        return None;
    }
    let head = &lower[..3];
    MONTH_ABBREV
        .iter()
        .position(|m| *m == head)
        .map(|i| i as i64 + 1)
}

/// One run of ASCII letters and digits, split the way V8 reads it. A word with digits on both
/// sides, or a word that names no month, makes the whole string an invalid date (`abc0` and
/// `0sep0` are NaN, while `sep0` and `20sep2026` are dates).
fn push_run(tokens: &mut Vec<Token>, run: &[char]) -> Option<()> {
    let digits_at = |from: usize, to: usize| -> Option<i64> {
        if from == to {
            return None;
        }
        let text: String = run[from..to].iter().collect();
        text.parse().ok()
    };
    let mut at = 0;
    while at < run.len() && run[at].is_ascii_digit() {
        at += 1;
    }
    let leading = digits_at(0, at);
    let word_start = at;
    while at < run.len() && run[at].is_ascii_alphabetic() {
        at += 1;
    }
    if at == word_start {
        // A run of digits only.
        tokens.push(Token::Num(leading?));
        return Some(());
    }
    let word: String = run[word_start..at].iter().collect();
    let trailing_start = at;
    while at < run.len() && run[at].is_ascii_digit() {
        at += 1;
    }
    if at != run.len() {
        // Something follows the trailing digits: letters glued on (`sep0x`).
        return None;
    }
    let trailing = digits_at(trailing_start, run.len());
    match month_of(&word) {
        Some(month) => {
            if leading.is_some() && trailing.is_some() {
                return None;
            }
            if let Some(n) = leading {
                tokens.push(Token::Num(n));
            }
            tokens.push(Token::Month(month));
            if let Some(n) = trailing {
                tokens.push(Token::Num(n));
            }
            Some(())
        }
        None => {
            if leading.is_some() || trailing.is_some() {
                // Digits glued to a word that is not a month (`abc0`, `0abc`, `20abc2026`).
                return None;
            }
            tokens.push(Token::Word(word));
            Some(())
        }
    }
}

fn tokenize(s: &str) -> Option<Vec<Token>> {
    let chars: Vec<char> = s.chars().collect();
    let mut tokens = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_alphanumeric() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_alphanumeric() {
                i += 1;
            }
            push_run(&mut tokens, &chars[start..i])?;
        } else if !chars[i].is_ascii() {
            // A letter or an emoji outside ASCII counts as a word V8 does not know.
            let start = i;
            while i < chars.len() && !chars[i].is_ascii() {
                i += 1;
            }
            tokens.push(Token::Word(chars[start..i].iter().collect()));
        } else {
            i += 1;
        }
    }
    Some(tokens)
}

/// A two-digit year, as V8 reads one: 0 to 49 are 2000 to 2049, 50 to 99 are 1950 to 1999.
fn with_year(y: i64) -> i64 {
    if y < 50 {
        2000 + y
    } else if y < 100 {
        1900 + y
    } else {
        y
    }
}

/// V8's non-ISO fallback: month names by prefix, unknown words only before the first number,
/// and a time after the date (`2026-02-30/00:00:00Z`).
fn parse_legacy(s: &str) -> Option<i64> {
    let mut numbers: Vec<i64> = Vec::new();
    let mut month_word: Option<i64> = None;
    let mut utc = false;
    let mut seen_number = false;
    for token in tokenize(s)? {
        match token {
            Token::Num(n) => {
                numbers.push(n);
                seen_number = true;
            }
            Token::Month(m) => {
                if month_word.is_some() {
                    return None;
                }
                month_word = Some(m);
            }
            Token::Word(word) => {
                let lower = word.to_ascii_lowercase();
                if ["z", "gmt", "utc", "ut"].contains(&lower.as_str()) {
                    utc = true;
                } else if
                // An unknown word is tolerated before the date, never after it.
                !["am", "pm", "a", "p", "t"].contains(&lower.as_str()) && seen_number {
                    return None;
                }
            }
        }
    }
    if numbers.is_empty() {
        return None;
    }
    let (year, month, day, rest) = match month_word {
        Some(month) => match numbers.as_slice() {
            [y] => (with_year(*y), month, 1, &numbers[1..]),
            [d, y, ..] => (with_year(*y), month, *d, &numbers[2..]),
            [] => return None,
        },
        None => match numbers.as_slice() {
            [n] if (1..=12).contains(n) => (2001, *n, 1, &numbers[1..]),
            [n, ..] => (with_year(*n), 1, 1, &numbers[1..]),
            [] => return None,
        },
    };
    // With a date of three numbers, a month first (`05.11.2026`) or a year first (`2026-11-05`).
    let (year, month, day, rest) = if rest.is_empty() && day == 1 && month == 1 && numbers.len() > 1
    {
        match numbers.as_slice() {
            [a, b, c, ..] if (1..=12).contains(a) => (with_year(*c), *a, *b, &numbers[3..]),
            [a, b, ..] if (1..=12).contains(b) => (with_year(*a), *b, 1, &numbers[2..]),
            _ => (year, month, day, rest),
        }
    } else {
        (year, month, day, rest)
    };
    finish(year, month, day, rest, utc)
}

fn finish(year: i64, month: i64, day: i64, rest: &[i64], utc: bool) -> Option<i64> {
    if !(1..=12).contains(&month) || day < 1 {
        return None;
    }
    let days = civil_days(year, month, day)?;
    let (hh, mi, ss) = match rest {
        [] => (0, 0, 0),
        [h] => (*h, 0, 0),
        [h, m] => (*h, *m, 0),
        [h, m, sec] => (*h, *m, *sec),
        _ => return None,
    };
    let wall = wall_seconds(days, hh, mi, ss)?;
    if utc {
        return Some(wall);
    }
    let date = date_from_days(wall.div_euclid(86_400))?;
    let of_day = u32::try_from(wall.rem_euclid(86_400)).ok()?;
    let naive = date.and_hms_opt(of_day / 3_600, (of_day % 3_600) / 60, of_day % 60)?;
    match Local.from_local_datetime(&naive) {
        LocalResult::Single(dt) | LocalResult::Ambiguous(dt, _) => Some(dt.timestamp()),
        LocalResult::None => None,
    }
}

/// The day a string names, as `new Date(s)` reads it; `None` for an invalid date.
fn parse_date(s: &str) -> Option<i64> {
    let text = js_trim(s);
    parse_iso(&text).or_else(|| parse_legacy(&text))
}

fn format_day(secs: i64) -> String {
    let Some(utc) = DateTime::<Utc>::from_timestamp(secs, 0) else {
        return String::new();
    };
    let local = utc.with_timezone(&Local);
    let month = MONTHS[(local.month0() as usize).min(11)];
    format!("{} {} {}", local.day(), month, local.year())
}

/// `docDate` over any JS value: a string is parsed, a number is milliseconds since the epoch,
/// `true` is one millisecond.
fn doc_date_of(v: &Js) -> String {
    if !v.truthy() {
        return String::new();
    }
    match v {
        Js::Str(s) => parse_date(s).map(format_day).unwrap_or_default(),
        Js::Num(n) if n.is_finite() => format_day((n / 1000.0).floor() as i64),
        Js::Bool(b) => format_day(if *b { 1 } else { 0 }),
        _ => String::new(),
    }
}

/// Port of `docDate` (`crm/shared/cabinet/docText.ts:46`).
pub fn doc_date(iso: Option<String>) -> Result<String, String> {
    Ok(match iso {
        None => String::new(),
        Some(s) => doc_date_of(&Js::Str(s)),
    })
}

// ---- text -----------------------------------------------------------------------------------

fn lookup<'a>(table: &[(&str, &'a str)], key: &str) -> Option<&'a str> {
    table.iter().find(|(k, _)| *k == key).map(|(_, v)| *v)
}

fn capitalize(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

fn item_line(item: &Js, currency: &Js) -> Result<String, String> {
    let title = item.get("title")?.or(Js::Str(String::new())).js_string();
    let title = js_slice_end(&js_trim(&title), 80.0);
    let title = if title.is_empty() {
        "услуга".to_string()
    } else {
        title
    };
    let raw_quantity = item.get("quantity")?.to_number();
    let quantity = if raw_quantity.is_nan() || raw_quantity == 0.0 {
        1.0
    } else {
        raw_quantity
    };
    let quantity = js::number_to_string(quantity);
    let amount = item.get("amount")?.to_number();
    Ok(format!(
        "{title} × {quantity} — {}",
        money(amount, currency)
    ))
}

fn render_js(d: &Js) -> Result<String, String> {
    let kind_key = d.get("kind")?.js_string();
    let kind = lookup(&KIND_RU, &kind_key).unwrap_or("документ");
    let head = format!("{} № {}", capitalize(kind), d.get("number")?.js_string());
    let date = doc_date_of(&d.get("issued_at")?);
    let mut parts: Vec<String> = vec![if date.is_empty() {
        head
    } else {
        format!("{head} от {date}")
    }];
    let currency = d.get("currency")?;
    let status_key = d.get("status")?.js_string();
    let status = lookup(&STATUS_RU, &status_key).unwrap_or(&status_key);
    let sum = money(d.get("amount")?.to_number(), &currency);
    parts.push(format!("Сумма: {sum}, статус: {status}"));
    let order_number = d.get("order_number")?;
    if order_number.truthy() {
        parts.push(format!("Заявка: {}", order_number.js_string()));
    }
    let expires_at = d.get("expires_at")?;
    if expires_at.truthy() {
        let till = doc_date_of(&expires_at);
        if !till.is_empty() {
            parts.push(format!("Действует до: {till}"));
        }
    }
    let items = match d.get("items")? {
        Js::Arr(list) => list.into_iter().take(6).collect::<Vec<Js>>(),
        _ => Vec::new(),
    };
    if !items.is_empty() {
        let mut lines = Vec::with_capacity(items.len());
        for item in &items {
            lines.push(item_line(item, &currency)?);
        }
        parts.push(format!("Позиции: {}", lines.join("; ")));
    } else if matches!(&kind_key, k if k == "receipt") {
        parts.push("Назначение: оплата услуг ST96".to_string());
    }
    if d.get("legacy")?.truthy() {
        parts.push(
            "Файл загружен из прежней системы: содержимое хранится только в PDF в кабинете."
                .to_string(),
        );
    }
    Ok(js_slice_end(&js_trim(&parts.join(". ")), 600.0))
}

/// Port of `renderDocumentText` (`crm/shared/cabinet/docText.ts:54`).
pub fn render_document_text(d: Value) -> Result<String, String> {
    render_js(&js_from(&d))
}

// ---- search ---------------------------------------------------------------------------------

fn is_word_char(c: char) -> bool {
    c.is_ascii_digit()
        || c.is_ascii_lowercase()
        || ('\u{430}'..='\u{44f}').contains(&c)
        || c == '\u{451}'
}

/// `v.toLowerCase().replace(/[^0-9a-zа-яё]+/gi, ' ').trim()`.
fn norm(v: &str) -> String {
    let mut out = String::with_capacity(v.len());
    for c in v.to_lowercase().chars() {
        if is_word_char(c) {
            out.push(c);
        } else if !out.ends_with(' ') {
            out.push(' ');
        }
    }
    js_trim(&out)
}

/// `s.match(/\d+/g)` joined: ASCII digits only, as JS `\d` is.
fn digits(s: &str) -> String {
    s.chars().filter(char::is_ascii_digit).collect()
}

/// `/needle\b/` with JS's ASCII-only word boundary: `act` matches in `react`, not in `action`.
fn has_word(haystack: &str, needle: &str) -> bool {
    let mut from = 0;
    while let Some(at) = haystack[from..].find(needle) {
        let end = from + at + needle.len();
        let next_is_word = haystack[end..]
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_');
        if !next_is_word {
            return true;
        }
        from = end;
    }
    false
}

fn has_kind_word(query: &str, kind: &str) -> bool {
    let q = query.to_lowercase();
    match kind {
        "invoice" => {
            q.contains("счёт") || q.contains("счет") || q.contains("invoice") || q.contains("оплат")
        }
        "act" => q.contains("акт") || q.contains("сверк") || has_word(&q, "act"),
        "receipt" => q.contains("чек") || q.contains("receipt"),
        _ => false,
    }
}

/// `v.toLowerCase()`, and the `TypeError` the original raises for a value that has none.
fn norm_js(v: &Js) -> Result<String, String> {
    match v {
        Js::Str(s) => Ok(norm(s)),
        Js::Null => Err(format!(
            "{TYPE_ERROR}Cannot read properties of null (reading 'toLowerCase')"
        )),
        Js::Undef => Err(format!(
            "{TYPE_ERROR}Cannot read properties of undefined (reading 'toLowerCase')"
        )),
        other => Ok(norm(&other.js_string())),
    }
}

/// JS `Math.max`: any NaN argument makes the result NaN, where Rust's `f64::max` ignores it.
fn math_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a >= b {
        a
    } else {
        b
    }
}

/// `opts.key`, then `?? default`: `undefined`, a missing key and `null` take the default, while a
/// `null` opts throws where the original reads its property.
fn opt_number(opts: &Js, key: &str, default: f64) -> Result<f64, String> {
    let value = match opts {
        Js::Undef => Js::Undef,
        other => other.get(key)?,
    };
    Ok(match value {
        Js::Undef | Js::Null => default,
        other => other.to_number(),
    })
}

/// Port of `scoreDocument` (`crm/shared/cabinet/docText.ts:95`).
pub fn score_document(query: String, d: Value) -> Result<f64, String> {
    score_js(&query, &js_from(&d))
}

fn score_js(query: &str, d: &Js) -> Result<f64, String> {
    let q = norm(query);
    if q.is_empty() {
        return Ok(0.0);
    }
    let mut score = 0.0;
    let num = norm_js(&d.get("number")?)?;
    if !num.is_empty() && q.contains(&num) {
        score += 100.0;
    }
    let num_digits = digits(&num);
    if !num.is_empty() && !num_digits.is_empty() && q.contains(&num_digits) {
        score += 60.0;
    }
    let kind = d.get("kind")?;
    if let Js::Str(k) = &kind
        && has_kind_word(query, k)
    {
        score += 40.0;
    }
    let date = doc_date_of(&d.get("issued_at")?).to_lowercase();
    if !date.is_empty() {
        let mut fields = date.split(' ');
        let day = fields.next().unwrap_or("");
        let month = fields.next().unwrap_or("");
        let probe = format!("{day} {}", js_slice_end(month, 4.0));
        if q.contains(&probe) {
            score += 30.0;
        } else if MONTHS.iter().any(|m| {
            let short = js_slice_end(m, 4.0);
            q.contains(&short) && date.contains(&short)
        }) {
            score += 20.0;
        }
    }
    let order_number = d.get("order_number")?;
    if order_number.truthy() && q.contains(&norm_js(&order_number)?) {
        score += 30.0;
    }
    let raw = d.get("amount")?.to_number();
    let zeroed = if raw.is_nan() || raw == 0.0 { 0.0 } else { raw };
    let rounded = js::math_round(zeroed);
    let amount = digits(&js::number_to_string(rounded));
    if amount.len() >= 2 && q.contains(&amount) {
        score += 20.0;
    }
    if matches!(&kind, Js::Str(k) if k == "invoice") {
        let original = query.to_lowercase();
        if ["долг", "оплат", "погас", "заплат"]
            .iter()
            .any(|w| original.contains(w))
        {
            score += 10.0;
        }
    }
    Ok(score)
}

/// Port of `pickRelevantDocuments` (`crm/shared/cabinet/docText.ts:125`).
pub fn pick_relevant_documents(
    query: String,
    docs: Value,
    opts: Value,
) -> Result<Vec<Value>, String> {
    let opts = js_from(&opts);
    let k = math_max(1.0, opt_number(&opts, "k", 2.0)?);
    let max_chars = math_max(200.0, opt_number(&opts, "maxChars", 1200.0)?);
    let pool: Vec<Value> = match &docs {
        Value::Array(items) => items
            .iter()
            .filter(|item| match item {
                Value::Object(o) => o.get("number").is_some_and(Value::is_string),
                _ => false,
            })
            .cloned()
            .collect(),
        _ => Vec::new(),
    };
    if pool.is_empty() {
        return Ok(Vec::new());
    }
    let mut ranked: Vec<(usize, f64)> = Vec::with_capacity(pool.len());
    for (index, doc) in pool.iter().enumerate() {
        ranked.push((index, score_js(&query, &js_from(doc))?));
    }
    js::sort(&mut ranked, |a, b| {
        let delta = b.1 - a.1;
        if delta == 0.0 || delta.is_nan() {
            (a.0 as f64) - (b.0 as f64)
        } else {
            delta
        }
    });
    let mut out: Vec<Value> = Vec::new();
    let mut used = 0.0f64;
    for (index, _) in ranked {
        if out.len() as f64 >= k {
            break;
        }
        let doc = &pool[index];
        let len = utf16_len(&doc_text_js(&js_from(doc))?) + 2;
        if !out.is_empty() && (used + len as f64) > max_chars {
            continue;
        }
        out.push(doc.clone());
        used += len as f64;
    }
    Ok(out)
}

/// Port of `documentsBlock` (`crm/shared/cabinet/docText.ts:150`).
pub fn documents_block(query: String, docs: Value, opts: Value) -> Result<String, String> {
    let picked = pick_relevant_documents(query, docs, opts.clone())?;
    if picked.is_empty() {
        return Ok(String::new());
    }
    let max_chars = opt_number(&js_from(&opts), "maxChars", 1200.0)?;
    let mut body: Vec<String> = Vec::with_capacity(picked.len());
    for doc in &picked {
        body.push(format!("— {}", doc_text_js(&js_from(doc))?));
    }
    let text = format!("Документы клиента (по его запросу):\n{}", body.join("\n"));
    Ok(js_slice_end(&text, max_chars + 200.0))
}

fn doc_text_js(d: &Js) -> Result<String, String> {
    let ready = match d.get("text")? {
        Js::Str(s) => js_trim(&s),
        _ => String::new(),
    };
    if ready.is_empty() {
        return render_js(d);
    }
    Ok(js_slice_end(&ready, 600.0))
}

/// Port of `docText` (`crm/shared/cabinet/docText.ts:118`).
pub fn doc_text(d: Value) -> Result<String, String> {
    doc_text_js(&js_from(&d))
}
