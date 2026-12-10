#!/usr/bin/env python3
"""Visual verification of the Rust `renderPdf` port against the original TypeScript.

For each requested recorded case (a line of `cases.jsonl`) the original is rendered through
`npx tsx tools/render-original.mts` and the port through `node tools/render-port.mjs`, and the
two PDFs are compared with pymupdf:

* the rendered page, pixel by pixel at 150 dpi (this is the visual contract: same layout, same
  glyphs, same colours, same positions);
* the text spans: reading order, x/y within ±2 pt, font size, colour, and the text itself after
  NFC normalisation — a few recorded inputs carry characters Inter has no glyphs for (CJK,
  emoji), where the two documents extract the *same* notdef boxes but different Unicode, and
  those lines are reported separately instead of failing;
* the acid strip at the bottom of the page (#D8FF3F, 5 pt tall) from a 100 dpi pixmap;
* the facsimile signature image and its rectangle;
* the clickable offer link (URI and rectangle).

Usage:
    python3 tools/verify.py                # the four representative cases
    python3 tools/verify.py 61 62 63 64    # explicit case indices
    python3 tools/verify.py all            # every recorded case that produced a PDF
"""

from __future__ import annotations

import json
import subprocess
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image

HERE = Path(__file__).resolve().parent
CRATE = HERE.parent
OUT = Path("/tmp/pdfrs")

TOL_PT = 2.0
PIXEL_BUDGET = 0.003  # fraction of pixels that may differ (anti-aliasing, not layout)
PIXEL_LEVEL = 32
ACID = (216, 255, 63)
ACID_TOL = 24

DEFAULT_CASES = [61, 62, 63, 64]

# Characters above this that Inter cannot render (CJK, emoji, BOM) are dropped before the texts
# are compared: both documents draw the same notdef box for them, but pdf-lib extracts the glyph
# as U+0000 while krilla keeps the source codepoint in /ActualText. Everything below it — Latin,
# Greek, Cyrillic, punctuation — must match exactly.
RENDERABLE_BELOW = 0x2C00
MISSING_GLYPH = "\x00\ufffd"


@dataclass
class Span:
    text: str
    x: float
    baseline: float
    size: float
    color: int

    @property
    def rgb(self) -> tuple[int, int, int]:
        return ((self.color >> 16) & 0xFF, (self.color >> 8) & 0xFF, self.color & 0xFF)


@dataclass
class Report:
    case: int = 0
    kind: str = "?"
    spans_orig: int = 0
    spans_port: int = 0
    matched: int = 0
    max_dx: float = 0.0
    max_dy: float = 0.0
    size_mismatch: int = 0
    color_mismatch: int = 0
    text_mismatch: list[tuple[str, str]] = field(default_factory=list)
    glyphless: list[tuple[str, str]] = field(default_factory=list)
    skeleton_ok: bool = True
    pixels: float = 0.0
    acid: bool = False
    link: bool = False
    link_rect_delta: float = 0.0
    image: bool = False
    image_rect_delta: float = 0.0
    pages_orig: int = 0
    pages_port: int = 0
    bytes_orig: int = 0
    bytes_port: int = 0
    errors: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return (
            not self.errors
            and self.skeleton_ok
            and self.acid
            and self.link
            and self.image
            and self.pixels <= PIXEL_BUDGET
            and self.max_dx <= TOL_PT
            and self.max_dy <= TOL_PT
            and self.pages_orig == self.pages_port == 1
        )


