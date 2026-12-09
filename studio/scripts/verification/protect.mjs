#!/usr/bin/env node
// AEROGUARD repository protection: capture a baseline snapshot, or check the
// current state against it. Read-only: every git call uses --no-optional-locks,
// and this script never resets, restores, deletes or rewrites anything.
//
//   node protect.mjs capture <snapshot.json>
//   node protect.mjs check   <snapshot.json> [report.json]
//
// Exit codes: 0 = clean, 1 = discrepancy found (stop and report), 2 = usage/error.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const WORKTREE = "D:/Projects/AEROGUARD-Studio";
const SIBLING = "D:/Projects/AEROGUARD";
const BASELINE = "efefe7fe08709981ce6e843a9924453f4616711d";
const BRANCH = "feature/aeroguard-cinematic-studio";
const ALLOWED_PREFIX = "studio/";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const git = (cwd, args, opts = {}) =>
  execFileSync("git", ["--no-optional-locks", ...args], { cwd, maxBuffer: 1 << 28, ...opts });
const gitText = (cwd, args, opts) => git(cwd, args, opts).toString("utf8").trim();
const fileHash = (p) => (existsSync(p) ? sha256(readFileSync(p)) : null);

// Stable JSON so the snapshot digest is reproducible.
const stable = (v) =>
  Array.isArray(v) ? v.map(stable)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])]))
  : v;
const canonical = (v) => JSON.stringify(stable(v), null, 2) + "\n";

function hooks(commonDir) {
  const dir = join(commonDir, "hooks");
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).sort().map((n) => [n, fileHash(join(dir, n))]));
}

function trackedState(cwd, treeish) {
  // Baseline blob per path, the raw working-tree bytes, and git's normalized blob id.
  const entries = gitText(cwd, ["ls-tree", "-r", "-z", treeish]).split("\0").filter(Boolean).map((line) => {
    const [meta, path] = line.split("\t");
    const [mode, type, blob] = meta.split(" ");
    return { path, mode, type, blob };
  });
  const paths = entries.map((e) => e.path);
  const ids = git(cwd, ["hash-object", "--stdin-paths"], { input: paths.join("\n") + "\n" })
    .toString("utf8").trim().split(/\r?\n/);
  return Object.fromEntries(entries.map((e, i) => {
    const abs = join(cwd, e.path);
    const raw = existsSync(abs) ? readFileSync(abs) : null;
    return [e.path, { mode: e.mode, baselineBlob: e.blob, normalizedBlob: raw ? ids[i] : null,
                      rawSha256: raw ? sha256(raw) : null, bytes: raw ? raw.length : null }];
  }));
}

function walkFiles(root, rel = "") {
  const out = {};
  const abs = join(root, rel);
  const st = lstatSync(abs);
  if (st.isSymbolicLink()) return { [rel]: "SYMLINK_OR_JUNCTION" };
  if (st.isFile()) return { [rel]: sha256(readFileSync(abs)) };
  for (const name of readdirSync(abs).sort()) Object.assign(out, walkFiles(root, rel ? `${rel}/${name}` : name));
  return out;
}

function statusEntries(cwd) {
  const text = git(cwd, ["status", "--porcelain=v2", "-z", "--untracked-files=all", "--ignored=matching"]).toString("utf8");
  return text.split("\0").filter(Boolean);
}

function untrackedAndIgnoredContent(cwd) {
  // Hash every untracked or ignored file by content (directories expanded).
  const files = {};
  for (const entry of statusEntries(cwd)) {
    if (!(entry.startsWith("? ") || entry.startsWith("! "))) continue;
    const rel = entry.slice(2).replace(/\/$/, "");
    Object.assign(files, walkFiles(cwd, rel));
  }
  return files;
}

function repoState(cwd) {
  const commonDir = resolve(cwd, gitText(cwd, ["rev-parse", "--git-common-dir"]));
  const gitDir = resolve(cwd, gitText(cwd, ["rev-parse", "--git-dir"]));
  return {
    toplevel: gitText(cwd, ["rev-parse", "--show-toplevel"]),
    branch: gitText(cwd, ["branch", "--show-current"]),
    head: gitText(cwd, ["rev-parse", "HEAD"]),
    gitDir: gitDir.split(sep).join("/"),
    worktreeConfig: fileHash(join(gitDir, "config.worktree")),
    indexEntriesSha256: sha256(git(cwd, ["ls-files", "-s", "-z"])),
    status: statusEntries(cwd),
    commonDir: commonDir.split(sep).join("/"),
  };
}

function capture() {
  const self = repoState(WORKTREE);
  const commonDir = self.commonDir;
  const configList = git(WORKTREE, ["config", "--list", "--show-origin", "--show-scope"]).toString("utf8");
  const configFiles = [...new Set(configList.split(/\r?\n/).map((l) => (l.match(/\tfile:([^\t]+)\t/) || [])[1]).filter(Boolean))].sort();
  const sibling = repoState(SIBLING);
  return {
    schema: 1,
    capturedAt: new Date().toISOString(),
    expected: { worktree: WORKTREE, branch: BRANCH, head: BASELINE, allowedPrefix: ALLOWED_PREFIX },
    worktree: self,
    worktreeList: gitText(WORKTREE, ["worktree", "list", "--porcelain"]),
    refs: gitText(WORKTREE, ["for-each-ref", "--format=%(refname) %(objectname)"]).split(/\r?\n/).filter(Boolean),
    shared: {
      commonDir,
      configSha256: fileHash(join(commonDir, "config")),
      infoExcludeSha256: fileHash(join(commonDir, "info", "exclude")),
      packedRefsSha256: fileHash(join(commonDir, "packed-refs")),
      hooks: hooks(commonDir),
      effectiveConfigSha256: sha256(configList),
      configFiles: Object.fromEntries(configFiles.map((f) => [f, fileHash(resolve(WORKTREE, f))])),
    },
    protected: trackedState(WORKTREE, BASELINE),
    sibling: {
      ...sibling,
      tracked: trackedState(SIBLING, "HEAD"),
      untrackedAndIgnored: untrackedAndIgnoredContent(SIBLING),
    },
  };
}

