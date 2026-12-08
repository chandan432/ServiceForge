// Runner guardrail and recovery tests. No network, model, Java or backend needed:
//   node --test pipeline/runner/test/runner.test.mjs
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runAgent, agentArgs } from "../lib/agent.mjs";
import { EXIT, StageError, runPipeline } from "../lib/engine.mjs";
import { validateDesign, validateReviewReport, validateSpec, validateTraceability, countDefinitionOfDone } from "../lib/validators.mjs";

const fake = fileURLToPath(new URL("./fake-copilot.mjs", import.meta.url));
chmodSync(fake, 0o755);
const config = { path: "test", runLimits: { maxWallClockSec: 600, maxTotalTokens: 100000, maxAiCredits: 50 }, stageDefaults: { maxAttempts: 2, timeoutSec: 60 } };
const quiet = () => {};
const noSleep = async () => {};

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "runner-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function run(t, stages, implementations, extra = {}) {
  const runDir = extra.runDir ?? join(scratch(t), "run");
  const pipeline = { name: "test", stages: Object.keys(stages) };
  const result = await runPipeline({ runDir, runId: "r1", pipeline, stages, implementations, config: extra.config ?? config,
    context: extra.context ?? {}, sleep: noSleep, log: quiet });
  return { ...result, runDir };
}

test("transient failures retry with backoff, then succeed", async t => {
  let calls = 0;
  const waits = [];
  const runDir = join(scratch(t), "run");
  const { exitCode, state } = await runPipeline({ runDir, runId: "r", pipeline: { name: "p", stages: ["flaky"] },
    stages: { flaky: { type: "flaky", limits: { maxAttempts: 3 } } },
    implementations: { flaky: async () => { calls += 1; if (calls < 3) throw new StageError("transient", "503"); return { summary: "ok" }; } },
    config, context: {}, sleep: async ms => waits.push(ms), log: quiet });
  assert.equal(exitCode, EXIT.OK);
  assert.equal(state.stages.flaky.attempts.length, 3);
  assert.deepEqual(waits, [1000, 2000]);
});

test("invalid output is retried with the validator's feedback, then escalated", async t => {
  const feedbacks = [];
  const { exitCode, state, runDir } = await run(t, { gen: { type: "gen", limits: { maxAttempts: 2 } } },
    { gen: async ({ feedback }) => { feedbacks.push(feedback); throw new StageError("invalid-output", "S-1 is not resolved"); } });
  assert.deepEqual(feedbacks, ["", "S-1 is not resolved"]);
  assert.equal(exitCode, EXIT.NEEDS_HUMAN);
  assert.equal(state.status, "escalated");
  assert.match(readFileSync(join(runDir, "escalation.md"), "utf8"), /S-1 is not resolved[\s\S]*Next step/);
});

test("fatal errors are not retried and a resume skips completed stages", async t => {
  const runDir = join(scratch(t), "run");
  const calls = { a: 0, b: 0 };
  let broken = true;
  const stages = { a: { type: "a" }, b: { type: "b", limits: { maxAttempts: 3 } } };
  const implementations = {
    a: async () => { calls.a += 1; return { summary: "a", context: { fromA: 42 } }; },
    b: async ({ context }) => { calls.b += 1; if (broken) throw new Error("missing file"); return { summary: `b sees ${context.fromA}` }; }
  };
  const first = await run(t, stages, implementations, { runDir });
  assert.equal(first.exitCode, EXIT.FAILED);
  assert.equal(calls.b, 1, "fatal errors must not be retried");
  broken = false;
  const second = await run(t, stages, implementations, { runDir });
  assert.equal(second.exitCode, EXIT.OK);
  assert.equal(calls.a, 1, "completed stage must be skipped on resume");
  assert.equal(second.state.stages.b.summary, "b sees 42", "checkpointed context must be restored");
});

