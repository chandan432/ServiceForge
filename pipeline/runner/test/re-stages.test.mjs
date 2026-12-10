// The reverse-engineering and target-design stage types: the gate the runner recomputes, the loop with stand-in agents,
// locks, gate records and the prerequisite gate. No model, no network.   node --test pipeline/runner/test/re-stages.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { approvalRecord } from "../lib/approval.mjs";
import { RUBRICS, checkArtifacts, expand, gateDecision, isStagnant, parseVerdict, requiredFixes, requiredHeadings } from "../lib/re-stages.mjs";
import { implementations } from "../lib/stages.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const scratch = t => { const dir = mkdtempSync(join(tmpdir(), "re-stages-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const write = (path, text) => { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, text); };
const verdict = (dimensions, findings = [], extra = {}) => ({ score: 99, verdict: "APPROVED", dimensions, critical: {}, findings, ...extra });
const ALL = { "source-code-accuracy": 96, "format-compliance": 96, "completeness": 96, "diagram-quality": 96 };

test("the runner recomputes the score from the dimensions and ignores the validator's own score and verdict", () => {
  const lied = gateDecision(verdict({ ...ALL, "source-code-accuracy": 60 }, [], { score: 99, verdict: "APPROVED" }), RUBRICS.e1);
  assert.equal(lied.score, 83.4);
  assert.equal(lied.decision, "reject", "83.4 is more than five points under the 95 gate");
  assert.deepEqual(lied.low, ["source-code-accuracy 60"]);
  assert.equal(gateDecision(verdict(ALL), RUBRICS.e1).decision, "approved");
  assert.equal(gateDecision(verdict({ ...ALL, "completeness": 92, "format-compliance": 92 }), RUBRICS.e1).decision, "revise", "94.0 is within the five-point revise band");
  assert.equal(gateDecision(verdict({ ...ALL, "source-code-accuracy": 100, "format-compliance": 100, "completeness": 100, "diagram-quality": 89 }), RUBRICS.e1).decision, "revise", "a dimension under the 90 floor blocks approval even at a high average");
});

test("one INVENTED, INCORRECT or MISSING finding rejects at any score, and a not-applicable diagram dimension renormalises the weights", () => {
  for (const tag of ["INVENTED", "INCORRECT", "MISSING"]) {
    const decision = gateDecision(verdict({ ...ALL, "source-code-accuracy": 100, "format-compliance": 100, "completeness": 100, "diagram-quality": 100 }, [{ id: "F-1", tag, severity: "minor", fixable: "agent" }]), RUBRICS.e1);
    assert.equal(decision.score, 100);
    assert.equal(decision.decision, "reject", tag);
  }
  const noDiagram = gateDecision(verdict({ ...ALL, "diagram-quality": "not-applicable" }), RUBRICS.e1);
  assert.equal(noDiagram.ok, true);
  assert.equal(noDiagram.score, 96);
  assert.equal(gateDecision(verdict({ "source-code-accuracy": 96 }), RUBRICS.e1).ok, false, "a missing mandatory dimension is malformed, not a pass");
  assert.equal(gateDecision(verdict({ "requirement-coverage": 90, "constraint-realism": 90, "internal-consistency": 90, "traceability": 90, "clarity": 90 }), RUBRICS.e2).decision, "approved");
});

