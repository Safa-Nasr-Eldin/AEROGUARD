"""Compose Phase 1A review sheets from rendered evidence (no retouching).

  py -I studio/scripts/review/compose_sheets.py

Inputs : studio/.artifacts/renders/final, .../rigs, studio/.artifacts/playwright/bench/final
Outputs: full-quality PNG sheets in studio/.artifacts/review/sheets/ and
         WebP review copies (<= 1 MB each, DR-02) in studio/docs/look-dev/renders/.
Labels are added only in the sheet margins; render pixels are scaled, never edited.
"""
from __future__ import annotations

import io
import json
import pathlib
import sys

from PIL import Image, ImageDraw, ImageFont

STUDIO = pathlib.Path(__file__).resolve().parents[2]
R = STUDIO / ".artifacts" / "renders"
B = STUDIO / ".artifacts" / "playwright" / "bench" / "final"
SHEETS = STUDIO / ".artifacts" / "review" / "sheets"
DOCS = STUDIO / "docs" / "look-dev" / "renders"
OCEAN, TEAL, TI, TI300, SIGNAL = (24, 43, 48), (22, 67, 70), (216, 215, 210), (180, 182, 177), (224, 122, 104)


def font(size, bold=False):
    for name in (("segoeuib.ttf" if bold else "segoeui.ttf"), "arial.ttf"):
        try:
            return ImageFont.truetype(f"C:/Windows/Fonts/{name}", size)
        except OSError:
            continue
    return ImageFont.load_default()


def tile(path, w, h=None):
    im = Image.open(path).convert("RGB")
    h = h or round(im.height * w / im.width)
    return im.resize((w, h), Image.LANCZOS)


def header(sheet, title, sub):
    d = ImageDraw.Draw(sheet)
    d.text((40, 28), title, fill=TI, font=font(30, True))
    d.text((40, 70), sub, fill=TI300, font=font(17))


def save(sheet, name):
    SHEETS.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEETS / f"{name}.png")
    webp(sheet, name)


def webp(im, name, limit=1_000_000):
    DOCS.mkdir(parents=True, exist_ok=True)
    w = im.width
    for q in (90, 85, 80, 75, 70):
        for scale in (1.0, 0.85, 0.7, 0.6, 0.5):
            cand = im.resize((round(w * scale), round(im.height * scale)), Image.LANCZOS) if scale < 1 else im
            buf = io.BytesIO()
            cand.save(buf, "WEBP", quality=q, method=6)
            if buf.tell() <= limit:
                (DOCS / f"{name}.webp").write_bytes(buf.getvalue())
                return
    raise SystemExit(f"cannot fit {name} under 1 MB")


