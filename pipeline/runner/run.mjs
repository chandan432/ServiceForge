#!/usr/bin/env node
// One command for the whole pipeline. Examples:
//   node pipeline/runner/run.mjs --pipeline verify --feature feature-2
//   node pipeline/runner/run.mjs --pipeline new-feature --intent "warn when stock is low"
//   node pipeline/runner/run.mjs --resume <run-id> --approve spec-approval --approved-by "Name" [--approval-note "why"]
//   node pipeline/runner/run.mjs --pipeline new-feature --intent "..." --host claude   (CLAUDE_BIN=codemie-claude optional)
//   node pipeline/runner/run.mjs --resume <run-id> --rerun review
//   node pipeline/runner/run.mjs --pipeline new-feature --intent "..." --publish   (after a Ship: commit, push the pipeline/ branch, open a DRAFT PR; never merges)
//   node pipeline/runner/run.mjs --pipeline implementer-exercise
// Exit codes: 0 completed, 1 failed, 3 stopped for a human (gate, limit, approval).
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { loadState, runPipeline } from "./lib/engine.mjs";
import { writeReport } from "./lib/report.mjs";
import { implementations } from "./lib/stages.mjs";
import { approvalRecord } from "./lib/approval.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configPath = process.env.PIPELINE_CONFIG ?? join(repoRoot, "pipeline/runner/pipeline.config.json");
const config = { ...JSON.parse(readFileSync(configPath, "utf8")), path: configPath };

const { values } = parseArgs({ options: {
  pipeline: { type: "string" }, feature: { type: "string" }, intent: { type: "string" },
  resume: { type: "string" }, approve: { type: "string", multiple: true }, list: { type: "boolean" },
  rerun: { type: "string" }, host: { type: "string" }, publish: { type: "boolean" }, "publish-no-ship": { type: "boolean" },
  "approved-by": { type: "string" }, "approval-note": { type: "string" },
  "runs-dir": { type: "string" }
} });

if (values.list) {
  for (const [name, pipeline] of Object.entries(config.pipelines)) console.log(`${name}: ${pipeline.description}\n  ${pipeline.stages.join(" -> ")}`);
  process.exit(0);
}

const runsDir = values["runs-dir"] ?? join(repoRoot, ".pipeline-runs");
let runId = values.resume;
let args;
if (runId) {
  const saved = join(runsDir, runId, "args.json");
  if (!existsSync(saved)) { console.error(`No run ${runId} in ${runsDir}`); process.exit(1); }
  args = JSON.parse(readFileSync(saved, "utf8"));
} else {
  args = { pipeline: values.pipeline ?? "verify", feature: values.feature ?? (values.intent ? "" : "feature-2"), intent: values.intent ?? config.pipelines[values.pipeline ?? ""]?.defaultIntent ?? "",
    host: values.host ?? process.env.PIPELINE_HOST ?? "copilot",
    publish: Boolean(values.publish || values["publish-no-ship"]), publishNoShip: Boolean(values["publish-no-ship"]) };
  if (!["copilot", "claude"].includes(args.host)) { console.error(`Unknown host ${args.host}; use copilot or claude`); process.exit(1); }
  if (!config.pipelines[args.pipeline]) { console.error(`Unknown pipeline ${args.pipeline}; use --list`); process.exit(1); }
  if (args.pipeline === "new-feature" && !args.intent) { console.error("new-feature needs --intent \"<one line>\""); process.exit(1); }
  runId = `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-${args.pipeline}`;
}
const runDir = join(runsDir, runId);
const pipeline = { name: args.pipeline, ...config.pipelines[args.pipeline] };
config.runLimits = { ...config.runLimits, ...pipeline.runLimits };
if (!values.resume) {
  rmSync(runDir, { recursive: true, force: true });
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(runDir, "args.json"), JSON.stringify(args, null, 2));
}