test("a RESULT line is parsed from the end of the reply; malformed or absent lines are reported, not guessed", () => {
  assert.equal(parseVerdict("notes\nRESULT: {\"score\": 97, \"dimensions\": {}}").verdict.score, 97);
  assert.match(parseVerdict("no verdict here").error, /no final 'RESULT/);
  assert.match(parseVerdict("RESULT: {oops").error, /not valid JSON/);
  assert.match(requiredFixes([{ id: "F-1", tag: "INVENTED", severity: "critical", fixable: "agent", artifact: "a.md", claim: "a screen", evidence: "no match" }, { id: "F-2", tag: "WEAK", fixable: "human", claim: "x" }]), /F-1 INVENTED critical.*a screen.*no match/);
  assert.equal(requiredFixes([{ id: "F-2", fixable: "human" }]), "", "human-only findings are not sent back to the agent");
});

test("three rounds that do not beat the best earlier score are stagnant; improving rounds are not", () => {
  assert.equal(isStagnant([80, 91, 91, 90, 91], 3), true);
  assert.equal(isStagnant([80, 85, 90, 92], 3), false);
  assert.equal(isStagnant([92, 92], 3), false, "not enough rounds to judge yet");
});

test("required headings are read from the skills' own fenced blocks, including the alias blocks used by the C4 and lld skills", () => {
  const skills = ["re-scan-phase", "re-domain-analysis", "re-c4-as-is", "e2-stories-lld-tests"];
  assert.ok(requiredHeadings(root, skills, "source-inventory.md").includes("## Scope"));
  assert.ok(requiredHeadings(root, skills, "bounded-contexts/inventory.md").length >= 3, "the <context> placeholder matches any file name");
  assert.ok(requiredHeadings(root, skills, "c4-as-is/03-containers.md").length > 0, "'every section 01-09' covers each numbered section");
  assert.ok(requiredHeadings(root, skills, "c4-as-is/00-index.md").length > 0);
  assert.ok(requiredHeadings(root, skills, "lld-specs/reservation.md").length > 0, "'each lld-spec' covers every module file");
  assert.equal(requiredHeadings(root, skills, "unknown-document.md"), null);
});

function workspace(t) {
  const dir = scratch(t);
  git(dir, "init", "-q"); git(dir, "config", "user.email", "t@e.x"); git(dir, "config", "user.name", "t");
  mkdirSync(join(dir, ".github/hooks"), { recursive: true });
  mkdirSync(join(dir, ".claude/agents"), { recursive: true });
  mkdirSync(join(dir, ".claude/skills/stub"), { recursive: true });
  cpSync(join(root, ".github/hooks/secrets-scan.mjs"), join(dir, ".github/hooks/secrets-scan.mjs"));
  for (const name of ["prod", "val"]) writeFileSync(join(dir, `.claude/agents/${name}.md`), `---\nname: ${name}\ntools: Read\n---\nstub\n`);
  writeFileSync(join(dir, ".claude/skills/stub/SKILL.md"), "---\nname: stub\n---\n\n```\nRequired headings (doc.md)\n## Scope\n## Findings\n```\n");
  mkdirSync(join(dir, "scripts/re"), { recursive: true });
  symlinkSync(join(root, "scripts/re/cite-check.mjs"), join(dir, "scripts/re/cite-check.mjs"));
  writeFileSync(join(dir, ".git/info/exclude"), "fake-agent.mjs\nfake-state.json\nrun-stage\n");
  git(dir, "add", ".claude", ".github", "scripts"); git(dir, "commit", "-q", "-m", "init");
  return dir;
}

// A stand-in `claude`: the producer writes a document, the validator replies with a scripted RESULT line per round.
function standIn(dir, scores) {
  const file = join(dir, "fake-agent.mjs");
  writeFileSync(file, `#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("fake"); process.exit(0); }
const name = args[args.indexOf("--agent") + 1];
const stateFile = "fake-state.json";
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { prod: 0, val: 0 };
state[name] += 1;
writeFileSync(stateFile, JSON.stringify(state));
let reply = "done";
if (name === "prod") {
  mkdirSync("modernization/x", { recursive: true });
  writeFileSync("modernization/x/doc.md", state.prod === 1 && process.env.FIRST_BAD === "1" ? "# Doc\\n## Scope\\n" : "# Doc\\n## Scope\\nstuff\\n## Findings\\nmore\\n");
} else {
  const plan = ${JSON.stringify(scores)}[Math.min(state.val, ${JSON.stringify(scores)}.length) - 1];
  reply = "reviewed\\nRESULT: " + JSON.stringify(plan);
}
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
console.log(JSON.stringify({ type: "assistant", message: { id: "m" + Math.random(), content: [{ type: "text", text: reply }], usage } }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: reply, num_turns: 1, total_cost_usd: 0.01, usage, permission_denials: [] }));
`, { mode: 0o755 });
  return file;
}

const loopStage = overrides => ({ type: "scored-loop", phase: "analyse", rubric: "e1", rounds: 4, stagnation: 3, artifacts: ["modernization/x/doc.md"], docRoot: "modernization/x/", skills: ["stub"], citations: false,
  producer: { agent: "prod", tools: ["view", "create"], allow: ["write(modernization/**)"], prompt: "write {runId}" }, validator: { agent: "val", tools: ["view"], prompt: "validate" }, ...overrides });
const dims = value => ({ ...ALL, "source-code-accuracy": value, "format-compliance": value, "completeness": value, "diagram-quality": value });
const run = (dir, stage, extra = {}) => { const stageDir = join(dir, "run-stage"); rmSync(stageDir, { recursive: true, force: true }); mkdirSync(stageDir);
  return implementations["scored-loop"]({ stage, stageId: "analyse", stageDir, limits: { maxTokens: 1e6, maxCostUsd: 5 }, context: { repoRoot: dir, runDir: dir, workdir: dir, agentBin: join(dir, "fake-agent.mjs"), agentHost: "claude", runId: "r1", ...extra } }); };

test("scored loop: a revise round feeds the findings back, the next round is approved, and status.md records the events", async t => {
  const dir = workspace(t);
  standIn(dir, [verdict(dims(92), [{ id: "F-1", tag: "WEAK", severity: "major", fixable: "agent", artifact: "modernization/x/doc.md", claim: "thin" }]), verdict(dims(97))]);
  const result = await run(dir, loopStage());
  assert.match(result.summary, /approved in round 2\/4 at 97\/100/);
  assert.equal(result.outputs.history.length, 2);
  assert.equal(result.outputs.history[0].decision, "revise");
  const state = JSON.parse(readFileSync(join(dir, "fake-state.json"), "utf8"));
  assert.deepEqual(state, { prod: 2, val: 2 });
  assert.match(readFileSync(join(dir, "run-stage/attempt-3-prompt.md"), "utf8"), /REVISION MODE \(round 2\)[\s\S]*F-1 WEAK major\] modernization\/x\/doc\.md: thin/);
  const status = readFileSync(join(dir, "modernization/status.md"), "utf8");
  assert.match(status, /phase=analyse \| step=analyse \| iteration=1 \| event=validated \| score=92/);
  assert.match(status, /iteration=2 \| event=validated \| score=97/);
});

