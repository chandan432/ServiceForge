// Stage-level guardrails that need no model: hook canary, approval records, memory-write provenance gate.
//   node --test pipeline/runner/test/stages.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { approvalRecord, contractUnchanged, specContractHash } from "../lib/approval.mjs";
import { assertHookWorks, implementations } from "../lib/stages.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const scratch = t => { const dir = mkdtempSync(join(tmpdir(), "stages-test-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const spec = (status, artifacts = "- `a.java`") => `# Feature 9 — X

| Field | Value |
|---|---|
| **Status** | ${status} |
| **One-line intent** | intent |
| **Depends on** | decision |

## Assumptions and open questions (for human approval)

- A1: strict.

## Definition of Done

- returns 400

## Review profile

- **AC-2:** x

## Artifacts this feature touches

${artifacts}
`;

test("the hook canary passes for both hosts and stops a stage when the hook is missing or fail-open", t => {
  const dir = scratch(t);
  mkdirSync(join(dir, ".github", "hooks"), { recursive: true });
  cpSync(join(root, ".github/hooks/secrets-scan.mjs"), join(dir, ".github/hooks/secrets-scan.mjs"));
  const stageDir = join(dir, "stage");
  mkdirSync(stageDir);
  for (const host of ["copilot", "claude"]) assert.doesNotThrow(() => assertHookWorks(dir, host, stageDir), host);
  writeFileSync(join(dir, ".github/hooks/secrets-scan.mjs"), "console.log('{}');\n");
  for (const host of ["copilot", "claude"]) assert.throws(() => assertHookWorks(dir, host, stageDir), /canary failed/, `${host} fail-open hook`);
  rmSync(join(dir, ".github"), { recursive: true });
  assert.throws(() => assertHookWorks(dir, "copilot", stageDir), /hook missing/);
});

test("an approval binds the approver, the time and the approved spec contract, and detects later drift", t => {
  const dir = scratch(t);
  mkdirSync(join(dir, "ws", "pipeline", "features"), { recursive: true });
  mkdirSync(join(dir, "run", "spec-approval"), { recursive: true });
  const file = join(dir, "ws", "pipeline/features/feature-9-x.md");
  writeFileSync(file, spec("awaiting human approval"));
  const context = { specPath: "pipeline/features/feature-9-x.md", workdir: join(dir, "ws") };
  const record = approvalRecord({ stageId: "spec-approval", approver: "A. Human", note: "ok", context, repoRoot: root, now: new Date("2026-01-02T03:04:05Z") });
  assert.equal(record.approvedBy, "A. Human");
  assert.equal(record.approvedAt, "2026-01-02T03:04:05.000Z");
  assert.match(record.artifact.contractSha256, /^[a-f0-9]{64}$/);
  writeFileSync(join(dir, "run/spec-approval/approval.json"), JSON.stringify(record));
  const check = () => contractUnchanged({ runDir: join(dir, "run"), workdir: join(dir, "ws"), specPath: context.specPath });
  writeFileSync(file, spec("Candidate-built", "- `a.java`\n- `b.java`"));
  assert.equal(check().unchanged, true, "the status line and artifact list may change after approval");
  writeFileSync(file, spec("x").replace("- returns 400", "- returns 200"));
  assert.equal(check().unchanged, false, "a changed Definition of Done voids the approval");
  assert.equal(contractUnchanged({ runDir: join(dir, "nowhere"), workdir: dir, specPath: "x" }).approved, false);
  assert.equal(specContractHash(spec("a")), specContractHash(spec("b")));
});

test("memory-write defers instead of citing an uncommitted review, and never invents approval", async t => {
  const repo = scratch(t);
  git(repo, "init", "-q"); git(repo, "config", "user.email", "t@e.x"); git(repo, "config", "user.name", "t");
  writeFileSync(join(repo, "seed.txt"), "x"); git(repo, "add", "."); git(repo, "commit", "-q", "-m", "init");
  mkdirSync(join(repo, "docs/reviews"), { recursive: true });
  writeFileSync(join(repo, "docs/reviews/feature-9-review.md"), "report\n");
  const stageDir = join(repo, "stage"); mkdirSync(stageDir);
  const context = { repoRoot: repo, runDir: repo, workdir: repo, feature: "feature-9", headRevision: "abc", runId: "r", python: "python3",
    reviewReport: "docs/reviews/feature-9-review.md", reviewVerdict: "No-Ship", reviewBlocking: ["S-1"] };
  const result = await implementations["memory-write"]({ stage: {}, stageDir, context });
  assert.equal(result.status, "skipped");
  assert.match(result.summary, /not committed/);
  const pending = readFileSync(join(stageDir, "pending-remember.sh"), "utf8");
  assert.match(pending, /--status.*proposed/s, "without a human approval record the write is only a proposal");
  assert.doesNotMatch(pending, /--approval-ref/);
  assert.equal(existsSync(join(stageDir, "receipt.json")), false);
});