const javaHome = process.env.JAVA_HOME || (() => {
  const base = join(homedir(), ".local/opt");
  const jdk = existsSync(base) && readdirSync(base).find(name => /^jdk-17/.test(name));
  return jdk ? join(base, jdk, "Contents/Home") : "";
})();
const previous = loadState(runDir);
const context = {
  repoRoot, runDir, runId, intent: args.intent, feature: args.feature, reRef: process.env.RE_REF ?? "legacy-frozen-v1",
  ...(config.features[args.feature] ?? {}),
  host: args.host ?? "copilot", agentHost: args.host ?? "copilot",
  agentBin: (args.host ?? "copilot") === "claude" ? (process.env.CLAUDE_BIN || "claude") : (process.env.COPILOT_BIN || "copilot"),
  copilotBin: process.env.COPILOT_BIN || "copilot",
  python: process.env.PYTHON || (existsSync(join(repoRoot, ".venv/bin/python")) ? join(repoRoot, ".venv/bin/python") : "python3"),
  javaHome, java: javaHome ? join(javaHome, "bin/java") : "java",
  approvals: [...(previous?.context?.approvals ?? []), ...(values.approve ?? [])],
  // Publishing is opt-in per invocation (a resume may add it); it never merges.
  publish: Boolean(args.publish || values.publish || values["publish-no-ship"]),
  publishNoShip: Boolean(args.publishNoShip || values["publish-no-ship"])
};
if (values.approve?.length && previous) {
  previous.context.approvals = context.approvals;
  // An approval is a human act: record who, when, and exactly what content was approved.
  const approver = values["approved-by"] || (() => { try { return execFileSync("git", ["config", "user.name"], { cwd: repoRoot, encoding: "utf8" }).trim(); } catch { return ""; } })();
  if (!approver) { console.error("Approvals need --approved-by \"<name>\" (no git user.name to default to)."); process.exit(1); }
  for (const stageId of values.approve) {
    const record = approvalRecord({ stageId, approver, note: values["approval-note"] ?? "", context: previous.context, repoRoot, stage: config.stages[stageId] });
    mkdirSync(join(runDir, stageId), { recursive: true });
    writeFileSync(join(runDir, stageId, "approval.json"), JSON.stringify(record, null, 2) + "\n");
    appendFileSync(join(runDir, "approvals.jsonl"), JSON.stringify(record) + "\n");
    console.log(`Approval recorded for ${stageId} by ${approver}${record.artifact ? ` (${record.artifact.path} sha256 ${record.artifact.sha256.slice(0, 12)})` : ""}`);
  }
}
if (values.rerun && previous) {
  // Human-requested re-execution: the named stage and every later stage run again.
  const from = pipeline.stages.indexOf(values.rerun);
  if (from < 0) { console.error(`Stage ${values.rerun} is not in pipeline ${pipeline.name}`); process.exit(1); }
  for (const id of pipeline.stages.slice(from)) if (previous.stages[id]) previous.stages[id].status = "pending";
}
if (previous) writeFileSync(join(runDir, "state.json"), JSON.stringify(previous, null, 2));

console.log(`Run ${runId} — ${pipeline.name}: ${pipeline.stages.join(" -> ")}`);
const { exitCode, state } = await runPipeline({
  runDir, runId, pipeline, stages: config.stages, implementations, config, context
});
state.context.approvals = context.approvals;
writeFileSync(join(runDir, "state.json"), JSON.stringify(state, null, 2));
const report = writeReport({ runDir, state, pipeline, stages: config.stages, config });
const latest = join(runsDir, "latest");
rmSync(latest, { force: true });
symlinkSync(runId, latest);

console.log(`\n${readFileSync(join(runDir, "report.md"), "utf8")}`);
console.log(`Report: ${join(runDir, "report.md")}`);
if (report.escalation) console.log(`Escalation: ${join(runDir, "escalation.md")}`);
process.exit(exitCode);