test("scored loop: a document missing a required heading never reaches the validator; the round is spent on the mechanical failure", async t => {
  const dir = workspace(t);
  process.env.FIRST_BAD = "1"; t.after(() => { delete process.env.FIRST_BAD; });
  standIn(dir, [verdict(dims(98))]);
  const result = await run(dir, loopStage());
  assert.equal(result.outputs.history[0].mechanical, false);
  assert.match(result.outputs.history[0].problems.join(" "), /lacks the required heading '## Findings'/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "fake-state.json"), "utf8")), { prod: 2, val: 1 }, "the validator ran only once");
});

test("scored loop: one INVENTED finding at a 99 score is rejected, three flat rounds escalate before the cap, and a human-only critical finding stops the loop at once", async t => {
  const dir = workspace(t);
  standIn(dir, [verdict(dims(99), [{ id: "F-1", tag: "INVENTED", severity: "critical", fixable: "agent", claim: "a screen" }]), verdict(dims(99), [{ id: "F-1", tag: "INVENTED", severity: "critical", fixable: "agent", claim: "a screen" }])]);
  await assert.rejects(run(dir, loopStage({ rounds: 2 })), error => error.kind === "gate" && /used its 2 rounds without passing the gate/.test(error.message));

  const flat = workspace(t);
  standIn(flat, [verdict(dims(80)), verdict(dims(91)), verdict(dims(91)), verdict(dims(90)), verdict(dims(91)), verdict(dims(99))]);
  await assert.rejects(run(flat, loopStage({ rounds: 6 })), error => error.kind === "gate" && /stagnant, 3 rounds without beating the best score \(91\)/.test(error.message) && error.details.usage.total > 0);

  const human = workspace(t);
  standIn(human, [verdict(dims(92), [{ id: "F-9", tag: "MISSING", severity: "critical", fixable: "human", claim: "scope call" }])]);
  await assert.rejects(run(human, loopStage()), error => error.kind === "gate" && /need a human decision: F-9 scope call/.test(error.message));
});

