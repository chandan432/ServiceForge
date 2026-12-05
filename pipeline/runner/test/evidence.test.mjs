// Tests for scripts/curate-evidence.mjs (no network):
//   node --test pipeline/runner/test/evidence.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { GuardError, MAX_FILE_BYTES, curate } from "../../../scripts/curate-evidence.mjs";

const script = fileURLToPath(new URL("../../../scripts/curate-evidence.mjs", import.meta.url));
const RUN = "20260101T000000-new-feature";

function fixture(t, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "evidence-test-"));
  const files = typeof overrides === "function" ? overrides(root) : overrides;
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const runsDir = join(root, "repo", ".pipeline-runs");
  const run = join(runsDir, RUN);
  const defaults = {
    "report.md": "# report", "report.json": JSON.stringify({ status: "escalated" }), "state.json": "{}",
    "review/review.md": "ok", "review/hook-evidence.md": "hooks", "review/attempt-1-transcript.md": "TRANSCRIPT",
    "review/attempt-1-events.jsonl": "{}", "review/attempt-1-prompt.md": "prompt", "review/attempt-1-usage.json": "{}",
    "qa/qa-summary.md": "qa", "qa/backend-tests.log": "log", "memory-write/receipt.json": "{\"status\":\"stored\"}",
    "memory-read-ba/memory.json": "{}", "mcp-acceptance/mcp-config.json": "{}", "mcp-acceptance/mcp-acceptance.json": "{\"ok\":true}",
    "workspace/AGENTS.md": "workspace copy", "implement-exercise/produced/ReservationDecision.java": "class A {}",
    "implement-exercise/classes/A.class": "bin"
  };
  for (const [path, content] of Object.entries({ ...defaults, ...files })) {
    if (content === null) continue;
    mkdirSync(dirname(join(run, path)), { recursive: true });
    writeFileSync(join(run, path), content);
  }
  const opts = { runId: RUN, runsDir, outDir: join(root, "out"), repoRoot: join(root, "repo"), home: join(root, "home") };
  return { root, run, opts };
}

const listAll = dir => existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath ?? e.path, e.name)) : [];

test("copies only allowlisted files and skips transcripts, events, prompts, usage, logs, state, workspace", t => {
  const { opts } = fixture(t);
  const { files } = curate(opts);
  assert.deepEqual(files.map(file => file.path), [
    "implement-exercise/produced/ReservationDecision.java", "mcp-acceptance/mcp-acceptance.json", "memory-read-ba/memory.json",
    "memory-write/receipt.json", "qa/qa-summary.md", "report.json", "report.md", "review/hook-evidence.md", "review/review.md"]);
  const written = listAll(join(opts.outDir, RUN)).map(path => path.slice(join(opts.outDir, RUN).length + 1)).sort();
  assert.deepEqual(written, [...files.map(file => file.path), "MANIFEST.md"].sort());
});

test("absolute repository, home and run paths are sanitized", t => {
  const { opts } = fixture(t, root => ({
    "review/review.md": `see ${join(root, "repo", ".pipeline-runs", RUN, "qa/qa-summary.md")} and ${join(root, "repo", "backend/A.java")} and ${join(root, "home", "x")}`
  }));
  curate(opts);
  const text = readFileSync(join(opts.outDir, RUN, "review/review.md"), "utf8");
  assert.equal(text, "see qa/qa-summary.md and <repo>/backend/A.java and ~/x");
});

test("a planted synthetic token aborts with a guard error and writes nothing", t => {
  const { opts } = fixture(t, { "review/review.md": `leak ${"ghp_" + "X".repeat(36)}` });
  assert.throws(() => curate(opts), error => error instanceof GuardError && /review\/review\.md: secrets scan finding \(github-token\)/.test(error.message) && !error.message.includes("ghp_"));
  assert.equal(existsSync(opts.outDir), false);
});

test("the CLI exits 2 on a guard refusal and 1 on a missing run", t => {
  const { opts, root } = fixture(t, { "review/review.md": `leak ${"ghp_" + "X".repeat(36)}` });
  const base = [script, RUN, "--runs-dir", opts.runsDir, "--out", opts.outDir];
  const refused = spawnSync(process.execPath, base, { encoding: "utf8" });
  assert.equal(refused.status, 2);
  assert.ok(!refused.stderr.includes("ghp_"));
  const missing = spawnSync(process.execPath, [script, "no-such-run", "--runs-dir", opts.runsDir, "--out", join(root, "o2")], { encoding: "utf8" });
  assert.equal(missing.status, 1);
});

test("an oversize file is refused and nothing is written", t => {
  const { opts } = fixture(t, { "review/application.diff": "x".repeat(MAX_FILE_BYTES + 1) });
  assert.throws(() => curate(opts), error => error instanceof GuardError && /application\.diff/.test(error.message));
  assert.equal(existsSync(opts.outDir), false);
});

test("the manifest lists sha256 and bytes and is deterministic across runs", t => {
  const { opts } = fixture(t);
  const first = curate(opts).manifest;
  const second = curate(opts).manifest;
  assert.equal(first, second);
  assert.match(first, /\| `report\.md` \| 8 \| `[a-f0-9]{64}` \|/);
  assert.match(first, /Run status:\*\* escalated/);
  assert.match(first, /Curated from an ignored local run folder; the original is not reproduced here/);
  assert.equal(readFileSync(join(opts.outDir, RUN, "MANIFEST.md"), "utf8"), first);
});

test("invalid JSON is refused, a dry run writes nothing, and an empty run is an error", t => {
  const bad = fixture(t, { "memory-write/receipt.json": "{not json" });
  assert.throws(() => curate(bad.opts), error => error instanceof GuardError && /receipt\.json/.test(error.message));
  const ok = fixture(t);
  assert.ok(curate({ ...ok.opts, dryRun: true }).files.length > 0);
  assert.equal(existsSync(ok.opts.outDir), false);
  const empty = fixture(t, Object.fromEntries(["report.md", "report.json", "review/review.md", "review/hook-evidence.md", "qa/qa-summary.md",
    "memory-write/receipt.json", "memory-read-ba/memory.json", "mcp-acceptance/mcp-acceptance.json", "implement-exercise/produced/ReservationDecision.java"].map(path => [path, null])));
  assert.throws(() => curate(empty.opts), /nothing to curate/);
});