def materials_sheet():
    fams = [("mat_titanium", "Brushed titanium", "fan blade roots"), ("mat_steel", "Compressor steel", "HPC stage 3"),
            ("mat_nickel", "Nickel superalloy", "combustor case flange"), ("mat_tbc", "Ceramic TBC", "dome heat shields"),
            ("mat_composite", "Composite case", "fan case, twill"), ("mat_paint", "Satin paint", "spinner, graphite")]
    rigs = [("nocturne", "Hangar Nocturne, raking key"), ("rim", "Low-key, rim dominant"), ("neutral", "Neutral technical")]
    T, M, L = 300, 40, 250
    HW = (6 * T + 5 * 12 - 2 * 12) // 3
    HH = round(HW * 9 / 16)
    W = L + 6 * T + 7 * 12 + M
    H = 180 + 3 * (T + 12) + 70 + HH + 40 + M
    s = Image.new("RGB", (W, H), OCEAN)
    header(s, "Phase 1A: materials under three lighting rigs", "Six material families on real generated parts (not spheres). Cycles CPU, 128 spp, OIDN, Khronos PBR Neutral.")
    d = ImageDraw.Draw(s)
    y0 = 180
    for c, (_, name, part) in enumerate(fams):
        x = L + 12 + c * (T + 12)
        d.text((x, y0 - 50), name, fill=TI, font=font(18, True))
        d.text((x, y0 - 26), part, fill=TI300, font=font(15))
    for r, (rig, label) in enumerate(rigs):
        y = y0 + r * (T + 12)
        d.text((40, y + T // 2 - 12), label, fill=TI, font=font(17))
        for c, (sid, _, _) in enumerate(fams):
            p = R / "final" / f"{sid}__{rig}.png"
            x = L + 12 + c * (T + 12)
            if p.exists():
                s.paste(tile(p, T, T), (x, y))
            else:
                d.rectangle((x, y, x + T, y + T), outline=SIGNAL)
                d.text((x + 12, y + 12), "missing", fill=SIGNAL, font=font(15))
    y = y0 + 3 * (T + 12) + 30
    d.text((40, y), "Same rigs on the fan 3/4 hero (nocturne: 2560×1440; rim and neutral: 50% resolution)", fill=TI, font=font(18, True))
    y += 34
    for i, (path, label) in enumerate([(R / "final" / "fan_34__nocturne.png", "Hangar Nocturne"),
                                       (R / "rigs" / "fan_34__rim.png", "Rim dominant"),
                                       (R / "rigs" / "fan_34__neutral.png", "Neutral technical")]):
        x = L + 12 + i * (HW + 12)
        if path.exists():
            s.paste(tile(path, HW, HH), (x, y))
        d.text((x, y + HH + 6), label, fill=TI300, font=font(15))
    save(s, "sheet-materials-lighting")


def guides(im, cols=5, label=None):
    """Overlay framing guides: 12-column grid and the reserved type field (columns 1..cols)."""
    im = im.copy()
    o = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(o)
    w, h = im.size
    m, g = w * 64 / 1920, w * 24 / 1920
    col = (w - 2 * m - 11 * g) / 12
    for i in range(12):
        x = m + i * (col + g)
        d.rectangle((x, 0, x + col, h), fill=(216, 215, 210, 10))
    x0, x1 = m, m + cols * col + (cols - 1) * g
    d.rectangle((x0, h * 0.28, x1, h * 0.72), outline=(224, 122, 104, 200), width=max(2, w // 900))
    d.text((x0 + 10, h * 0.28 + 8), f"type field, columns 1–{cols}", fill=(224, 122, 104, 230),
           font=font(max(14, w // 70)))
    if label:
        d.text((w - m - w // 9, m * 0.6), label, fill=(216, 215, 210, 235), font=font(max(18, w // 40), True))
    return Image.alpha_composite(im.convert("RGBA"), o).convert("RGB")


def framing_sheet():
    TW = 900
    # (shot, caption, label, type-field columns measured from the subject's left edge)
    items = [("fan_front", "Fan, frontal", None, 5), ("fan_34", "Fan, three-quarter hero", None, 4),
             ("side_technical", "Fan, side technical half-section", None, 5),
             ("study_34", "Complete engine, three-quarter", "STUDY", 4),
             ("study_side", "Complete engine, profile", "STUDY", 2), ("study_front", "Complete engine, nose-on", "STUDY", 5)]
    rows = 3
    th = round(TW * 9 / 16)
    W, H = 40 * 2 + TW * 2 + 24, 130 + rows * (th + 56) + 40
    s = Image.new("RGB", (W, H), OCEAN)
    header(s, "Phase 1A: silhouette and framing", "Type field: negative space reserved for headline and copy (12-column grid, 64/24 px at 1920). STUDY: render-only proxy nacelle, not production geometry.")
    d = ImageDraw.Draw(s)
    for i, (sid, label, tag, cols) in enumerate(items):
        p = R / "final" / f"{sid}__nocturne.png"
        x, y = 40 + (i % 2) * (TW + 24), 130 + (i // 2) * (th + 56)
        if p.exists():
            s.paste(guides(tile(p, TW, th), cols, tag), (x, y))
        d.text((x, y + th + 8), label, fill=TI, font=font(17))
    save(s, "sheet-silhouette-framing")
    # Macro strip
    ms = [("fan_macro", "Fan blade roots / LE"), ("hpc_macro", "HPC blades and vanes"), ("comb_macro", "Dilution hole + collar"),
          ("flange_macro", "Bolted case flange")]
    T = 600
    s = Image.new("RGB", (40 * 2 + 4 * T + 3 * 20, 130 + T + 60), OCEAN)
    header(s, "Phase 1A: macro tests", "2048×2048 renders shown at 600 px. Full-resolution files are listed in the review index.")
    d = ImageDraw.Draw(s)
    for i, (sid, label) in enumerate(ms):
        p = R / "final" / f"{sid}__nocturne.png"
        x = 40 + i * (T + 20)
        if p.exists():
            s.paste(tile(p, T, T), (x, 130))
        d.text((x, 130 + T + 10), label, fill=TI, font=font(17))
    save(s, "sheet-macros")


def comparison_sheet():
    pairs = [("fan_front", "no cutaway"), ("fan_34", "no cutaway"), ("study_34", "STUDY nacelle"),
             ("hpc_stage", "browser: render-only cutaway stripped by design"),
             ("comb_detail", "browser: render-only cutaway stripped by design")]
    TW = 760
    th = round(TW * 9 / 16)
    W, H = 40 * 2 + TW * 2 + 24, 160 + len(pairs) * (th + 50) + 20
    s = Image.new("RGB", (W, H), OCEAN)
    perf = json.loads((STUDIO / ".artifacts" / "performance" / "bench-final.json").read_text(encoding="utf-8")) \
        if (STUDIO / ".artifacts" / "performance" / "bench-final.json").exists() else {}
    header(s, "Phase 1A: Blender (Cycles) against the browser (three.js)",
           f"Same manifest cameras. Browser: {perf.get('renderer', 'n/a')[:70]}, Chromium {perf.get('browser', '')}, 1920×1080, DPR 1.")
    d = ImageDraw.Draw(s)
    d.text((40, 120), "Blender: Cycles CPU, 128 spp", fill=TI300, font=font(16))
    d.text((40 + TW + 24, 120), "Browser: Meshopt GLB, baked rig environment, calibrated shadowing key", fill=TI300, font=font(16))
    for i, (sid, note) in enumerate(pairs):
        y = 150 + i * (th + 50)
        a, b = R / "final" / f"{sid}__nocturne.png", B / f"{sid}.png"
        if a.exists():
            s.paste(tile(a, TW, th), (40, y))
        if b.exists():
            s.paste(tile(b, TW, th), (40 + TW + 24, y))
        st = perf.get("presets", {}).get(sid, {})
        d.text((40, y + th + 6), f"{sid}: {note}", fill=TI, font=font(15))
        if st:
            d.text((40 + TW + 24, y + th + 6), f"{st.get('sceneTriangles', st['triangles']):,.0f} triangles, {st['calls']} draw calls (capped display, see performance report)",
                   fill=TI300, font=font(15))
    save(s, "sheet-blender-browser")


def singles():
    for p in sorted((R / "final").glob("*.png")):
        if p.stem.startswith("mat_"):
            continue
        webp(Image.open(p).convert("RGB"), p.stem.replace("__", "--"))
    for p in sorted(B.glob("*.png")):
        webp(Image.open(p).convert("RGB"), "browser--" + p.stem)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    materials_sheet()
    framing_sheet()
    comparison_sheet()
    singles()
    for f in sorted(DOCS.glob("*.webp")):
        print(f.name, f.stat().st_size)