test("a risk acceptance counts only when a human signed it; the runner never writes one", async t => {
  const repo = scratch(t);
  mkdirSync(join(repo, "p"), { recursive: true });
  writeFileSync(join(repo, "p/package.json"), JSON.stringify({ name: "p", version: "1.0.0", lockfileVersion: 3, requires: true, packages: {} }));
  writeFileSync(join(repo, "p/package-lock.json"), JSON.stringify({ name: "p", version: "1.0.0", lockfileVersion: 3, requires: true, packages: {} }));
  const stage = { projects: ["p"], riskAcceptance: "risk.md" };
  // A fake `npm` keeps this test offline and deterministic.
  const bin = join(repo, "bin"); mkdirSync(bin);
  writeFileSync(join(bin, "npm"), `#!/bin/sh\necho '{"metadata":{"vulnerabilities":{"info":0,"low":0,"moderate":0,"high":1,"critical":0,"total":1}},"vulnerabilities":{}}'\n`, { mode: 0o755 });
  const originalPath = process.env.PATH;
  process.env.PATH = `${bin}:${originalPath}`;
  t.after(() => { process.env.PATH = originalPath; });
  const run = async () => {
    const stageDir = join(repo, `s${Math.random()}`); mkdirSync(stageDir);
    return implementations.audit({ stage, stageDir, context: { repoRoot: repo, workdir: repo } });
  };
  assert.equal((await run()).outputs.accepted, false, "absent");
  writeFileSync(join(repo, "risk.md"), "# Risk acceptance\n\n- **Accepted by:** <name>\n- **Date:** YYYY-MM-DD\n");
  assert.equal((await run()).outputs.accepted, false, "an unsigned template is not an acceptance");
  writeFileSync(join(repo, "risk.md"), "# Risk acceptance\n\n- **Accepted by:** A. Human\n- **Date:** 2026-12-03\n");
  assert.equal((await run()).outputs.accepted, true);
});

test("a review run never overwrites a tracked report; the new one stays in the run folder", async t => {
  const repo = scratch(t);
  git(repo, "init", "-q"); git(repo, "config", "user.email", "t@e.x"); git(repo, "config", "user.name", "t");
  mkdirSync(join(repo, "docs/reviews"), { recursive: true });
  writeFileSync(join(repo, "docs/reviews/feature-9-review.md"), "committed report\n");
  git(repo, "add", "."); git(repo, "commit", "-q", "-m", "init");
  const ids = ["AC-1", "AC-2", "AC-3", "Q-1", "Q-2", "Q-3", "S-1", "S-2", "S-3", "S-4", "C-1", "C-2", "C-3", "D-1", "D-2", "D-3"];
  const report = ["## 1. a", "## 2. b", "## 3. c", "## 4. d", "## 5. e", ...ids.map(id => `- **${id} — Needs Human Decision.** x`), "**Verdict: No-Ship.** y"].join("\n");
  const fake = join(root, "pipeline/runner/test/fake-copilot.mjs");
  mkdirSync(join(repo, ".github", "hooks"), { recursive: true });
  cpSync(join(root, ".github/hooks/secrets-scan.mjs"), join(repo, ".github/hooks/secrets-scan.mjs"));
  process.env.FAKE_REPLY = report;
  t.after(() => { delete process.env.FAKE_REPLY; });
  const stageDir = join(repo, "stage"); mkdirSync(stageDir);
  const result = await implementations.agent({ stage: { agent: "review-agent", tools: ["view"], validate: "review", prompt: "p", saveTo: "docs/reviews/{feature}-review.md" },
    stageId: "review", stageDir, attempt: 1, limits: {}, feedback: "",
    context: { repoRoot: repo, runDir: repo, agentBin: fake, agentHost: "copilot", feature: "feature-9", baseRevision: "HEAD" } });
  assert.match(result.summary, /NOT overwritten/);
  assert.equal(readFileSync(join(repo, "docs/reviews/feature-9-review.md"), "utf8"), "committed report\n");
  assert.match(readFileSync(join(stageDir, "review.md"), "utf8"), /Verdict: No-Ship/);
  assert.equal(result.context.reviewReport, "");
});

test("quota exhaustion is a limit for a human, not a transient error that burns retries", async t => {
  const repo = scratch(t);
  mkdirSync(join(repo, ".github", "hooks"), { recursive: true });
  cpSync(join(root, ".github/hooks/secrets-scan.mjs"), join(repo, ".github/hooks/secrets-scan.mjs"));
  const stageDir = join(repo, "stage"); mkdirSync(stageDir);
  process.env.FAKE_SCENARIO = "quota";
  t.after(() => { delete process.env.FAKE_SCENARIO; });
  const fake = join(root, "pipeline/runner/test/fake-copilot.mjs");
  await assert.rejects(implementations.agent({ stage: { agent: "x", tools: ["view"], validate: "x", prompt: "p" }, stageId: "review", stageDir, attempt: 1,
    limits: {}, context: { repoRoot: repo, runDir: repo, agentBin: fake, agentHost: "copilot" }, feedback: "" }),
  error => error.kind === "limit" && /quota or billing limit reached.*monthly quota/.test(error.message));
});