test("stage token limit stops the stage without retrying", async t => {
  let calls = 0;
  const { exitCode, state } = await run(t, { big: { type: "big", limits: { maxAttempts: 3, maxTokens: 500 } } },
    { big: async () => { calls += 1; return { usage: { total: 900, input: 890, output: 10, aiCredits: 1 } }; } });
  assert.equal(calls, 1);
  assert.equal(exitCode, EXIT.NEEDS_HUMAN);
  assert.match(state.escalation.reason, /stage token limit 500 exceeded/);
  assert.equal(state.usage.total, 900, "spent tokens are still accounted");
});

test("run-wide AI-credit limit stops before the next stage", async t => {
  const reached = [];
  const { exitCode, state } = await run(t, { one: { type: "x" }, two: { type: "x" } },
    { x: async ({ stageId }) => { reached.push(stageId); return { usage: { total: 10, aiCredits: 60 } }; } });
  assert.deepEqual(reached, ["one"]);
  assert.equal(exitCode, EXIT.NEEDS_HUMAN);
  assert.match(state.escalation.reason, /AI-credit limit 50 exceeded/);
});

test("approval stage waits for a human and passes after --approve on resume", async t => {
  const runDir = join(scratch(t), "run");
  const stages = { approve: { type: "approval" }, after: { type: "x" } };
  const implementations = {
    approval: async ({ context, stageId }) => {
      if (context.approvals?.includes(stageId)) return { summary: "approved" };
      throw new StageError("approval", "human approval required");
    },
    x: async () => ({ summary: "continued" })
  };
  const waiting = await run(t, stages, implementations, { runDir, context: { approvals: [] } });
  assert.equal(waiting.exitCode, EXIT.NEEDS_HUMAN);
  assert.equal(waiting.state.status, "awaiting-approval");
  const approved = await run(t, stages, implementations, { runDir, context: { approvals: ["approve"] } });
  assert.equal(approved.exitCode, EXIT.OK);
  assert.equal(approved.state.stages.after.summary, "continued");
});

test("cleanups always run, even when a stage fails", async t => {
  let cleaned = false;
  const context = {};
  await run(t, { owner: { type: "owner" } }, { owner: async ({ context: shared }) => {
    shared.cleanups = [async () => { cleaned = true; }];
    throw new Error("boom");
  } }, { context });
  assert.equal(cleaned, true);
});

async function agent(t, scenario, limits = {}, env = {}) {
  const dir = scratch(t);
  Object.assign(process.env, { FAKE_SCENARIO: scenario, ...env });
  t.after(() => { delete process.env.FAKE_SCENARIO; for (const key of Object.keys(env)) delete process.env[key]; });
  return runAgent({ bin: fake, cwd: dir, stageDir: dir, attempt: 1, agent: "review-agent", prompt: "hello",
    tools: ["view"], allow: [], deny: [], limits });
}

test("agent usage is read from the CLI usage file, including cache share and credits", async t => {
  const result = await agent(t, "ok", {}, { FAKE_INPUT_TOKENS: "4000" });
  assert.equal(result.exitCode, 0);
  assert.equal(result.finalMessage, "done");
  assert.deepEqual([result.usage.input, result.usage.output, result.usage.cacheRead, result.usage.uncachedInput],
    [4000, 10, 2000, 2000]);
  assert.equal(result.usage.aiCredits, 0.401);
  assert.ok(result.transcript.endsWith("attempt-1-transcript.md"));
});

test("agent time limit kills the CLI process", async t => {
  const started = Date.now();
  const result = await agent(t, "sleep", { timeoutSec: 1 });
  assert.match(result.killedReason, /time limit 1s exceeded/);
  assert.ok(Date.now() - started < 8000);
});

test("agent model-call limit kills a runaway loop", async t => {
  const result = await agent(t, "loop", { maxModelCalls: 5, timeoutSec: 20 });
  assert.match(result.killedReason, /model-call limit 5 exceeded/);
});

test("hook denials are captured as evidence", async t => {
  const result = await agent(t, "hook-deny");
  assert.deepEqual(result.hookDenials, ["Denied by preToolUse hook: Secrets scan blocked write: github-token"]);
});

