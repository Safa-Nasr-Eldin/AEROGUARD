"""Phase 1A browser evidence: headed, GPU-backed Chromium against the local bench.

  py -I studio/scripts/review/bench_capture.py [--perf [--runs 5] [--uncapped]] | [--video] [--tag NAME]

Every request that is not to 127.0.0.1/localhost is aborted (offline proof); the
run fails if any was attempted. Rejects the run if the WebGL renderer is
SwiftShader or not Intel Iris Xe. --perf and --video are mutually exclusive
(video encoding would distort frame times). --uncapped adds
--disable-gpu-vsync --disable-frame-rate-limit so rAF deltas measure render
throughput instead of the display refresh.
Writes screenshots (and an orbit video) to studio/.artifacts/playwright/bench/<tag>/ and
performance JSON to studio/.artifacts/performance/.
"""
from __future__ import annotations

import argparse
import ctypes
import datetime as dt
import json
import pathlib
import statistics
import sys
import urllib.parse

from playwright.sync_api import sync_playwright

STUDIO = pathlib.Path(__file__).resolve().parents[2]
URL = "http://127.0.0.1:5174/"
HALT = STUDIO / ".artifacts" / "verification" / "STORAGE_HALT"  # written by storage_guard.py


# Throttle detection: Windows/Chrome intermittently drop rAF to ~1 Hz (display sleep, occlusion,
# or unexplained host stalls), whole-run or as ~1 s gaps inside a run. Rejected signatures:
# <= 1.5 frames/s overall, or any single rAF gap >= STALL_MS. Genuine frames in this bench peak
# around 160 ms, so a slow-but-real run stays in the medians (min/max are reported too).
THROTTLE_FPS = 1.5
STALL_MS = 500
MAX_ATTEMPTS = 15  # per configuration, to collect a.runs valid runs; every attempt is recorded


def keep_display_awake():
    """Hold display + system awake for this process only (reverts automatically on exit)."""
    ES_CONTINUOUS, ES_SYSTEM_REQUIRED, ES_DISPLAY_REQUIRED = 0x80000000, 0x1, 0x2
    return bool(ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED))