test("scored loop: files written outside the stage's scope fail the round", async t => {
  const dir = workspace(t);
  standIn(dir, [verdict(dims(98))]);
  writeFileSync(join(dir, "stray.txt"), "x");
  await assert.rejects(run(dir, loopStage({ rounds: 1 })), error => error.kind === "gate");
  assert.match(JSON.parse(readFileSync(join(dir, "run-stage/history.json"), "utf8"))[0].problems.join(" "), /outside this stage's scope.*stray\.txt/);
});

test("checkArtifacts: citations are verified against the frozen tag, and an approved status written by an agent is refused", async t => {
  const dir = workspace(t);
  const stage = { artifacts: ["modernization/x/doc.md"], docRoot: "modernization/x/", skills: ["stub"], minCitations: 1 };
  write(join(dir, "modernization/x/doc.md"), "# D\n## Scope\nsee `backend/src/main/java/com/serviceforge/service/ReservationService.java:30-40` ok\n## Findings\nStatus: APPROVED\n");
  let check = await checkArtifacts({ stage, cwd: dir, context: {} });
  assert.equal(check.citations, 1);
  assert.ok(check.errors.some(error => /only the runner may record an approval/.test(error)));
  write(join(dir, "modernization/x/doc.md"), "# D\n## Scope\nsee `backend/src/main/java/com/serviceforge/service/ReservationService.java:9000-9001` and `backend/src/main/Nope.java:3`\n## Findings\nx\n");
  check = await checkArtifacts({ stage, cwd: dir, context: {} });
  assert.equal(check.errors.filter(error => /invalid citation/.test(error)).length, 2, check.errors.join(" | "));
  assert.deepEqual(expand(dir, "modernization/x/*.md"), ["modernization/x/doc.md"]);
});

test("lock records hashes and normalises draft to locked; a later change is a gate failure, and verify mode catches tampering", async t => {
  const dir = scratch(t);
  write(join(dir, "modernization/scan/nfr-baseline.md"), "# NFR\nStatus: draft\n- NFR-01 x\n");
  const context = { repoRoot: dir, workdir: dir, runDir: dir };
  const stage = { type: "lock", mode: "record", files: ["modernization/scan/nfr-baseline.md"] };
  const stageDir = join(dir, "s"); mkdirSync(stageDir);
  await implementations.lock({ stage, stageDir, context });
  assert.match(readFileSync(join(dir, "modernization/scan/nfr-baseline.md"), "utf8"), /Status: locked/);
  const locks = JSON.parse(readFileSync(join(dir, "modernization/gates/locks.json"), "utf8"));
  assert.equal(locks["modernization/scan/nfr-baseline.md"].lockedBy, "runner");
  await implementations.lock({ stage: { ...stage, mode: "verify" }, stageDir, context });
  writeFileSync(join(dir, "modernization/scan/nfr-baseline.md"), "# NFR\nStatus: locked\n- NFR-01 weakened\n");
  await assert.rejects(implementations.lock({ stage: { ...stage, mode: "verify" }, stageDir, context }), error => error.kind === "gate" && /changed or never locked/.test(error.message));
  await assert.rejects(implementations.lock({ stage, stageDir, context }), error => error.kind === "gate" && /is locked and has changed/.test(error.message));
});

test("an approval over several files binds the exact content of each; the gate record is written APPROVED only from that approval, and the prerequisite gate names what is missing", async t => {
  const dir = scratch(t);
  write(join(dir, "modernization/specify/scope-decision.md"), "scope\n");
  write(join(dir, "modernization/specify/functional-requirements.md"), "catalog\n");
  const stage = { approves: ["modernization/specify/scope-decision.md", "modernization/specify/functional-requirements.md"], covers: "scope and catalog" };
  const record = approvalRecord({ stageId: "scope-approval", approver: "A. Human", note: "n", context: { workdir: dir }, repoRoot: dir, stage });
  assert.equal(record.artifact.files.length, 2);
  assert.notEqual(record.artifact.sha256, approvalRecord({ stageId: "scope-approval", approver: "A. Human", note: "", context: { workdir: dir }, repoRoot: dir, stage: { approves: [stage.approves[0]] } }).artifact.sha256);
  const runDir = join(dir, "run"); write(join(runDir, "scope-approval/approval.json"), JSON.stringify(record));
  const context = { repoRoot: dir, workdir: dir, runDir };
  await implementations["gate-record"]({ stage: { approval: "scope-approval", file: "modernization/gates/scope-gate.md", title: "Scope gate" }, context });
  const gate = readFileSync(join(dir, "modernization/gates/scope-gate.md"), "utf8");
  assert.match(gate, /Status: APPROVED/); assert.match(gate, /Approved by: A\. Human/); assert.match(gate, /scope-decision\.md/);
  await assert.rejects(implementations["gate-record"]({ stage: { approval: "never-approved", file: "x.md", title: "x" }, context }), /no approval record/);

  const prereq = { requires: ["modernization/specify/functional-requirements.md", "modernization/target/inputs/user-preferences.md"], approvedGates: ["modernization/gates/scope-gate.md", "modernization/gates/architecture-gate.md"], verifyLocks: true };
  await assert.rejects(implementations.prerequisites({ stage: prereq, context }), error => error.kind === "gate" && /missing input modernization\/target\/inputs\/user-preferences\.md/.test(error.message)
    && /architecture-gate\.md is absent/.test(error.message) && /locks\.json is absent/.test(error.message));
  assert.equal(existsSync(join(dir, "modernization/gates/architecture-gate.md")), false, "nothing is backfilled");
});

test("an approval stage names the artifact it is waiting for (the design gate no longer names the spec)", async () => {
  await assert.rejects(implementations.approval({ stage: { artifact: "{designPath}" }, stageId: "design-approval", context: { designPath: "pipeline/design/feature-9-design.md", specPath: "pipeline/features/feature-9-x.md", approvals: [] } }),
    error => error.kind === "approval" && /pipeline\/design\/feature-9-design\.md/.test(error.message) && !/features/.test(error.message));
});

test("a <placeholder> in a required heading means a real heading with that prefix; the template line itself is an error", async t => {
  const dir = workspace(t);
  writeFileSync(join(dir, ".claude/skills/stub/SKILL.md"), "---\nname: stub\n---\n\n```\nRequired headings (adr.md)\n# ADR log\n## ADR-001: <title that names the decision>\n```\n");
  const stage = { artifacts: ["modernization/x/adr.md"], docRoot: "modernization/x/", skills: ["stub"], citations: false };
  write(join(dir, "modernization/x/adr.md"), "# ADR log\n## ADR-001: <title that names the decision>\n");
  assert.ok((await checkArtifacts({ stage, cwd: dir, context: {} })).errors.some(error => /still contains the template placeholder heading/.test(error)));
  write(join(dir, "modernization/x/adr.md"), "# ADR log\n## ADR-001: Keep one deployable\n");
  assert.equal((await checkArtifacts({ stage, cwd: dir, context: {} })).ok, true);
  write(join(dir, "modernization/x/adr.md"), "# ADR log\nnothing\n");
  assert.ok((await checkArtifacts({ stage, cwd: dir, context: {} })).errors.some(error => /lacks the required heading '## ADR-001: <real title>'/.test(error)));
});

test("supporting documents (extras) need to exist and cite correctly but have no heading contract; the same unfixable failure twice escalates at once", async t => {
  const dir = workspace(t);
  write(join(dir, "modernization/x/doc.md"), "# Doc\n## Scope\nx\n## Findings\ny\n");
  write(join(dir, "modernization/x/notes.md"), "free text\n");
  const stage = { artifacts: ["modernization/x/doc.md"], extras: ["modernization/x/notes.md", "modernization/x/missing.md"], docRoot: "modernization/x/", skills: ["stub"], citations: false };
  const check = await checkArtifacts({ stage, cwd: dir, context: {} });
  assert.deepEqual(check.errors, ["missing modernization/x/missing.md"]);
  assert.ok(check.files.includes("modernization/x/notes.md"));
  standIn(dir, [verdict(dims(98))]);
  await assert.rejects(run(dir, loopStage({ rounds: 5, artifacts: ["modernization/x/doc.md", "modernization/x/never-written.md"] })),
    error => error.kind === "gate" && /same mechanical failure repeated in rounds 1 and 2/.test(error.message));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "fake-state.json"), "utf8")), { prod: 2, val: 0 }, "stopped after two producer rounds, not five, and no validator ran");
});