test("every agent call carries the guardrail flags", () => {
  const args = agentArgs({ agent: "review-agent", prompt: "p", tools: ["view", "grep"], allow: ["serviceforge(get_part_stock)"],
    deny: ["serviceforge(reserve_part_for_job)"], usageFile: "u", transcriptFile: "t", maxAiCredits: 30 });
  const pairs = flag => args.flatMap((arg, index) => (arg === flag ? [args[index + 1]] : []));
  assert.ok(args.includes("--disable-builtin-mcps") && args.includes("--no-ask-user"));
  assert.deepEqual(args.slice(args.indexOf("--available-tools") + 1, args.indexOf("--available-tools") + 3), ["view", "grep"]);
  for (const rule of ["shell(git push)", "write(.github/**)", "serviceforge(reserve_part_for_job)"]) assert.ok(pairs("--deny-tool").includes(rule), rule);
  assert.deepEqual(pairs("--max-ai-credits"), ["30"]);
});

const fullReport = verdict => ["## 1. Requirements verification", "## 2. Quality audit", "## 3. Security review", "## 4. Compliance", "## 5. Design alignment"]
  .join("\n") + "\n" + ["AC-1", "AC-2", "AC-3", "Q-1", "Q-2", "Q-3", "S-1", "S-2", "S-3", "S-4", "C-1", "C-2", "C-3", "D-1", "D-2", "D-3"]
  .map(id => `- **${id} — ${id === "S-4" ? "Needs Human Decision" : "Pass"}.** evidence`).join("\n") + `\n**Verdict: ${verdict}.** reason`;

test("review contract rejects Ship while an item is not Pass, accepts No-Ship", () => {
  const ship = validateReviewReport(fullReport("Ship"));
  assert.equal(ship.ok, false);
  assert.match(ship.errors.join(), /Ship is invalid while S-4/);
  const noShip = validateReviewReport(fullReport("No-Ship"));
  assert.equal(noShip.ok, true);
  assert.deepEqual(noShip.blocking, ["S-4"]);
  assert.equal(validateReviewReport(fullReport("No-Ship").replace("- **Q-2 — Pass.**", "- Q-2 fine")).ok, false);
});

test("spec contract requires template fields and testable Definition of Done", () => {
  const good = "# Feature 5 — Low stock\n\n| **Status** | x |\n| **One-line intent** | x |\n| **Depends on** | Feature 2 decision \"Local API contract\" |\n| **In scope** | x |\n| **Out of scope** | x |\n\n## Definition of Done\n\n- GET /api/parts/low returns parts below 3\n- threshold 0 returns 400\n\n## Artifacts this feature touches\n";
  assert.deepEqual(validateSpec(good), { ok: true, errors: [], dodCount: 2 });
  const vague = good.replace("- threshold 0 returns 400", "- the feature works correctly").replace("Feature 2 decision \"Local API contract\"", "the previous feature");
  assert.deepEqual(validateSpec(vague).errors.length, 2);
  assert.equal(countDefinitionOfDone("| **Definition of Done** | 1. a<br>2. b<br>3. c |"), 3);
});

test("traceability fails when a DoD item's test is missing or failed", () => {
  const surefire = { passed: new Set(["T#a"]), failed: new Set(["T#b"]) };
  const result = validateTraceability({ dodCount: 3, mapText: "| DOD-01 | `T#a` |\n| DOD-02 | `T#b` |\n", surefire, repoRoot: "." });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["DOD-02: T#b failed", "DOD-03 has no mapped test"]);
});

test("real repository artifacts satisfy their contracts", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const spec = validateSpec(readFileSync(join(root, "pipeline/features/feature-2-parts-reservation.md"), "utf8"));
  assert.equal(spec.dodCount, 20);
  assert.ok(existsSync(join(root, "pipeline/feature2/validation-report.md")));
});

test("a stage whose own tooling is missing fails fast instead of retrying the agent", async t => {
  const { implementations } = await import("../lib/stages.mjs");
  const dir = scratch(t);
  await assert.rejects(implementations.qa({ stage: { nodeSuites: [] }, stageDir: dir, context: { repoRoot: dir, workdir: dir, specPath: "x" } }),
    error => error.kind === "fatal" && /cannot run \.\/mvnw/.test(error.message));
});

