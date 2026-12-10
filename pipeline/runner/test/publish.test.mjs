// The publish stage against a local stand-in for GitHub: a bare git repository as "origin" and a tiny HTTP server that
// records every request. No network, no token, no model.   node --test pipeline/runner/test/publish.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderPr, repoSlug, runPublish } from "../lib/publish.mjs";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const write = (path, text) => { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, text); };

async function setup(t, { existing = [], draft = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "publish-test-"));
  const origin = join(dir, "origin.git");
  git(dir, "init", "--bare", "-q", "-b", "main", origin);
  const work = join(dir, "work");
  mkdirSync(work);
  git(work, "init", "-q", "-b", "main");
  git(work, "config", "user.email", "t@e.x"); git(work, "config", "user.name", "Tester");
  write(join(work, "seed.txt"), "seed\n");
  git(work, "add", "."); git(work, "commit", "-q", "-m", "seed");
  git(work, "remote", "add", "origin", origin);
  git(work, "push", "-q", "origin", "main");
  const baseRevision = git(work, "rev-parse", "--short", "HEAD");
  const ws = join(dir, "ws");
  git(work, "worktree", "add", "-q", "-b", "pipeline/r1", ws, "HEAD");
  write(join(ws, "pipeline/features/feature-9-thing.md"), "# Feature 9 — Thing\n\nbody\n");
  write(join(ws, "pipeline/design/feature-9-design.md"), "## ADR\n");
  write(join(ws, "backend/src/main/Foo.java"), "class Foo {}\n");
  write(join(ws, "backend/src/test/FooTest.java"), "class FooTest {}\n");
  write(join(ws, "docs/reviews/feature-9-review.md"), "report\n");
  write(join(ws, "stray-file.txt"), "must not be committed\n");
  const runDir = join(dir, "run");
  write(join(runDir, "state.json"), JSON.stringify({ host: "claude", elapsedMs: 31000, usage: { total: 1000, cacheRead: 500, aiCredits: 0, costUsd: 0.12 },
    stages: { qa: { summary: "50 backend + 2 node suites passed; 11/11 DoD items traced", attempts: [{ outcome: "passed" }] },
      "mcp-acceptance": { summary: "9/9 live MCP checks passed", attempts: [{ outcome: "passed" }] },
      "dependency-audit": { summary: "61 findings; risk acceptance absent", attempts: [{ outcome: "passed" }] },
      review: { summary: "verdict", attempts: [{ outcome: "invalid-output: x" }, { outcome: "passed" }] } } }));
  write(join(runDir, "spec-approval/approval.json"), JSON.stringify({ approvedBy: "A. Human", approvedAt: "2026-12-08T10:00:00.000Z" }));
  write(join(runDir, "design-approval/approval.json"), JSON.stringify({ approvedBy: "A. Human", approvedAt: "2026-12-08T10:05:00.000Z" }));
  write(join(runDir, "review/review.md"), "- **S-1 — Needs Human Decision.** no native transcript supplied\n- **S-4 — Needs Human Decision.** no risk acceptance\n");
  write(join(runDir, "review/hook-attestation.json"), JSON.stringify({ status: "complete", writeCalls: 6, blockedCalls: 0 }));

  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      res.setHeader("content-type", "application/json");
      if (req.method === "GET") { res.end(JSON.stringify(existing)); return; }
      res.statusCode = 201;
      res.end(JSON.stringify({ number: 12, html_url: "https://github.com/o/r/pull/12", draft }));
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
  const stageDir = join(runDir, "publish");
  mkdirSync(stageDir, { recursive: true });
  const context = { publish: true, publishNoShip: false, reviewVerdict: "Ship", reviewBlocking: [], workdir: ws, branch: "pipeline/r1", baseBranch: "main",
    baseRevision, repoRoot: work, runDir, runId: "r1", intent: "Do a thing", specPath: "pipeline/features/feature-9-thing.md",
    designPath: "pipeline/design/feature-9-design.md", feature: "feature-9", githubToken: "test-token", githubRepo: "o/r",
    githubApiBase: `http://127.0.0.1:${server.address().port}` };
  return { context, stageDir, requests, origin, work, ws };
}