test("resume at the first incomplete step: artifacts that already pass the mechanical checks go straight to the validator, and earlier attempt transcripts are kept", async t => {
  const dir = workspace(t);
  write(join(dir, "modernization/x/doc.md"), "# Doc\n## Scope\nstuff\n## Findings\nmore\n");
  write(join(dir, "run-stage/attempt-1-prompt.md"), "an earlier attempt\n");
  standIn(dir, [verdict(dims(97))]);
  const stageDir = join(dir, "run-stage");
  const result = await implementations["scored-loop"]({ stage: loopStage(), stageId: "analyse", stageDir, limits: { maxTokens: 1e6, maxCostUsd: 5 }, context: { repoRoot: dir, runDir: dir, workdir: dir, agentBin: join(dir, "fake-agent.mjs"), agentHost: "claude", runId: "r1" } });
  assert.match(result.summary, /approved in round 1\/4 at 97\/100/);
  assert.equal(result.outputs.history[0].reusedExistingArtifacts, true);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "fake-state.json"), "utf8")), { prod: 0, val: 1 }, "the producer never ran");
  assert.ok(existsSync(join(stageDir, "attempt-1-prompt.md")) && existsSync(join(stageDir, "attempt-2-prompt.md")), "the validator's transcript did not overwrite attempt 1");
});