test("the design approval records who approved which design file, by hash, and the developer may see the design folder", async t => {
  const dir = scratch(t);
  mkdirSync(join(dir, "ws", "pipeline", "design"), { recursive: true });
  writeFileSync(join(dir, "ws", "pipeline/design/feature-9-design.md"), "## ADR\n## Plan\n");
  const context = { designPath: "pipeline/design/feature-9-design.md", workdir: join(dir, "ws") };
  const record = approvalRecord({ stageId: "design-approval", approver: "A. Human", note: "", context, repoRoot: root, now: new Date("2026-01-02T03:04:05Z") });
  assert.equal(record.approvedBy, "A. Human");
  assert.equal(record.artifact.path, context.designPath);
  assert.match(record.artifact.sha256, /^[a-f0-9]{64}$/);
  assert.throws(() => approvalRecord({ stageId: "design-approval", approver: "x", note: "", repoRoot: root,
    context: { designPath: "pipeline/design/missing.md", workdir: join(dir, "ws") } }), /does not exist/);
  const { DEVELOPER_SCOPE } = await import("../lib/stages.mjs");
  for (const path of ["backend/src/main/", "frontend/src/", "pipeline/features/", "pipeline/design/", "pipeline/decisions/"]) assert.ok(DEVELOPER_SCOPE.includes(path), path);
  assert.ok(!DEVELOPER_SCOPE.some(path => path.startsWith("backend/src/test")), "the developer never writes tests");
});

test("the design stage finds the new design file in the worktree, validates it and hands its path on; a missing design is invalid output", async t => {
  const repo = scratch(t);
  git(repo, "init", "-q"); git(repo, "config", "user.email", "t@e.x"); git(repo, "config", "user.name", "t");
  mkdirSync(join(repo, "pipeline/design"), { recursive: true });
  writeFileSync(join(repo, "pipeline/design/README.md"), "folder\n");
  mkdirSync(join(repo, ".github/hooks"), { recursive: true });
  mkdirSync(join(repo, ".claude/agents"), { recursive: true });
  cpSync(join(root, ".github/hooks/secrets-scan.mjs"), join(repo, ".github/hooks/secrets-scan.mjs"));
  cpSync(join(root, ".claude/agents/design-agent.md"), join(repo, ".claude/agents/design-agent.md"));
  git(repo, "add", "."); git(repo, "commit", "-q", "-m", "init");
  const design = ["## ADR", "**Context:** c", "**Decision:** d", "**Reason:** r", "**Impact:** i", "## Plan",
    "| T-01 | dev | none | x | y |", "| T-02 | dev | T-01 | x | y (highest risk) |", "| T-03 | dev | T-02 | x | y |", "| T-04 | qa | T-03 | x | y |"].join("\n");
  const fake = join(repo, "fake-agent.mjs");
  writeFileSync(fake, `#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("fake"); process.exit(0); }
if (process.env.WRITE_DESIGN === "1") writeFileSync("pipeline/design/feature-9-design.md", ${JSON.stringify(design)});
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
console.log(JSON.stringify({ type: "assistant", message: { id: "m1", content: [{ type: "text", text: "done" }], usage } }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "done", num_turns: 1, total_cost_usd: 0.001, usage, permission_denials: [] }));
`, { mode: 0o755 });
  const stage = { agent: "design-agent", cwd: "workdir", validate: "design", tools: ["view", "grep", "glob", "create", "edit"],
    allow: ["write(pipeline/design/**)"], prompt: "design {feature}" };
  const context = { repoRoot: repo, runDir: repo, workdir: repo, agentBin: fake, agentHost: "claude", feature: "feature-9" };
  const run = (env, dirName) => { const stageDir = join(repo, dirName); mkdirSync(stageDir); Object.assign(process.env, env);
    return implementations.agent({ stage, stageId: "design", stageDir, attempt: 1, limits: {}, context, feedback: "" }); };
  t.after(() => { delete process.env.WRITE_DESIGN; });
  await assert.rejects(run({ WRITE_DESIGN: "0" }, "s1"), error => error.kind === "invalid-output" && /expected exactly one new design file pipeline\/design\/feature-9-design\.md, found none/.test(error.message));
  const result = await run({ WRITE_DESIGN: "1" }, "s2");
  assert.equal(result.context.designPath, "pipeline/design/feature-9-design.md");
  assert.match(result.summary, /design pipeline\/design\/feature-9-design\.md with 4 tasks/);
});
