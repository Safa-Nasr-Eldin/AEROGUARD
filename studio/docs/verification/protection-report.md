# Phase 1A: repository protection report

**Result: CLEAN.** The final pre-package check is `studio/.artifacts/verification/protect-check-final.json`, checked at 2026-12-08T13:15:21Z, with 0 problems. It was checked against snapshot digest `cec2bad87869c78ac4d137491d6335cfab5895132cafcc7a0b925e6fa8dedd71`, taken from [baseline-snapshot.json](baseline-snapshot.json).

The tool is [protect.mjs](../../scripts/verification/protect.mjs). It is read-only: every git call runs with `--no-optional-locks`. It covers plan §8 items B1–B7. On any failure it stops and reports; it never restores or deletes.

| # | Check | Baseline | Result |
|---|---|---|---|
| 1 | Worktree top level, branch, HEAD | `D:/Projects/AEROGUARD-Studio`, `feature/aeroguard-cinematic-studio`, `efefe7fe08709981ce6e843a9924453f4616711d` | unchanged |
| 2 | Git dir, worktree config, index-entries hash | snapshot | unchanged (nothing staged, no commit) |
| 3 | `git worktree list`, every ref (heads, remotes, stash absent) | snapshot | unchanged; no new branch or stash |
| 4 | Shared `info/exclude`, `config`, hooks | SHA-256 in snapshot | unchanged |
| 5 | 49 protected tracked files: normalised blob **and** raw working-tree bytes | `git ls-tree -r efefe7f` | 49 of 49 identical |
| 6 | `git status --porcelain=v2 --untracked-files=all --ignored`: every entry under `studio/` | — | only `studio/` |
| 7 | `git diff --name-only efefe7f` and `git diff --cached --name-only` | empty | empty |
| 8 | Sibling worktree `D:\Projects\AEROGUARD`: HEAD, branch, status hash, digest of its untracked `studio/` | snapshot | unchanged |
| 9 | Link scan (symlinks, junctions, reparse points) under `studio/` and the top level | none | none |

**Checkpoints in this phase** (all clean):
- `protect-check-preflight.json`
- `protect-check-interim.json`
- `protect-check-final.json`

The final summary also records a post-package check.

**Supporting manual read-only checks (2026-12-08):**
- `git status --porcelain`, which shows only `?? studio/`.
- `git diff --quiet efefe7f -- . ':(exclude)studio'`, which reports no difference.
- In the sibling worktree, `git status --porcelain`, which shows `?? studio/` (pre-existing baseline state).

**Actions not taken in Phase 1A:** no commit, push, merge, fetch, rebase, reset or branch switch. No change to `.git/info/exclude` or git config. No write outside `studio/`.

There were no installs outside `studio/`. The Playwright browser lives at `D:\Tools\ms-playwright` (DR-12). The Blender 5.2.5 portable copy at `D:\Tools\Blender` was already present at Phase 0. npm packages are project-local in `studio/node_modules`, with the cache at `D:\Caches\npm`.
