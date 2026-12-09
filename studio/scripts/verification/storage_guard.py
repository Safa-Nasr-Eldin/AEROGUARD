"""Phase 1A continuous storage gate (C: >= 10 GB free for the whole phase).

  py -I studio/scripts/verification/storage_guard.py [--interval 30] [--min-gb 10]

Lightweight monitor: one free-space query per drive every `interval` seconds
(no file scanning), appended as JSON lines to
studio/.artifacts/verification/storage-monitor.jsonl.

If C: falls below the minimum it:
  1. writes studio/.artifacts/verification/STORAGE_HALT (reason + measurement),
  2. stops only processes this project registered in
     studio/.artifacts/verification/owned-pids.json ({"pid", "image", "created"}
     entries, written by `register_owned`). Each PID is re-checked against its
     recorded image name AND its kernel creation time (GetProcessTimes) before
     `taskkill /PID <pid> /T /F`, so a reused PID or an unrelated
     Blender/Chrome/Node process is never touched (AG-1A-04).
     Completed renders are already on disk, so at most the frame in progress is lost,
  3. exits with code 3.
It never deletes files. Other steps (bench capture, packaging) refuse to start
while STORAGE_HALT exists; only the Team Lead clears the condition.
`--check` performs a single measurement and exits 0 (ok) or 3 (below gate).
`--register PID IMAGE` records a project-launched process; `--stop-owned` stops
the registered processes that still match (used to end preview servers).
"""
from __future__ import annotations

import argparse
import ctypes
import datetime as dt
import json
import pathlib
import shutil
import subprocess
import sys
import time

STUDIO = pathlib.Path(__file__).resolve().parents[2]
VERIFY = STUDIO / ".artifacts" / "verification"
LOG = VERIFY / "storage-monitor.jsonl"
HALT = VERIFY / "STORAGE_HALT"
OWNED = VERIFY / "owned-pids.json"


def created_of(pid: int) -> int | None:
    """Kernel creation time (FILETIME ticks) of a live process, or None."""
    k32 = ctypes.windll.kernel32
    h = k32.OpenProcess(0x1000, False, int(pid))  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return None
    try:
        t = [ctypes.c_ulonglong() for _ in range(4)]
        ok = k32.GetProcessTimes(h, *[ctypes.byref(x) for x in t])
        return int(t[0].value) if ok else None
    finally:
        k32.CloseHandle(h)


def register_owned(pid: int, image: str) -> None:
    """Call right after launching a project workload (e.g. subprocess.Popen(...).pid)."""
    VERIFY.mkdir(parents=True, exist_ok=True)
    owned = json.loads(OWNED.read_text(encoding="utf-8")) if OWNED.exists() else []
    owned.append({"pid": int(pid), "image": image.lower(), "created": created_of(pid)})
    OWNED.write_text(json.dumps(owned, indent=1), encoding="utf-8")


def image_of(pid: int) -> str | None:
    out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"],
                         capture_output=True, text=True).stdout.strip()
    return out.split('","')[0].strip('"').lower() if out.startswith('"') else None


def stop_owned() -> list[dict]:
    """Terminate only registered, still-matching project processes."""
    if not OWNED.exists():
        return []
    stopped = []
    for entry in json.loads(OWNED.read_text(encoding="utf-8")):
        same_birth = entry.get("created") is None or created_of(entry["pid"]) == entry["created"]
        if image_of(entry["pid"]) == entry["image"] and same_birth:
            subprocess.run(["taskkill", "/PID", str(entry["pid"]), "/T", "/F"], capture_output=True)
            stopped.append(entry)
    return stopped


def measure():
    return {"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "cFreeGB": round(shutil.disk_usage("C:/").free / 2**30, 3),
            "dFreeGB": round(shutil.disk_usage("D:/").free / 2**30, 3)}


def record(entry):
    VERIFY.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")


def halted():
    return HALT.exists()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--interval", type=float, default=30.0)
    ap.add_argument("--min-gb", type=float, default=10.0)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--halt-file", default=str(HALT), help="override only for self-tests")
    ap.add_argument("--register", nargs=2, metavar=("PID", "IMAGE"))
    ap.add_argument("--stop-owned", action="store_true")
    a = ap.parse_args()
    if a.register:
        register_owned(int(a.register[0]), a.register[1])
        print("REGISTERED", a.register[0], a.register[1], created_of(int(a.register[0])))
        return
    if a.stop_owned:
        print("STOPPED", json.dumps(stop_owned()))
        return
    halt = pathlib.Path(a.halt_file)
    while True:
        m = measure()
        m["minGB"], m["selfTest"] = a.min_gb, a.halt_file != str(HALT)
        m["ok"] = m["cFreeGB"] >= a.min_gb
        record(m)
        if not m["ok"]:
            halt.write_text(json.dumps({"reason": f"C: free {m['cFreeGB']} GB < {a.min_gb} GB gate", **m}, indent=2),
                            encoding="utf-8")
            if not a.check:
                m["stopped"] = stop_owned()
            print("STORAGE_HALT", json.dumps(m), flush=True)
            sys.exit(3)
        if a.check:
            print("STORAGE_OK", json.dumps(m), flush=True)
            return
        time.sleep(a.interval)


if __name__ == "__main__":
    main()