def storage_gate():
    if HALT.exists():
        print("STORAGE_HALT present: C: below the 10 GB gate; stopping.", HALT.read_text(encoding="utf-8"))
        sys.exit(3)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--perf", action="store_true")
    ap.add_argument("--video", action="store_true")
    ap.add_argument("--tag", default="run")
    ap.add_argument("--presets", default="")
    ap.add_argument("--envrot", default="0")
    ap.add_argument("--query", default="", help="extra bench URL params, e.g. shadow=0")
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--uncapped", action="store_true")
    a = ap.parse_args()
    storage_gate()
    if a.perf and a.video:
        ap.error("--perf and --video are mutually exclusive")
    flags = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist",
             "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
             "--disable-background-timer-throttling", "--disable-features=CalculateNativeWinOcclusion"]
    awake = keep_display_awake()
    if a.uncapped:
        flags += ["--disable-gpu-vsync", "--disable-frame-rate-limit"]
    out = STUDIO / ".artifacts" / "playwright" / "bench" / a.tag
    out.mkdir(parents=True, exist_ok=True)
    perf_dir = STUDIO / ".artifacts" / "performance"
    perf_dir.mkdir(parents=True, exist_ok=True)
    blocked = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False, args=flags)
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1,
                                  record_video_dir=str(out) if a.video else None,
                                  record_video_size={"width": 1920, "height": 1080} if a.video else None)

        def gate(route):
            host = urllib.parse.urlsplit(route.request.url).hostname
            if host in ("127.0.0.1", "localhost"):
                route.continue_()
            else:
                blocked.append(route.request.url)
                route.abort()
        ctx.route("**/*", gate)
        page = ctx.new_page()
        console = []
        page.on("console", lambda m: console.append(f"{m.type}: {m.text}"))
        page.goto(f"{URL}?envRot={a.envrot}&{a.query}", wait_until="load")
        page.wait_for_function("window.__bench && window.__bench.ready", timeout=180000)
        page.wait_for_timeout(3000)
        info = page.evaluate("window.__bench.stats()")
        renderer = info["renderer"]
        ok = "SwiftShader" not in renderer and "Iris(R) Xe" in renderer
        result = {"runAt": dt.datetime.now(dt.timezone.utc).isoformat(), "browser": browser.version,
                  "flags": flags, "headed": True, "uncapped": a.uncapped, "displayHeldAwake": awake,
                  "throttleFps": THROTTLE_FPS, "stallMs": STALL_MS, "invalidRuns": [], "excludedAttempts": [],
                  "viewport": [1920, 1080], "dpr": 1, "renderer": renderer, "rendererAccepted": ok,
                  "blockedNonLocalRequests": blocked, "presets": {}}
        if not ok:
            print("REJECTED renderer:", renderer)
        presets = a.presets.split(",") if a.presets else [c["id"] for c in page.evaluate("window.__bench.manifest.cameras")]
        page.evaluate("window.__bench.hideHud(true)")
        for pid in presets:
            storage_gate()
            page.evaluate(f"window.__bench.applyPreset('{pid}')")
            page.wait_for_timeout(1500)
            page.bring_to_front()
            page.evaluate("window.__bench.resetTiming()")
            page.wait_for_timeout(3000)
            result["presets"][pid] = page.evaluate("window.__bench.stats()")
            ps = result["presets"][pid]
            if ps["samples"] <= THROTTLE_FPS * 3 or ps["maxDelta"] >= STALL_MS:
                result["invalidRuns"].append(f"preset {pid}: {ps['samples']} frames in 3 s, max gap {ps['maxDelta']:.0f} ms (throttled)")
            page.screenshot(path=str(out / f"{pid}.png"), timeout=120000)
            print(pid, {k: result["presets"][pid][k] for k in ("triangles", "calls", "p50", "p95")}, flush=True)
        if a.perf:
            # Configurations: the fan hero as framed, and the heaviest case (every module visible,
            # i.e. fan + HPC stage + combustor) from the same camera. Each: a.runs x 10 s orbit.
            configs = {"orbit10s_fan_34": None, "orbit10s_all_modules": ["FAN", "HPC", "COMB"]}
            result["orbit"] = {}
            for cname, keys in configs.items():
                runs = []
                for i in range(MAX_ATTEMPTS):
                    if sum(r["valid"] for r in runs) >= a.runs:
                        break
                    storage_gate()
                    page.evaluate("window.__bench.applyPreset('fan_34')")
                    if keys:
                        page.evaluate(f"window.__bench.show({json.dumps(keys)})")
                    page.wait_for_timeout(1500)
                    page.bring_to_front()
                    page.evaluate("window.__bench.resetTiming()")
                    # Scripted 10 s orbit, one full turn, time-based (independent of refresh rate).
                    page.evaluate("""() => new Promise(res => { const t0 = performance.now(); let last = t0;
                        const step = (now) => { window.__bench.orbit((now - last) / 10000 * 2 * Math.PI); last = now;
                        if (now - t0 < 10000) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); })""")
                    st = page.evaluate("window.__bench.stats()")
                    st["attempt"] = i + 1
                    st["valid"] = st["samples"] > THROTTLE_FPS * 10 and st["maxDelta"] < STALL_MS
                    if not st["valid"]:
                        result["excludedAttempts"].append(f"{cname} attempt {i + 1}: {st['samples']} frames in 10 s, max gap {st['maxDelta']:.0f} ms (throttled)")
                    runs.append(st)
                    print(cname, "attempt", i + 1, {k: runs[-1][k] for k in ("valid", "sceneTriangles", "callsMin", "callsMax", "maxDelta", "p50", "p95", "samples")}, flush=True)
                ok = [r for r in runs if r["valid"]]
                if len(ok) < a.runs:
                    result["invalidRuns"].append(f"{cname}: only {len(ok)} valid of {len(runs)} attempts")
                ok = ok[:a.runs]
                result["orbit"][cname] = {"runs": runs, "validRuns": len(ok), "attempts": len(runs),
                                          "medianP50": statistics.median(r["p50"] for r in ok) if ok else None,
                                          "medianP95": statistics.median(r["p95"] for r in ok) if ok else None,
                                          "medianFrames": statistics.median(r["samples"] for r in ok) if ok else None,
                                          "minMaxP50": [min(r["p50"] for r in ok), max(r["p50"] for r in ok)] if ok else None,
                                          "minMaxP95": [min(r["p95"] for r in ok), max(r["p95"] for r in ok)] if ok else None}
        if a.video:  # orbit demo for the review: one slow turn on fan_34, then zoom in and out
            page.evaluate("window.__bench.applyPreset('fan_34')")
            page.wait_for_timeout(800)
            page.evaluate("""() => new Promise(res => { const t0 = performance.now(); let last = t0;
                const step = (now) => { window.__bench.orbit((now - last) / 12000 * 2 * Math.PI); last = now;
                if (now - t0 < 12000) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); })""")
            page.mouse.move(960, 540)
            for d in [-120] * 12 + [120] * 12:
                page.mouse.wheel(0, d)
                page.wait_for_timeout(120)
            page.wait_for_timeout(800)
        if a.perf or a.video:
            page.evaluate("window.__bench.hideHud(false)")
            page.wait_for_timeout(1200)
            page.screenshot(path=str(out / "hud.png"))
        result["console"] = console[-30:]
        (perf_dir / f"bench-{a.tag}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        ctx.close()
        browser.close()
    if blocked:
        print("FAILED offline proof: non-local requests attempted:", blocked)
    if result["invalidRuns"]:
        print("INVALID (throttled) runs:", result["invalidRuns"])
    sys.exit(0 if result["rendererAccepted"] and not blocked and not result["invalidRuns"] else 2)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