def normalize(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def has_missing_glyph(text: str) -> bool:
    return any(ch in MISSING_GLYPH for ch in text)


def skeleton(text: str) -> str:
    """The part of a document's text that the font can actually render, in reading order.

    Whitespace is dropped: where the original turns an unrenderable character (a BOM, a CJK
    ideograph) into U+0020, the port keeps the source codepoint in /ActualText — the pixels are
    identical, and the spacing is verified by the pixel comparison, so only letters, digits and
    punctuation are compared here.
    """
    return "".join(
        ch
        for ch in normalize(text)
        if ord(ch) < RENDERABLE_BELOW and ch not in MISSING_GLYPH and not ch.isspace()
    )


def spans_of(page: pymupdf.Page) -> list[Span]:
    out: list[Span] = []
    for block in page.get_text("dict")["blocks"]:
        if block["type"] != 0:
            continue
        for line in block["lines"]:
            for span in line["spans"]:
                if not span["text"].strip():
                    continue
                out.append(
                    Span(
                        text=span["text"],
                        x=span["bbox"][0],
                        baseline=span["origin"][1],
                        size=round(span["size"], 2),
                        color=span["color"],
                    )
                )
    return out


def images_of(page: pymupdf.Page) -> list[tuple[float, float, float, float]]:
    return [tuple(info["bbox"]) for info in page.get_image_info()]


def pixel_difference(orig: pymupdf.Page, port: pymupdf.Page) -> float:
    """Fraction of pixels that differ by more than PIXEL_LEVEL on any channel."""
    a = orig.get_pixmap(dpi=150, colorspace=pymupdf.csRGB)
    b = port.get_pixmap(dpi=150, colorspace=pymupdf.csRGB)
    if (a.width, a.height) != (b.width, b.height):
        return 1.0
    left = np.asarray(Image.frombytes("RGB", (a.width, a.height), a.samples), dtype=np.int16)
    right = np.asarray(Image.frombytes("RGB", (b.width, b.height), b.samples), dtype=np.int16)
    delta = np.abs(left - right).max(axis=2)
    return float((delta > PIXEL_LEVEL).sum()) / float(delta.size)


def acid_present(page: pymupdf.Page) -> bool:
    """The 5 pt strip at PDF y = 0 is the bottom of the pixmap."""
    pix = page.get_pixmap(dpi=100)
    pixels = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    # The strip is ~7 px tall at 100 dpi; the very bottom row is its anti-aliased edge.
    bottom = pixels[-6:-1, :, :3].astype(np.int16)
    close = (np.abs(bottom - np.array(ACID, dtype=np.int16)) <= ACID_TOL).all(axis=2)
    return float(close.mean()) > 0.8


def links_of(page: pymupdf.Page) -> list[tuple[tuple[float, float, float, float], str]]:
    out = []
    for link in page.get_links():
        rect = link.get("from")
        if rect is not None:
            out.append(((rect.x0, rect.y0, rect.x1, rect.y1), link.get("uri") or ""))
    return out


def compare_spans(report: Report, orig: list[Span], port: list[Span]) -> None:
    """Match spans by normalised text in reading order and record the differences."""
    import difflib

    left = [normalize(s.text) for s in orig]
    right = [normalize(s.text) for s in port]

    orig_skeleton = skeleton("".join(left))
    port_skeleton = skeleton("".join(right))
    if orig_skeleton != port_skeleton:
        report.skeleton_ok = False
        report.errors.append(
            "the renderable text differs: "
            f"{orig_skeleton[:80]!r} vs {port_skeleton[:80]!r}"
        )
    matcher = difflib.SequenceMatcher(a=left, b=right, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for a, b in zip(orig[i1:i2], port[j1:j2]):
                report.matched += 1
                report.max_dx = max(report.max_dx, abs(a.x - b.x))
                report.max_dy = max(report.max_dy, abs(a.baseline - b.baseline))
                if abs(a.size - b.size) > 0.01:
                    report.size_mismatch += 1
                if any(abs(a.rgb[i] - b.rgb[i]) > 3 for i in range(3)):
                    report.color_mismatch += 1
            continue
        # A replacement block is either a missing-glyph artefact or a real difference.
        for a, b in zip(left[i1:i2], right[j1:j2]):
            if has_missing_glyph(a) or has_missing_glyph(b):
                report.glyphless.append((a, b))
            else:
                report.text_mismatch.append((a, b))
        if (i2 - i1) != (j2 - j1):
            extra_left = left[i1 + min(i2 - i1, j2 - j1) : i2]
            extra_right = right[j1 + min(i2 - i1, j2 - j1) : j2]
            for text in extra_left:
                (report.glyphless if has_missing_glyph(text) else report.text_mismatch).append((text, ""))
            for text in extra_right:
                (report.glyphless if has_missing_glyph(text) else report.text_mismatch).append(("", text))


def compare(case: int) -> Report:
    report = Report(case=case)
    orig_path = OUT / f"orig-{case}.pdf"
    port_path = OUT / f"port-{case}.pdf"
    if not orig_path.exists():
        report.errors.append("the original was not rendered")
        return report
    if not port_path.exists():
        report.errors.append("the port was not rendered")
        return report
    report.bytes_orig = orig_path.stat().st_size
    report.bytes_port = port_path.stat().st_size
    with pymupdf.open(orig_path) as orig_doc, pymupdf.open(port_path) as port_doc:
        report.pages_orig = orig_doc.page_count
        report.pages_port = port_doc.page_count
        orig = orig_doc[0]
        port = port_doc[0]
        if abs(orig.rect.width - port.rect.width) > 0.01 or abs(orig.rect.height - port.rect.height) > 0.01:
            report.errors.append(
                f"page size {orig.rect.width}x{orig.rect.height} vs {port.rect.width}x{port.rect.height}"
            )
        orig_spans = spans_of(orig)
        port_spans = spans_of(port)
        report.spans_orig = len(orig_spans)
        report.spans_port = len(port_spans)
        compare_spans(report, orig_spans, port_spans)

        report.pixels = pixel_difference(orig, port)
        if report.pixels > PIXEL_BUDGET:
            report.errors.append(f"{report.pixels:.2%} of the pixels differ")

        report.acid = acid_present(port)
        if not report.acid:
            report.errors.append("the acid strip is missing or misplaced")

        orig_links = links_of(orig)
        port_links = links_of(port)
        if not orig_links:
            report.errors.append("the original has no link (bad fixture)")
        elif {uri for _, uri in port_links} != {uri for _, uri in orig_links}:
            report.errors.append(f"link URIs {[u for _, u in port_links]}")
        else:
            report.link = True
            report.link_rect_delta = max(
                max(abs(a[i] - b[i]) for i in range(4))
                for (a, _), (b, _) in zip(orig_links, port_links)
            )
            if report.link_rect_delta > TOL_PT:
                report.errors.append(f"link rectangle off by {report.link_rect_delta:.2f} pt")

        orig_images = images_of(orig)
        port_images = images_of(port)
        if len(port_images) != len(orig_images):
            report.errors.append(f"images {len(port_images)} != {len(orig_images)}")
        elif orig_images:
            report.image = True
            report.image_rect_delta = max(
                max(abs(a[i] - b[i]) for i in range(4))
                for a, b in zip(orig_images, port_images)
            )
            if report.image_rect_delta > TOL_PT:
                report.errors.append(f"signature rectangle off by {report.image_rect_delta:.2f} pt")
        else:
            # `noSignature` cases carry no facsimile in either document.
            report.image = True
    return report


def case_kind(case: int) -> str:
    record = json.loads((CRATE / "cases.jsonl").read_text().split("\n")[case - 1])
    args = record.get("args") or [{}]
    spec = args[0] if isinstance(args[0], dict) else {}
    language = spec.get("language", "ru*")
    return f"{spec.get('kind', '?')}/{spec.get('payerType', '?')}/{language}"


def run(cmd: list[str], cwd: Path) -> None:
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr, file=sys.stderr)
        raise SystemExit(f"command failed: {' '.join(cmd)}")


def main() -> int:
    arg = sys.argv[1:]
    if arg == ["all"]:
        cases = [
            index
            for index, line in enumerate((CRATE / "cases.jsonl").read_text().split("\n"), 1)
            if line and '"ok"' in line
        ]
    elif arg:
        cases = [int(x) for value in arg for x in value.split(",") if x]
    else:
        cases = DEFAULT_CASES

    OUT.mkdir(parents=True, exist_ok=True)
    joined = ",".join(str(c) for c in cases)
    print(f"rendering the original for {len(cases)} case(s) ...")
    run(["npx", "tsx", "tools/render-original.mts", joined, str(OUT)], CRATE)
    print("rendering the port ...")
    for case in cases:
        run(["node", "tools/render-port.mjs", str(case), str(OUT / f"port-{case}.pdf")], CRATE)

    reports = []
    for case in cases:
        report = compare(case)
        report.kind = case_kind(case)
        reports.append(report)

    header = (
        f"{'case':>5} {'document':<22} {'spans':>10} {'dx':>5} {'dy':>5} {'sz':>3} {'col':>3} "
        f"{'pixels':>8} {'acid':>5} {'link':>9} {'img':>8} {'size':>11} {'text':>6} {'':>4}"
    )
    print()
    print(header)
    print("-" * len(header))
    for r in reports:
        spans = f"{r.matched}/{r.spans_orig}/{r.spans_port}"
        link = f"{'ok' if r.link else 'NO'} {r.link_rect_delta:.2f}"
        image = f"{'ok' if r.image else 'NO'} {r.image_rect_delta:.2f}"
        size = f"{r.bytes_orig // 1024}K/{r.bytes_port // 1024}K"
        text = f"~{len(r.text_mismatch)}" if r.text_mismatch else "ok"
        print(
            f"{r.case:>5} {r.kind:<22} {spans:>10} {r.max_dx:5.2f} {r.max_dy:5.2f} "
            f"{r.size_mismatch:>3} {r.color_mismatch:>3} {r.pixels:8.4%} "
            f"{'yes' if r.acid else 'NO':>5} {link:>9} {image:>8} {size:>11} {text:>6} "
            f"{'PASS' if r.ok else 'FAIL':>4}"
        )
        for a, b in r.text_mismatch[:4]:
            print(f"      text differs: {a!r} -> {b!r}")
        for error in r.errors:
            print(f"      error: {error}")

    total_glyphless = sum(len(r.glyphless) for r in reports)
    failed = [r for r in reports if not r.ok]
    print()
    if total_glyphless:
        print(
            f"note: {total_glyphless} line(s) extract differently because Inter has no glyph for "
            f"the character (CJK, emoji): both documents draw the same notdef box; marked '~'."
        )
    if failed:
        print(f"FAIL: {len(failed)} of {len(reports)} case(s) differ")
        return 1
    print(
        f"PASS: all {len(reports)} case(s) match: layout within {TOL_PT} pt, "
        f"pixels within {PIXEL_BUDGET:.1%}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