function linkScan(root) {
  // Node reports both symlinks and NTFS junctions as symbolic links via lstat.
  const found = [];
  const visit = (abs) => {
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) { found.push(abs); return; }
    if (st.isDirectory()) for (const n of readdirSync(abs)) visit(join(abs, n));
  };
  for (const n of readdirSync(root)) if (n !== ".git") visit(join(root, n));
  // Other reparse points (cloud placeholders, dedup) via PowerShell attributes.
  if (process.platform === "win32") {
    const ps = execFileSync("powershell.exe", ["-NoProfile", "-Command",
      `Get-ChildItem -LiteralPath '${root}' -Recurse -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue | ForEach-Object FullName`])
      .toString("utf8").split(/\r?\n/).filter(Boolean);
    for (const p of ps) if (!found.includes(p)) found.push(p);
  }
  return found;
}

function check(snap) {
  const problems = [];
  const eq = (label, a, b) => { if (JSON.stringify(stable(a)) !== JSON.stringify(stable(b))) problems.push({ check: label, expected: b, actual: a }); };
  const now = capture();

  eq("worktree.toplevel", now.worktree.toplevel, snap.expected.worktree);
  eq("worktree.branch", now.worktree.branch, snap.expected.branch);
  eq("worktree.head", now.worktree.head, snap.expected.head);
  eq("worktree.gitDir", now.worktree.gitDir, snap.worktree.gitDir);
  eq("worktree.worktreeConfig", now.worktree.worktreeConfig, snap.worktree.worktreeConfig);
  eq("worktree.indexEntries", now.worktree.indexEntriesSha256, snap.worktree.indexEntriesSha256);
  eq("worktreeList", now.worktreeList, snap.worktreeList);
  eq("refs", now.refs, snap.refs);
  eq("shared", now.shared, snap.shared);

  for (const [path, base] of Object.entries(snap.protected)) {
    const cur = now.protected[path];
    if (!cur) { problems.push({ check: "protected.missing", path }); continue; }
    if (cur.normalizedBlob !== base.baselineBlob) problems.push({ check: "protected.content", path, expected: base.baselineBlob, actual: cur.normalizedBlob });
    if (cur.rawSha256 !== base.rawSha256) problems.push({ check: "protected.rawBytes", path, expected: base.rawSha256, actual: cur.rawSha256 });
  }

  const outside = now.worktree.status.filter((e) => {
    const path = e.split(" ").slice(e.startsWith("1 ") ? 8 : e.startsWith("2 ") ? 9 : 1).join(" ");
    return !path.startsWith(ALLOWED_PREFIX);
  });
  if (outside.length) problems.push({ check: "status.outsideStudio", entries: outside });
  const diffNames = gitText(WORKTREE, ["diff", "--name-only", BASELINE]).split(/\r?\n/).filter(Boolean);
  const cachedNames = gitText(WORKTREE, ["diff", "--cached", "--name-only"]).split(/\r?\n/).filter(Boolean);
  if (diffNames.length) problems.push({ check: "diff.tracked", entries: diffNames });
  if (cachedNames.length) problems.push({ check: "diff.staged", entries: cachedNames });

  eq("sibling", now.sibling, snap.sibling);

  const links = linkScan(WORKTREE);
  if (links.length) problems.push({ check: "links.reparsePoints", entries: links });

  return { checkedAt: now.capturedAt, snapshotDigest: sha256(canonical(snap)), clean: problems.length === 0, problems };
}

// Verify that a write target resolves inside <worktree>/studio with no links on the way.
export function assertInsideStudio(target) {
  const studio = realpathSync(join(WORKTREE, "studio"));
  let probe = resolve(target);
  const missing = [];
  while (!existsSync(probe)) { missing.unshift(probe); probe = resolve(probe, ".."); }
  const real = realpathSync(probe);
  if (real !== studio && !real.startsWith(studio + sep)) throw new Error(`Write target escapes studio/: ${target}`);
  if (lstatSync(probe).isSymbolicLink()) throw new Error(`Write target passes through a link: ${probe}`);
  return target;
}

const [mode, snapPath, reportPath] = process.argv.slice(2);
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("protect.mjs")) {
  if (mode === "capture" && snapPath) {
    const snap = capture();
    const text = canonical(snap);
    writeFileSync(snapPath, text);
    console.log(`snapshot written: ${snapPath}\nsha256: ${sha256(text)}\nprotected files: ${Object.keys(snap.protected).length}\nsibling untracked/ignored files: ${Object.keys(snap.sibling.untrackedAndIgnored).length}`);
  } else if (mode === "check" && snapPath) {
    const snap = JSON.parse(readFileSync(snapPath, "utf8"));
    const result = check(snap);
    if (reportPath) writeFileSync(reportPath, canonical(result));
    console.log(canonical(result));
    process.exit(result.clean ? 0 : 1);
  } else {
    console.error("usage: node protect.mjs capture|check <snapshot.json> [report.json]");
    process.exit(2);
  }
}
