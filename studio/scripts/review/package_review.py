"""Build and verify the Phase 1A review package.

  py -I studio/scripts/review/package_review.py

Output: studio/.artifacts/AEROGUARD-Phase-1A-Review-Package.zip (ZIP_DEFLATED;
PNG/WebP/GLB/MP4/WebM stored, since they are already compressed). The archive
contains PACKAGE-MANIFEST.json (path, bytes, sha256 for every member). After
writing, the archive is reopened: CRC test of every member, then every
member's SHA-256 is recomputed from the archive and compared with the
manifest. Refuses to run, and fails afterwards, if the storage gate flag
(STORAGE_HALT) exists or C: is below 10 GB.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import pathlib
import shutil
import sys
import zipfile

STUDIO = pathlib.Path(__file__).resolve().parents[2]
OUT = STUDIO / ".artifacts" / "AEROGUARD-Phase-1A-Review-Package.zip"
HALT = STUDIO / ".artifacts" / "verification" / "STORAGE_HALT"
STORED = {".png", ".webp", ".glb", ".webm", ".mp4", ".jpg", ".zip", ".blend", ".hdr"}

# (glob relative to studio/, archive folder)
CONTENT = [
    ("docs/**/*", "docs"),
    ("assets/provenance/**/*", "assets/provenance"),
    ("assets/blender/**/*.py", "source/assets/blender"),
    ("scripts/**/*.py", "source/scripts"),
    ("scripts/**/*.mjs", "source/scripts"),
    ("bench/index.html", "source/bench"),
    ("bench/main.js", "source/bench"),
    ("package.json", "source"),
    ("package-lock.json", "source"),
    (".gitignore", "source"),
    ("assets/build/aeroguard_lookdev.blend", "blender"),
    ("assets/build/textures/*.png", "blender/textures"),
    ("assets/build/build_report.json", "blender"),
    ("assets/build/key_calibration.json", "blender"),
    (".artifacts/renders/final/*", "renders/final"),
    (".artifacts/renders/rigs/*", "renders/rigs"),
    (".artifacts/review/sheets/*.png", "sheets"),
    ("bench/public/lookdev/*", "browser/asset"),
    (".artifacts/playwright/bench/final/*", "browser/final"),
    (".artifacts/playwright/bench/video/*", "browser/video"),
    (".artifacts/performance/*.json", "browser/performance"),
    (".artifacts/playwright/reference-inspection/navigation-log.json", "governance/reference-inspection"),
    (".artifacts/verification/*", "governance/verification"),
]


def gate():
    if HALT.exists():
        sys.exit("STORAGE_HALT present: C: below the 10 GB gate; not packaging.")
    free = shutil.disk_usage("C:/").free / 2**30
    if free < 10:
        sys.exit(f"C: free {free:.2f} GB < 10 GB gate; not packaging.")
    return round(free, 3)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def collect():
    files = {}
    for pattern, dest in CONTENT:
        base = pattern.split("*")[0].rsplit("/", 1)[0] if "*" in pattern else pattern.rsplit("/", 1)[0] if "/" in pattern else ""
        for p in sorted(STUDIO.glob(pattern)):
            if not p.is_file() or p.resolve() == OUT.resolve():
                continue
            rel = p.relative_to(STUDIO / base) if base else p.relative_to(STUDIO)
            files[f"{dest}/{rel.as_posix()}"] = p
    return files


def main():
    c_before = gate()
    files = collect()
    manifest = {"package": OUT.name, "createdAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                "phase": "1A mechanical look-development", "baselineCommit": "efefe7fe08709981ce6e843a9924453f4616711d",
                "cFreeGBBefore": c_before, "files": []}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", allowZip64=True) as z:
        for arc, p in files.items():
            data = p.read_bytes()
            ctype = zipfile.ZIP_STORED if p.suffix.lower() in STORED else zipfile.ZIP_DEFLATED
            z.writestr(zipfile.ZipInfo.from_file(p, arc), data, compress_type=ctype, compresslevel=6)
            manifest["files"].append({"path": arc, "bytes": len(data), "sha256": sha(data)})
        z.writestr("PACKAGE-MANIFEST.json", json.dumps(manifest, indent=2), compress_type=zipfile.ZIP_DEFLATED)

    # Verification pass: reopen, CRC-test, recompute every hash from the archive.
    with zipfile.ZipFile(OUT) as z:
        bad = z.testzip()
        if bad:
            sys.exit(f"CRC failure in {bad}")
        man = json.loads(z.read("PACKAGE-MANIFEST.json"))
        names = set(z.namelist()) - {"PACKAGE-MANIFEST.json"}
        if names != {f["path"] for f in man["files"]}:
            sys.exit("archive members differ from manifest")
        for f in man["files"]:
            if sha(z.read(f["path"])) != f["sha256"]:
                sys.exit(f"hash mismatch {f['path']}")
    c_after = gate()
    digest = sha(OUT.read_bytes())
    summary = {"path": str(OUT), "bytes": OUT.stat().st_size, "sha256": digest, "members": len(man["files"]) + 1,
               "payloadBytes": sum(f["bytes"] for f in man["files"]), "cFreeGBBefore": c_before, "cFreeGBAfter": c_after,
               "verified": "testzip OK; all member SHA-256 match manifest"}
    (STUDIO / ".artifacts" / "AEROGUARD-Phase-1A-Review-Package.verification.json").write_text(
        json.dumps({"summary": summary, "manifest": man}, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
