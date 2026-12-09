# Phase 1A storage gate: continuous enforcement

**Requirement (Team Lead):** C: must keep **at least 10 GB free for the whole of Phase 1A**, including rendering, browser benchmarking, recording and archive generation. The gate is not just a startup check. If C: drops below 10 GB, the active workload is halted or checkpointed, completed artifacts are preserved, and the blocker is reported straight away. Files are never deleted and the threshold is never waived by the agent.

## Mechanism

[scripts/verification/storage_guard.py](../../scripts/verification/storage_guard.py):

- One free-space query per drive every 30 s, with no file scanning, so its cost on benchmarks is negligible. Each reading is appended to `studio/.artifacts/verification/storage-monitor.jsonl` as `{at, cFreeGB, dFreeGB, minGB, selfTest, ok}`.
- **On a breach** it writes `studio/.artifacts/verification/STORAGE_HALT`, stops `blender.exe` and exits with code 3.
  - Blender writes each PNG and its render-log entry only after a frame completes, so a halt loses at most the frame in progress.
- **Downstream gates:**
  - The render chain starts each Blender step only if `STORAGE_HALT` is absent.
  - [bench_capture.py](../../scripts/review/bench_capture.py) checks the flag at start, before every preset and before every timed run.
  - Packaging checks the flag before and after building the archive.
- `--check` does a single measurement (exit 0 if OK, 3 if below the gate).
- The guard's halt branch was self-tested on 2026-12-08 at 12:13:12 UTC, with a 999 GB threshold and the flag redirected to the scratchpad. That self-test is the one `ok:false` line in the monitor log. Later lines carry `minGB` and `selfTest` so they can't be misread.

## Execution-path verification (all generated output on D:)

| Item | Path |
|---|---|
| TEMP / TMP (shell, cmd, Python, Blender) | `D:\Temp` (Blender: `D:\Temp\blender_*`) |
| npm cache | `D:\Caches\npm` |
| Playwright browsers | `D:\Tools\ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`) |
| Renders, GLBs, textures, sheets, performance JSON, video, package | `D:\Projects\AEROGUARD-Studio\studio\…` |

## Incident log

| When (local) | Event | C: free |
|---|---|---|
| 2026-12-06 | Phase 1A started after the readiness gate | ≥ 10 GB (gate passed) |
| 2026-12-06 20:49:54 | Windows-initiated power-off (winlogon on behalf of SYSTEM, update restart); the render chain was killed after `side_technical` | — |
| 2026-12-06 22:15:15 | User power-off; the second render chain was killed after `mat_titanium` (nocturne) | — |
| 2026-12-07 10:56 | Recovery preflight measured C: below the gate; work continued while the breach was reported as a finding. **The Team Lead rejected this:** a gate breach must halt work. | 5.87 GB |
| 2026-12-07 11:03 | Render workload stopped. All 16 completed renders were verified intact; no further jobs were started. | 5.83 GB |
| 2026-12-07 | Read-only investigation. Main cause: a system-managed `C:\pagefile.sys` at 6.43 GB, plus about 2.7 GB of Office, Edge and Windows update staging. No AEROGUARD output on C:. | — |
| 2026-12-08 (Team Lead) | Pagefile changed to C: 1024 MB fixed and D: 20480–32768 MB; Windows component cleanup and Chrome cache cleanup done | 11.99 GB |
| 2026-12-08 12:12 | Fresh preflight passed. Live pagefiles: C: 1,073,741,824 B, D: 21,474,836,480 B. Protection check clean. Continuous monitor started. | 11.98 GB |
| 2026-12-08 12:13–13:15 | Resumed work: benchmarks (S1–S3), orbit recording, sheet composition, reports. Monitor ran without a breach (133 samples, every C: value ≥ 11.858 GB). Every benchmark preset and run was also gated individually. | min 11.858 GB |
| 2026-12-09 22:42 | Pre-publication check measured C: below the gate. `STORAGE_HALT` written; Git publication halted before any build, test, staging or commit. | 9.999 GB |
| 2026-12-09 (Team Lead) | **Policy amendment:** lightweight Git publication (staging, commit, push, remote verification) may run with ≥ 8 GB free on C: and ≥ 20 GB on D:. The 10 GB minimum still applies to rendering, asset generation, builds and browser testing. A Team Lead amendment, not an agent waiver. | — |
| 2026-12-09 22:43 | Fresh check at the amended threshold passed (`--min-gb 8`; D: 90.414 GB). `STORAGE_HALT` archived as `STORAGE_HALT.2026-12-09T204200Z.resolved-for-git-publication`, for the publication scope only. No build or browser test was run. | 9.997 GB |

The final measurements and the monitor-log summary are in the [Phase 1A review index](../look-dev/phase-1a-review.md).