test("new specs must carry a review profile for the reviewer", () => {
  const base = "# Feature 5 — X\n\n| **Status** | x |\n| **One-line intent** | x |\n| **Depends on** | Feature 2 decision \"Local API contract\" |\n| **In scope** | x |\n| **Out of scope** | x |\n\n## Definition of Done\n\n- returns 400 for threshold -1\n\n## Artifacts this feature touches\n";
  assert.match(validateSpec(base, { requireProfile: true }).errors.join(), /missing '## Review profile'/);
  const withProfile = base.replace("## Artifacts", "## Review profile\n\n- **AC-2:** a\n- **AC-3:** b\n- **D-1:** c\n- **D-2:** d\n\n## Artifacts");
  assert.deepEqual(validateSpec(withProfile, { requireProfile: true }).errors, []);
});

test("a whole test class can satisfy a regression DoD item only if it ran without failures", () => {
  const surefire = { passed: new Set(["JobControllerTest#books", "OtherTest#a"]), failed: new Set(["OtherTest#b"]) };
  const ok = validateTraceability({ dodCount: 1, mapText: "| DOD-01 | `JobControllerTest` |", surefire, repoRoot: "." });
  assert.equal(ok.ok, true);
  const bad = validateTraceability({ dodCount: 2, mapText: "| DOD-01 | `OtherTest` |\n| DOD-02 | `MissingTest` |", surefire, repoRoot: "." });
  assert.deepEqual(bad.errors, ["DOD-01: OtherTest has failing tests", "DOD-02: MissingTest did not run"]);
});

const goodDesign = [
  "# Feature 9 design", "", "## ADR", "", "**Context:** a dispatcher needs X.", "**Decision:** add a read endpoint.",
  "**Reason:** simplest option, unlike a new table.", "**Impact:** risk of a stale read; handled under the store lock.", "",
  "## Plan", "", "| Task | Owner | Depends on | Output | Done check |", "|---|---|---|---|---|",
  "| T-01 | developer | none | endpoint | returns 200 |", "| T-02 | developer | T-01 | validation | 400 on bad input (highest risk) |",
  "| T-03 | tester | T-02 | tests | all pass |", "| T-04 | reviewer | T-03 | report | verdict |"
].join("\n");

test("a design needs an ADR with Context, Decision, Reason and Impact and a plan of 4 to 6 tasks with a highest-risk marker", () => {
  assert.deepEqual(validateDesign(goodDesign), { ok: true, errors: [], taskCount: 4 });
  const noReason = validateDesign(goodDesign.replace("**Reason:**", "**Because:**"));
  assert.deepEqual(noReason.errors, ["the ADR has no Reason"]);
  assert.match(validateDesign(goodDesign.replace("| T-04 | reviewer | T-03 | report | verdict |", "")).errors.join(), /found 3/);
  assert.match(validateDesign(goodDesign.replace(/ \(highest risk\)/, "")).errors.join(), /highest-risk task/);
  assert.match(validateDesign(goodDesign.replace("## ADR", "## Notes")).errors.join(), /missing '## ADR'/);
  assert.match(validateDesign("anything").errors.join(), /missing '## Plan'/);
});

test("the new-feature pipeline runs design and its human approval after the spec approval and before the developer", () => {
  const config = JSON.parse(readFileSync(join(fileURLToPath(new URL("../../../", import.meta.url)), "pipeline/runner/pipeline.config.json"), "utf8"));
  const order = config.pipelines["new-feature"].stages;
  const at = id => order.indexOf(id);
  assert.ok(at("ba") < at("spec-approval") && at("spec-approval") < at("design") && at("design") < at("design-approval") && at("design-approval") < at("developer"));
  assert.equal(config.stages["design-approval"].type, "approval");
  assert.equal(config.stages.design.agent, "design-agent");
  assert.deepEqual(config.stages.design.allow, ["write(pipeline/design/**)"], "the design agent may write only the design folder");
  assert.match(config.stages.developer.prompt, /\{designPath\}/, "the developer is told which approved design to follow");
});
