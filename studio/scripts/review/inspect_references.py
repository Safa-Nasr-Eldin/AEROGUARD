"""Phase 1A reference inspection (DR-14).

Opens each reference in headed, GPU-backed Chromium and records navigation
evidence (URL, final URL, HTTP status, title, timestamp, renderer). Inspection
captures are written only to the ignored studio/.artifacts/playwright folder;
they are for reading the page, are never redistributed, and are deleted once
the text-only Visual Reference Register is written.

Usage:  py -I studio/scripts/review/inspect_references.py
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

STUDIO = pathlib.Path(__file__).resolve().parents[2]
OUT = STUDIO / ".artifacts" / "playwright" / "reference-inspection"

REFERENCES = [
    ("lusion", "https://lusion.co/"),
    ("activetheory", "https://activetheory.net/"),
    ("bruno-simon", "https://bruno-simon.com/"),
    ("apple-mac-pro", "https://www.apple.com/mac-pro/"),
    ("awwwards-3d", "https://www.awwwards.com/websites/3d/"),
    ("cssda", "https://www.cssdesignawards.com/"),
    ("ge-ge9x", "https://www.geaerospace.com/commercial/aircraft-engines/ge9x"),
    ("cfm-leap", "https://www.cfmaeroengines.com/leap/"),
    ("rr-ultrafan", "https://www.rolls-royce.com/innovation/ultrafan.aspx"),
    ("pw-gtf", "https://www.prattwhitney.com/en/products/commercial-engines/gtf"),
    ("mtu-engines", "https://www.mtu.de/engines/"),
    ("nasa-turbofan", "https://www.grc.nasa.gov/www/k-12/airplane/aturbf.html"),
    ("nasa-compressor", "https://www.grc.nasa.gov/www/k-12/airplane/compress.html"),
    ("nasa-burner", "https://www.grc.nasa.gov/www/k-12/airplane/burner.html"),
    ("wiki-turbofan", "https://en.wikipedia.org/wiki/Turbofan"),
    ("wiki-axial-compressor", "https://en.wikipedia.org/wiki/Axial_compressor"),
    ("wiki-combustor", "https://en.wikipedia.org/wiki/Combustor"),
    ("commons-fan-blade", "https://commons.wikimedia.org/w/index.php?search=turbofan+fan+blades&title=Special:MediaSearch&type=image"),
    ("commons-engine-cutaway", "https://commons.wikimedia.org/w/index.php?search=turbofan+cutaway+museum&title=Special:MediaSearch&type=image"),
    ("commons-combustor", "https://commons.wikimedia.org/w/index.php?search=annular+combustor+liner&title=Special:MediaSearch&type=image"),
    ("apple-macbook-pro", "https://www.apple.com/macbook-pro/"),
    ("porsche-911", "https://www.porsche.com/international/models/911/"),
    ("commons-combustion-chamber", "https://commons.wikimedia.org/w/index.php?search=jet+engine+combustion+chamber&title=Special:MediaSearch&type=image"),
]

RENDERER_JS = (
    "() => { const g = document.createElement('canvas').getContext('webgl2');"
    " if (!g) return 'NO WEBGL2'; const d = g.getExtension('WEBGL_debug_renderer_info');"
    " return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a'; }"
)


def main(only: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    log_path = OUT / "navigation-log.json"
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else {}
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=False, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]
        )
        context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="en-US")
        for key, url in REFERENCES:
            if only and key not in only:
                continue
            if not only and log.get(key, {}).get("inspected"):
                continue  # resumable: keep earlier evidence
            page = context.new_page()
            entry = {"url": url, "inspectedAt": dt.datetime.now(dt.timezone.utc).isoformat()}
            try:
                response = page.goto(url, wait_until="domcontentloaded", timeout=45000)
                entry["status"] = response.status if response else None
                try:
                    page.wait_for_load_state("networkidle", timeout=15000)
                except Exception:
                    entry["networkidle"] = "timeout (page kept streaming; inspected anyway)"
                page.wait_for_timeout(6000)
                entry["finalUrl"] = page.url
                entry["title"] = page.title()
                entry["renderer"] = page.evaluate(RENDERER_JS)
                shots = []
                for i, frac in enumerate((0.0, 1.0, 2.5)):
                    page.mouse.wheel(0, 900 * frac if i else 0)
                    page.wait_for_timeout(2500)
                    path = OUT / f"{key}-{i}.png"
                    page.screenshot(path=str(path))
                    shots.append(path)
                # One downscaled contact image per reference for reading.
                frames = [Image.open(s).convert("RGB").resize((720, 450)) for s in shots]
                sheet = Image.new("RGB", (720, 450 * len(frames)))
                for i, f in enumerate(frames):
                    sheet.paste(f, (0, 450 * i))
                sheet.save(OUT / f"{key}-contact.jpg", quality=80)
                for s in shots:
                    s.unlink()
                entry["inspected"] = True
            except Exception as exc:  # recorded, never fabricated
                entry["inspected"] = False
                entry["error"] = f"{type(exc).__name__}: {str(exc)[:200]}"
            log[key] = entry
            log_path.write_text(json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8")
            print(key, entry.get("status"), entry.get("title", entry.get("error")), flush=True)
            page.close()
        browser.close()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main(sys.argv[1:])
