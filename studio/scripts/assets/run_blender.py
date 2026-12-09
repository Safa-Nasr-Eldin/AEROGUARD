"""Run a headless Blender script as a registered project workload.

  py -I studio/scripts/assets/run_blender.py <script.py> [blender args...]

Refuses to start while STORAGE_HALT exists or C: is below the gate, then
registers the Blender PID with the storage guard so a breach stops only this
process (AG-1A-04). TEMP/TMP point at D:\\Temp.
"""
import os
import pathlib
import subprocess
import sys

STUDIO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(STUDIO / "scripts" / "verification"))
import storage_guard as guard  # noqa: E402

BLENDER = os.environ.get("AG_BLENDER", r"D:\Tools\Blender\blender-5.2.5-windows-x64\blender.exe")

if guard.halted():
    sys.exit("STORAGE_HALT present: not starting Blender")
m = guard.measure()
if m["cFreeGB"] < 10.0:
    sys.exit(f"C: free {m['cFreeGB']} GB is below the 10 GB gate: not starting Blender")
env = dict(os.environ, TEMP=r"D:\Temp", TMP=r"D:\Temp")
proc = subprocess.Popen([BLENDER, "--factory-startup", "-b", "--python", sys.argv[1], *sys.argv[2:]], env=env)
guard.register_owned(proc.pid, "blender.exe")
sys.exit(proc.wait())