test("nothing is published unless --publish was asked for, and a No-Ship needs its own explicit flag", async t => {
  const env = await setup(t);
  const off = await runPublish({ context: { ...env.context, publish: false }, stageDir: env.stageDir });
  assert.equal(off.status, "skipped");
  assert.match(off.summary, /--publish/);
  const noShip = await runPublish({ context: { ...env.context, reviewVerdict: "No-Ship", reviewBlocking: ["S-1"] }, stageDir: env.stageDir });
  assert.equal(noShip.status, "skipped");
  assert.match(noShip.summary, /--publish-no-ship/);
  assert.equal(env.requests.length, 0, "no GitHub call was made");
  assert.equal(git(env.work, "ls-remote", "origin", "refs/heads/pipeline/r1"), "", "nothing was pushed");
});

test("after a Ship it commits only the publishable folders, pushes only the pipeline branch and opens a DRAFT PR", async t => {
  const env = await setup(t);
  const mainBefore = git(env.work, "ls-remote", "origin", "refs/heads/main");
  const result = await runPublish({ context: env.context, stageDir: env.stageDir });
  assert.equal(result.outputs.prNumber, 12);
  assert.match(result.summary, /draft PR #12/);
  assert.equal(git(env.work, "ls-remote", "origin", "refs/heads/main"), mainBefore, "the base branch on the remote is untouched");
  assert.ok(git(env.work, "ls-remote", "origin", "refs/heads/pipeline/r1"), "the pipeline branch was pushed");
  const committed = git(env.ws, "show", "--name-only", "--format=%B", "HEAD");
  assert.match(committed, /Pipeline-Run: r1/);
  assert.match(committed, /backend\/src\/main\/Foo\.java/);
  assert.doesNotMatch(committed, /stray-file/, "files outside the publishable folders are never added");
  const post = env.requests.find(request => request.method === "POST");
  assert.equal(post.url, "/repos/o/r/pulls");
  assert.equal(post.auth, "Bearer test-token");
  assert.equal(post.body.draft, true);
  assert.equal(post.body.head, "pipeline/r1");
  assert.equal(post.body.base, "main");
  assert.equal(post.body.title, "Feature 9 — Thing");
  for (const heading of ["## Summary", "## What this adds", "## Evidence", "## Review verdict: Ship", "## Known limits", "## AI-use disclosure", "## How to review"]) {
    assert.ok(post.body.body.includes(heading), heading);
  }
  assert.match(post.body.body, /approved by A\. Human on 2026-12-08/);
  assert.match(post.body.body, /50 backend \+ 2 node suites passed; 11\/11 DoD items traced/);
  assert.match(post.body.body, /review: invalid-output then passed/);
  assert.ok(env.requests.every(request => /\/pulls(\?|$)/.test(request.url) && ["GET", "POST"].includes(request.method)), "only reads and one create; nothing else");
});

test("a No-Ship can be published only with the explicit flag, and the draft says so loudly", async t => {
  const env = await setup(t);
  const result = await runPublish({ context: { ...env.context, reviewVerdict: "No-Ship", reviewBlocking: ["S-1", "S-4"], publishNoShip: true }, stageDir: env.stageDir });
  assert.equal(result.outputs.verdict, "No-Ship");
  const post = env.requests.find(request => request.method === "POST");
  assert.ok(post.body.title.startsWith("[No-Ship] "));
  assert.equal(post.body.draft, true);
  assert.match(post.body.body, /## Review verdict: No-Ship/);
  assert.match(post.body.body, /\*\*S-1\*\* Needs Human Decision: no native transcript supplied/);
  assert.match(post.body.body, /not ready to merge until the items above are resolved/);
});

test("an already open PR for the same branches is reused, not duplicated", async t => {
  const env = await setup(t, { existing: [{ number: 7, html_url: "https://github.com/o/r/pull/7" }] });
  const result = await runPublish({ context: env.context, stageDir: env.stageDir });
  assert.match(result.summary, /already open: #7/);
  assert.equal(env.requests.filter(request => request.method === "POST").length, 0);
});

test("it refuses unsafe situations: a PR that is not a draft, a non-pipeline branch, a missing token, an unpushed base", async t => {
  const notDraft = await setup(t, { draft: false });
  await assert.rejects(runPublish({ context: notDraft.context, stageDir: notDraft.stageDir }), error => error.kind === "fatal" && /not created as a draft/.test(error.message));
  const env = await setup(t);
  await assert.rejects(runPublish({ context: { ...env.context, branch: "main" }, stageDir: env.stageDir }), /only pipeline\/<run-id> branches/);
  await assert.rejects(runPublish({ context: { ...env.context, githubToken: "" }, stageDir: env.stageDir }), /no GitHub token/);   // "" means none: tests never read the real Keychain
  await assert.rejects(runPublish({ context: { ...env.context, baseBranch: "does-not-exist" }, stageDir: env.stageDir }), error => error.kind === "fatal");
  await assert.rejects(runPublish({ context: { ...env.context, baseBranch: "" }, stageDir: env.stageDir }), /base branch is unknown/);
});

test("there is no merge code path, no force push and no other branch is ever pushed", () => {
  const source = readFileSync(fileURLToPath(new URL("../lib/publish.mjs", import.meta.url)), "utf8").split("\n").filter(line => !line.trim().startsWith("//")).join("\n");
  assert.ok(!/\/merge|merge_pull_request|"PUT"|"DELETE"|--force|-f\b/.test(source.replace(/is-ancestor|merge-base/g, "")), "no merge, delete or force");
  assert.match(source, /\["push", "-u", "origin", branch\]/);
  assert.equal(repoSlug("https://github.com/chandan432/ServiceForge.git"), "chandan432/ServiceForge");
  assert.equal(repoSlug("git@github.com:chandan432/ServiceForge.git"), "chandan432/ServiceForge");
  assert.ok(renderPr({ context: { intent: "x", specPath: "s", reviewBlocking: [] }, verdict: "Ship", files: [], blocking: [], recoveries: [], usage: {}, specApproval: "a", designApproval: "b", runId: "r", host: "h", base: "m", branch: "pipeline/r", specTitle: "T", qa: "", mcp: "", audit: "", attestation: "" }).includes("Every checklist item is Pass."));
});

test("modernization mode: refuses until the gate records say APPROVED, then commits only modernization/ and opens a draft with the human gates in the description", async t => {
  const env = await setup(t);
  write(join(env.ws, "modernization/scan/source-inventory.md"), "# inv\n");
  write(join(env.ws, "modernization/gates/scope-gate.md"), "# Scope gate\n\nStatus: PENDING\n");
  write(join(env.ws, "modernization/gates/architecture-gate.md"), "# Architecture gate\n\nStatus: APPROVED\n");
  write(join(env.context.runDir, "scope-approval/approval.json"), JSON.stringify({ approvedBy: "A. Human", approvedAt: "2026-12-10T10:00:00.000Z" }));
  write(join(env.context.runDir, "architecture-approval/approval.json"), JSON.stringify({ approvedBy: "A. Human", approvedAt: "2026-12-10T11:00:00.000Z" }));
  const context = { ...env.context, reviewVerdict: undefined, intent: "Reverse engineer the frozen checkpoint" };
  const stage = { kind: "reverse-engineering" };
  await assert.rejects(runPublish({ stage, context, stageDir: env.stageDir }), error => error.kind === "fatal" && /scope-gate\.md is not APPROVED/.test(error.message));
  assert.equal(env.requests.length, 0, "no GitHub call before the gates are signed");
  write(join(env.ws, "modernization/gates/scope-gate.md"), "# Scope gate\n\nStatus: APPROVED\n");
  const result = await runPublish({ stage, context, stageDir: env.stageDir });
  assert.match(result.summary, /draft PR #12/);
  const committed = git(env.ws, "show", "--name-only", "--format=%B", "HEAD");
  assert.match(committed, /modernization\/scan\/source-inventory\.md/);
  assert.doesNotMatch(committed, /backend\/src|stray-file|pipeline\/features/, "only modernization/ is committed in this mode");
  const post = env.requests.find(request => request.method === "POST");
  assert.equal(post.body.draft, true);
  assert.equal(post.body.title, "Module E1: reverse engineering of the frozen legacy checkpoint");
  for (const heading of ["## Summary", "## What this adds", "## Evidence", "## Human gates", "## Known limits", "## AI-use disclosure", "## How to review"]) assert.ok(post.body.body.includes(heading), heading);
  assert.match(post.body.body, /`scope-approval`: approved by A\. Human on 2026-12-10/);
  assert.match(post.body.body, /`architecture-approval`: approved by A\. Human on 2026-12-10/);
});
