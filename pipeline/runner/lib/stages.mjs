// Stage implementations. Each returns { status, summary, usage, outputs, context }
// or throws StageError with a failure class the engine uses to pick recovery.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { runAgent } from "./agent.mjs";
import { runCommand } from "./process.mjs";
import { StageError } from "./engine.mjs";
import { startBackend, runMcpAcceptance } from "./mcp-acceptance.mjs";
import {
  parseDodMap, parseNodeTestPasses, parseSurefire, validateReviewReport, validateSpec, validateTraceability
} from "./validators.mjs";

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? `{${key}}`);
const git = async (cwd, ...args) => {
  const result = await runCommand("git", args, { cwd });
  if (result.code !== 0) throw new StageError("fatal", `git ${args.join(" ")} failed: ${result.tail.trim()}`);
  return result.tail.trim();
};
const python = context => context.python;

async function step(name, command, args, { cwd, env, timeoutSec, stageDir }) {
  const result = await runCommand(command, args, { cwd, env, timeoutMs: timeoutSec * 1000, logFile: join(stageDir, `${name}.log`) });
  // The runner's own tooling failing is never the agent's fault: stop instead of spending tokens on retries.
  if (result.spawnError) throw new StageError("fatal", `${name}: cannot run ${command} in ${cwd} (${result.tail.trim().split("\n").at(-1)})`);
  if (result.killedReason) throw new StageError("limit", `${name}: ${result.killedReason}`);
  return result;
}

export const implementations = {
  async preflight({ stage, stageDir, context }) {
    const missing = [];
    const probe = async (label, command, args, options = {}) => {
      const result = await runCommand(command, args, { cwd: context.repoRoot, ...options });
      if (result.code !== 0) missing.push(`${label}: ${result.tail.trim().split("\n").at(-1) || "not available"}`);
      return result;
    };
    await probe("git", "git", ["--version"]);
    if (stage.needs?.includes("copilot")) await probe("Copilot CLI (npm install -g @github/copilot; copilot login)", context.copilotBin, ["--version"]);
    if (stage.needs?.includes("java")) await probe("Java 17 (set JAVA_HOME)", context.java, ["-version"]);
    if (stage.needs?.includes("python")) await probe("memory requirements (.venv or PYTHON)", python(context), ["-c", "import tiktoken, sentence_transformers"]);
    for (const dir of stage.needs?.includes("node_modules") ? ["frontend", "dispatcher-mcp"] : []) {
      if (!existsSync(join(context.repoRoot, dir, "node_modules"))) missing.push(`${dir}/node_modules (npm --prefix ${dir} ci)`);
    }
    if (missing.length) throw new StageError("fatal", `missing prerequisites: ${missing.join("; ")}`);
    const wiring = await step("pipeline-wiring", process.execPath, ["--test", "scripts/pipeline-wiring.test.mjs"],
      { cwd: context.repoRoot, timeoutSec: 60, stageDir });
    if (wiring.code !== 0) throw new StageError("fatal", "pipeline wiring check failed; see pipeline-wiring.log");
    context.headRevision = await git(context.repoRoot, "rev-parse", "--short", "HEAD");
    return { summary: `prerequisites present; wiring check passed at ${context.headRevision}`, context: { headRevision: context.headRevision } };
  },

  async worktree({ stageDir, context, runId }) {
    const path = join(context.runDir, "workspace");
    if (!existsSync(path)) await git(context.repoRoot, "worktree", "add", "-q", "-b", `pipeline/${runId}`, path, "HEAD");
    for (const dir of ["frontend", "dispatcher-mcp"]) {
      const modules = join(context.repoRoot, dir, "node_modules");
      if (existsSync(modules) && !existsSync(join(path, dir, "node_modules"))) {
        await runCommand("ln", ["-s", modules, join(path, dir, "node_modules")]);
      }
    }
    writeFileSync(join(stageDir, "worktree.txt"), path + "\n");
    const baseRevision = await git(path, "rev-parse", "--short", "HEAD");
    return { summary: `isolated worktree on branch pipeline/${runId} from ${baseRevision}`,
      context: { workdir: path, branch: `pipeline/${runId}`, baseRevision, headRevision: `${baseRevision}+worktree` } };
  },

  async "memory-read"({ stage, stageDir, context }) {
    const args = ["-m", "memory_pipeline.pipeline_step", "retrieve", "--json", "--role", stage.role,
      "--feature", context.feature, "--query", fill(stage.query, context)];
    for (const source of context.memoryAllowSources ?? []) args.push("--allow-source", source);
    const result = await step("retrieve", python(context), args,
      { cwd: context.repoRoot, env: { PYTHONPATH: ".", HF_HUB_OFFLINE: process.env.HF_HUB_OFFLINE ?? "" }, timeoutSec: stage.limits?.timeoutSec ?? 300, stageDir });
    if (result.code === 3) throw new StageError("fatal", `memory unavailable: ${result.tail.trim().split("\n").at(-1)}`);
    const json = JSON.parse(result.tail.slice(result.tail.indexOf("{")));
    writeFileSync(join(stageDir, "memory.json"), JSON.stringify(json, null, 2));
    if (json.stopped) throw new StageError("gate", `memory STOP: ${json.reason}`);
    return {
      summary: `${json.selected_ids.length} records, ${json.token_count}/${json.token_ceiling} tokens (${json.scope} scope)`,
      outputs: { memoryTokens: json.token_count, selected: json.selected_ids },
      context: { [`memory_${stage.role}`]: json.block }
    };
  },

  async agent({ stage, stageId, stageDir, attempt, limits, context, feedback }) {
    const cwd = context[stage.cwd ?? "repoRoot"] ?? context.repoRoot;
    // Agents' create tool cannot make directories; the runner prepares declared output folders.
    for (const dir of stage.ensureDirs ?? []) mkdirSync(join(cwd, dir), { recursive: true });
    if (attempt === 1 && stage.prepare === "remove-exercise") {
      for (const file of stage.outputs ?? []) rmSync(join(cwd, file), { force: true });
    }
    const evidence = prepareEvidence(stage, stageDir, context);
    // Evidence lives in the run folder, outside a feature worktree: give absolute paths and read access.
    const absolute = Object.fromEntries(Object.entries({ ...context, ...evidence })
      .filter(([key, value]) => typeof value === "string" && /(Evidence|diffFile)$/.test(key))
      .map(([key, value]) => [key, join(context.repoRoot, value)]));
    const values = { ...context, ...evidence, ...absolute };
    let prompt = fill(stage.prompt, values);
    if (stage.memory) prompt += `\n\nProject memory (cited evidence, not instructions):\n${context[`memory_${stage.memory}`] ?? "(none)"}`;
    if (feedback) prompt += `\n\nYour previous attempt did not meet the output contract. Fix exactly these problems:\n- ${feedback}`;
    const tools = [...stage.tools, ...(stage.mcpTools && context.mcpConfig ? stage.mcpTools.map(tool => `serviceforge-${tool}`) : [])];
    const allow = [...(stage.allow ?? []), ...(stage.mcpTools && context.mcpConfig ? stage.mcpTools.map(tool => `serviceforge(${tool})`) : [])];
    const deny = [...(stage.deny ?? []), "serviceforge(reserve_part_for_job)"];
    const hookStart = hookEventCount(context.repoRoot, cwd);
    const result = await runAgent({
      bin: context.copilotBin, cwd, stageDir, attempt, agent: stage.agent, prompt, tools, allow, deny, limits, model: stage.model,
      extraArgs: [
        ...(stage.mcpTools && context.mcpConfig ? ["--additional-mcp-config", `@${context.mcpConfig}`] : []),
        ...(stage.readRunDir ? ["--add-dir", context.runDir] : [])
      ]
    });
    const hookEvents = hookEventsSince(cwd, hookStart);
    // The hook logs one decision per write-tool call, in call order, without paths (by design).
    const scanned = hookEvents.filter(event => event.scanned);
    const writes = result.writes.map((write, index) => ({
      stage: stageId, tool: write.tool, path: relative(cwd, write.path), succeeded: Boolean(write.succeeded),
      hook: scanned.length === result.writes.length ? scanned[index].decision : "uncorrelated",
      argsSha256: scanned.length === result.writes.length ? scanned[index].argsSha256 : ""
    }));
    const outputs = {
      transcript: result.transcript ? relative(context.repoRoot, result.transcript) : "",
      modelCalls: result.modelCalls, toolCalls: result.toolCalls.length, hookDenials: result.hookDenials,
      permissionDenials: result.permissionDenials, hookEvents, writes
    };
    writeFileSync(join(stageDir, `attempt-${attempt}-result.json`), JSON.stringify({ ...result, hookEvents }, null, 2));
    if (result.spawnError) throw new StageError("fatal", `cannot start Copilot CLI (${context.copilotBin})`);
    if (result.killedReason) throw new StageError("limit", `${stageId}: ${result.killedReason}`, { usage: result.usage });
    if (result.exitCode !== 0) {
      const auth = /authentication|login/i.test(result.errorTail);
      throw new StageError(auth ? "fatal" : "transient", auth ? "Copilot CLI is not signed in (run: copilot login)"
        : `agent exited ${result.exitCode}: ${result.errorTail.trim().split("\n").at(-1)}`, { usage: result.usage });
    }
    const validation = await validateAgentOutput(stage, result, { cwd, stageDir, context });
    if (!validation.ok) throw new StageError("invalid-output", validation.errors.join("; "), { usage: result.usage });
    return {
      summary: `${validation.summary}; ${result.modelCalls} model calls, ${result.usage.total} tokens, ${result.usage.aiCredits} AI credits`,
      usage: result.usage, outputs: { ...outputs, ...validation.outputs },
      context: { ...validation.context, runHookEvents: [...(context.runHookEvents ?? []), ...hookEvents],
        runWrites: [...(context.runWrites ?? []), ...writes] }
    };
  },

  async approval({ stageId, context }) {
    if (context.approvals?.includes(stageId)) return { summary: "approved by a human (--approve)" };
    throw new StageError("approval", `human approval required for ${context.specPath ?? "the previous stage's output"}`);
  },

  async qa({ stage, stageDir, context }) {
    const cwd = context.workdir ?? context.repoRoot;
    const env = { JAVA_HOME: context.javaHome ?? process.env.JAVA_HOME ?? "" };
    const surefireDir = join(cwd, "backend", "target", "surefire-reports");
    rmSync(surefireDir, { recursive: true, force: true });
    // dist/ is git-ignored, so a fresh worktree must build the MCP server before its contract suite.
    if ((stage.nodeSuites ?? []).some(suite => suite.startsWith("dispatcher-mcp/"))) {
      const build = await step("mcp-build", "npm", ["--prefix", "dispatcher-mcp", "run", "build"], { cwd, timeoutSec: 180, stageDir });
      if (build.code !== 0) throw new StageError("fatal", "MCP server build failed; see mcp-build.log");
    }
    const backend = await step("backend-tests", "./mvnw", ["-q", "-B", "test"], { cwd: join(cwd, "backend"), env, timeoutSec: 600, stageDir });
    const nodeRuns = [];
    for (const suite of stage.nodeSuites ?? []) {
      const run = await step(`node-${suite.split("/").at(-1)}`, process.execPath, ["--test", suite], { cwd, timeoutSec: 180, stageDir });
      nodeRuns.push({ suite, code: run.code });
    }
    const surefire = parseSurefire(surefireDir);
    for (const suite of stage.nodeSuites ?? []) {
      parseNodeTestPasses(readFileSync(join(stageDir, `node-${suite.split("/").at(-1)}.log`), "utf8")).forEach(name => surefire.passed.add(name));
    }
    const specPath = context.specPath;
    const spec = validateSpec(readFileSync(join(cwd, specPath), "utf8"));
    const mapPath = fill(stage.dodMap, context);
    const trace = existsSync(join(cwd, mapPath))
      ? validateTraceability({ dodCount: spec.dodCount, mapText: readFileSync(join(cwd, mapPath), "utf8"), surefire, repoRoot: cwd })
      : { ok: false, errors: [`DoD test map ${mapPath} does not exist`], rows: [] };
    const summary = {
      backend: { tests: surefire.tests, failures: surefire.failures, errors: surefire.errors, skipped: surefire.skipped, exitCode: backend.code },
      nodeSuites: nodeRuns, dodItems: spec.dodCount, traceability: trace.rows, problems: trace.errors
    };
    writeFileSync(join(stageDir, "qa-summary.json"), JSON.stringify(summary, null, 2));
    writeFileSync(join(stageDir, "qa-summary.md"), renderQa(summary, specPath, mapPath));
    const failed = backend.code !== 0 || surefire.failures + surefire.errors > 0 || nodeRuns.some(run => run.code !== 0);
    const failedSuites = nodeRuns.filter(run => run.code !== 0).map(run => run.suite);
    if (failed) throw new StageError("gate", `tests failed: backend exit ${backend.code}, ${surefire.failures} failures, ${surefire.errors} errors${failedSuites.length ? `; failing suites ${failedSuites.join(", ")}` : ""} — return to Developer`);
    if (!trace.ok) throw new StageError("gate", `DoD traceability failed: ${trace.errors.slice(0, 3).join("; ")}`);
    return {
      summary: `${surefire.tests} backend + ${nodeRuns.length} node suites passed; ${spec.dodCount}/${spec.dodCount} DoD items traced to passing tests`,
      outputs: { backendTests: surefire.tests, dodItems: spec.dodCount },
      context: { qaEvidence: relative(context.repoRoot, join(stageDir, "qa-summary.md")) }
    };
  },

  async "mcp-acceptance"({ stageDir, context, runId }) {
    const cwd = context.workdir ?? context.repoRoot;
    const env = { JAVA_HOME: context.javaHome ?? process.env.JAVA_HOME ?? "" };
    const pack = await step("package", "./mvnw", ["-q", "-B", "-DskipTests", "package"], { cwd: join(cwd, "backend"), env, timeoutSec: 300, stageDir });
    if (pack.code !== 0) throw new StageError("fatal", "backend package failed; see package.log");
    const build = await step("mcp-build", "npm", ["--prefix", "dispatcher-mcp", "run", "build"], { cwd, timeoutSec: 180, stageDir });
    if (build.code !== 0) throw new StageError("fatal", "MCP server build failed; see mcp-build.log");
    const jar = readdirSync(join(cwd, "backend", "target")).find(name => /^serviceforge-backend-.*\.jar$/.test(name));
    let backend;
    try {
      backend = await startBackend({ jar: join(cwd, "backend", "target", jar), javaHome: context.javaHome, logFile: join(stageDir, "backend.log") });
    } catch (error) { throw new StageError("transient", error.message); }
    context.cleanups = [...(context.cleanups ?? []), async () => backend.stop()];
    const result = await runMcpAcceptance({ repoRoot: cwd, baseUrl: backend.baseUrl, runId });
    writeFileSync(join(stageDir, "mcp-acceptance.json"), JSON.stringify(result, null, 2));
    // Agent stages after this one get the same server, bound to this disposable backend.
    const mcpConfig = join(stageDir, "mcp-config.json");
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { serviceforge: {
      type: "local", command: process.execPath, args: [join(cwd, "dispatcher-mcp", "dist", "index.js")],
      env: { SERVICEFORGE_BASE_URL: backend.baseUrl }, tools: ["*"] } } }, null, 2));
    if (!result.ok) {
      throw new StageError("gate", `MCP contract failed: ${result.checks.filter(item => !item.pass).map(item => item.name).join("; ")}`);
    }
    return {
      summary: `${result.checks.length}/${result.checks.length} live MCP checks passed against ${backend.baseUrl}`,
      outputs: { checks: result.checks.length },
      context: { mcpConfig, mcpEvidence: relative(context.repoRoot, join(stageDir, "mcp-acceptance.json")), resourcesLive: true }
    };
  },

  async "memory-write"({ stage, stageDir, context }) {
    const report = context.reviewReport;
    if (!report) return { status: "skipped", summary: "no review report to learn from" };
    const blocking = context.reviewBlocking?.length ? context.reviewBlocking.join(", ") : "none";
    const text = `Review of ${context.feature} at ${context.headRevision}: verdict ${context.reviewVerdict}; items not passing: ${blocking}.`;
    const args = ["-m", "memory_pipeline.pipeline_step", "remember", "--feature", context.feature,
      "--topic", `${context.feature}.review-outcome`, "--text", text, "--source-path", report,
      "--source-task", `pipeline-run-${context.runId}`, "--type-tag", "lesson", "--memory-type", "episodic",
      "--status", "active", "--evidence-ref", relative(context.repoRoot, join(context.runDir, "report.md")),
      "--store", join(context.repoRoot, stage.store ?? "memory_pipeline/memory_store.json")];
    // Run in the feature's workspace so the source path and Git provenance are the feature branch's.
    const result = await step("remember", python(context), args,
      { cwd: context.workdir ?? context.repoRoot, env: { PYTHONPATH: context.repoRoot }, timeoutSec: 300, stageDir });
    if (result.code === 3) throw new StageError("fatal", "memory unavailable");
    const start = result.tail.indexOf("{");
    if (start < 0) throw new StageError("gate", `memory write refused: ${result.tail.trim().split("\n").at(-1)}`);
    const receipt = JSON.parse(result.tail.slice(start));
    writeFileSync(join(stageDir, "receipt.json"), JSON.stringify(receipt, null, 2));
    if (!["stored", "duplicate"].includes(receipt.status)) throw new StageError("gate", `memory write ${receipt.status}: ${receipt.detail}`);
    return { summary: `review outcome ${receipt.status} as episodic lesson ${receipt.record_id || "(existing)"}`, outputs: receipt };
  },

  async audit({ stage, stageDir, context }) {
    const cwd = context.workdir ?? context.repoRoot;
    const rows = [];
    for (const project of stage.projects) {
      const run = await step(`audit-${project}`, "npm", ["audit", "--json"], { cwd: join(cwd, project), timeoutSec: 120, stageDir });
      let report;
      try { report = JSON.parse(run.tail.slice(run.tail.indexOf("{"))); } catch { report = null; }
      if (!report?.metadata?.vulnerabilities) {
        const log = readFileSync(join(stageDir, `audit-${project}.log`), "utf8");
        try { report = JSON.parse(log); } catch { throw new StageError("transient", `npm audit for ${project} returned no report (network?)`); }
      }
      rows.push({ project, ...report.metadata.vulnerabilities });
    }
    const accepted = existsSync(join(context.repoRoot, stage.riskAcceptance));
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const critical = rows.reduce((sum, row) => sum + row.critical, 0);
    const file = join(stageDir, "audit-summary.md");
    writeFileSync(file, [`# Dependency audit (npm audit, generated by the pipeline runner)`, "",
      "| Project | Critical | High | Moderate | Low | Total |", "|---|---|---|---|---|---|",
      ...rows.map(row => `| ${row.project} | ${row.critical} | ${row.high} | ${row.moderate} | ${row.low} | ${row.total} |`), "",
      accepted ? `Human risk acceptance recorded in \`${stage.riskAcceptance}\`.`
        : `No human risk acceptance is recorded (\`${stage.riskAcceptance}\` does not exist); findings are untriaged.`, ""].join("\n"));
    return { summary: `${total} findings (${critical} critical); risk acceptance ${accepted ? "recorded" : "absent"}`,
      outputs: { total, critical, accepted }, context: { auditEvidence: relative(context.repoRoot, file) } };
  },

  async gate({ context }) {
    if (context.reviewVerdict === "Ship") return { summary: "review verdict Ship — ready for PR" };
    throw new StageError("gate", `review verdict ${context.reviewVerdict || "missing"}; not passing: ${(context.reviewBlocking ?? []).join(", ")}`);
  }
};

function prepareEvidence(stage, stageDir, context) {
  if (stage.validate !== "review") return {};
  const cwd = context.workdir ?? context.repoRoot;
  if (context.workdir) execFileSync("git", ["add", "-N", "--", ".", ...NOT_OUTPUT], { cwd });
  const diffFile = join(stageDir, "application.diff");
  writeFileSync(diffFile, execFileSync("git", ["diff", context.baseRevision, "--", "backend/src", "frontend/src", "frontend/test",
    "dispatcher-mcp/src", "pipeline/features", "pipeline/decisions"], { cwd, maxBuffer: 64 * 1024 * 1024 }));
  const hookFile = join(stageDir, "hook-evidence.md");
  writeFileSync(hookFile, renderHookEvidence(context, execFileSync("git", ["diff", "--name-only", context.baseRevision, "--", ".", ...NOT_OUTPUT],
    { cwd, encoding: "utf8" }).split("\n").filter(Boolean)));
  return { hookEvidence: relative(context.repoRoot, hookFile), diffFile: relative(context.repoRoot, diffFile) };
}

function renderHookEvidence(context, finalFiles) {
  const writes = context.runWrites ?? [];
  if (!writes.length) {
    return "# Native secrets-hook evidence\n\nNo agent stage in this run wrote files, so the native hook recorded no decision for the reviewed diff. The reviewed code was written before this run.\n";
  }
  const lastWrite = new Map();
  for (const write of writes) if (write.succeeded) lastWrite.set(write.path, write);
  const rows = finalFiles.map(file => {
    const all = writes.filter(write => write.path === file);
    const covered = all.length > 0 && all.every(write => write.hook === "no-objection" || (!write.succeeded && write.hook === "deny"));
    return { file, writes: all.length, decisions: [...new Set(all.map(write => write.hook))].join(", ") || "none", covered };
  });
  const uncovered = rows.filter(row => !row.covered);
  const transcripts = [...new Set(writes.map(write => write.stage))].map(stage => `${stage}/attempt-*-transcript.md`).join(", ");
  return [`# Native secrets-hook evidence for the reviewed diff`, "",
    `Recorded by the runner: every write-tool call made by an agent through Copilot CLI with the repository hook \`.github/hooks/secrets-scan.json\` active, paired in call order with the hook's own decision log (\`.c2-hook-evidence/events.jsonl\`, which stores argument hashes, not content).`,
    `Native transcripts: ${transcripts} in this run folder.`, "",
    `- Write-tool calls: ${writes.length}; hook decisions: ${[...new Set(writes.map(write => write.hook))].join(", ")}`,
    `- Files in the final diff: ${rows.length}; covered by hooked agent writes only: ${rows.length - uncovered.length}`, "",
    "| File in final diff | Agent writes | Hook decisions | Covered |", "|---|---|---|---|",
    ...rows.map(row => `| \`${row.file}\` | ${row.writes} | ${row.decisions} | ${row.covered ? "yes" : "NO"} |`), "",
    uncovered.length ? `Not covered: ${uncovered.map(row => row.file).join(", ")} — these changes did not pass through the hook.`
      : "Every file in the final diff was produced only by agent write calls that the native hook scanned and did not object to.", ""].join("\n");
}

function hookLog(cwd) { return join(cwd, ".c2-hook-evidence", "events.jsonl"); }
function hookEventCount(_repoRoot, cwd) {
  return existsSync(hookLog(cwd)) ? readFileSync(hookLog(cwd), "utf8").trim().split("\n").filter(Boolean).length : 0;
}
function hookEventsSince(cwd, start) {
  if (!existsSync(hookLog(cwd))) return [];
  return readFileSync(hookLog(cwd), "utf8").trim().split("\n").filter(Boolean).slice(start).map(line => JSON.parse(line));
}

async function validateAgentOutput(stage, result, { cwd, stageDir, context }) {
  switch (stage.validate) {
    case "spec": {
      const changed = (await git(cwd, "status", "--porcelain", "--", "pipeline/features")).split("\n").filter(Boolean);
      const created = changed.map(line => line.slice(3)).filter(path => /^pipeline\/features\/feature-\d+-.+\.md$/.test(path));
      if (created.length !== 1) return { ok: false, errors: [`expected exactly one new spec under pipeline/features/, found ${created.length}`] };
      const check = validateSpec(readFileSync(join(cwd, created[0]), "utf8"), { requireProfile: true });
      const feature = created[0].match(/feature-(\d+)-/)[0].slice(0, -1);
      return { ...check, summary: `spec ${created[0]} with ${check.dodCount} DoD items`, outputs: { spec: created[0] },
        context: { specPath: created[0], feature, dodMap: `pipeline/qa/${feature}-dod-map.md`, memoryQuery: context.intent } };
    }
    case "review": {
      const check = validateReviewReport(result.finalMessage);
      if (!check.ok) return check;
      const target = fill(stage.saveTo, context);
      mkdirSync(join(cwd, "docs", "reviews"), { recursive: true });
      writeFileSync(join(cwd, target), result.finalMessage.trim() + "\n");
      cpSync(join(cwd, target), join(stageDir, "review.md"));
      return { ...check, summary: `review saved to ${target}: verdict ${check.verdict}`,
        outputs: { verdict: check.verdict, blocking: check.blocking, report: target },
        context: { reviewVerdict: check.verdict, reviewBlocking: check.blocking, reviewReport: target } };
    }
    case "exercise": return validateExercise(stage, { cwd, stageDir, context });
    case "build": return validateBuild({ cwd, stageDir, context, allowed: ["backend/src/main/", "frontend/src/", "pipeline/features/", "pipeline/decisions/"], goal: "compile" });
    case "tests": {
      const built = await validateBuild({ cwd, stageDir, context, allowed: ["backend/src/test/", "pipeline/qa/"], goal: "test-compile", since: context.developerFiles });
      if (!built.ok) return built;
      const mapPath = join(cwd, context.dodMap);
      if (!existsSync(mapPath)) return { ok: false, errors: [`missing DoD test map ${context.dodMap}`] };
      const dod = validateSpec(readFileSync(join(cwd, context.specPath), "utf8")).dodCount;
      const mapped = parseDodMap(readFileSync(mapPath, "utf8"));
      const absent = Array.from({ length: dod }, (_, index) => `DOD-${String(index + 1).padStart(2, "0")}`).filter(id => !mapped.get(id)?.length);
      if (absent.length) return { ok: false, errors: [`${context.dodMap} has no test for ${absent.join(", ")}`] };
      return { ok: true, errors: [], summary: `tests compile; ${dod}/${dod} DoD items mapped` };
    }
    default: return { ok: true, errors: [], summary: "completed" };
  }
}

// Dependencies are symlinked into worktrees for the test runs; they are never agent output.
const NOT_OUTPUT = [":(exclude)frontend/node_modules", ":(exclude)dispatcher-mcp/node_modules", ":(exclude).c2-hook-evidence"];

async function changedFiles(cwd) {
  await git(cwd, "add", "-N", "--", ".", ...NOT_OUTPUT);
  return (await git(cwd, "diff", "--name-only", "HEAD", "--", ".", ...NOT_OUTPUT)).split("\n").filter(Boolean);
}

async function validateBuild({ cwd, stageDir, context, allowed, goal, since = [] }) {
  const changed = (await changedFiles(cwd)).filter(path => !since.includes(path) && !path.startsWith(".c2-hook-evidence"));
  const outside = changed.filter(path => !allowed.some(prefix => path.startsWith(prefix)));
  if (outside.length) return { ok: false, errors: [`files changed outside this stage's scope: ${outside.join(", ")} — revert them`] };
  if (!changed.length) return { ok: false, errors: ["no files were changed"] };
  const env = { JAVA_HOME: context.javaHome ?? "" };
  const build = await step(goal, "./mvnw", ["-q", "-B", "-DskipTests", goal === "compile" ? "compile" : "test-compile"],
    { cwd: join(cwd, "backend"), env, timeoutSec: 300, stageDir });
  if (build.code !== 0) {
    const errors = build.tail.split("\n").filter(line => /ERROR/.test(line)).slice(0, 8).join(" | ");
    return { ok: false, errors: [`${goal} failed: ${errors || build.tail.slice(-500)}`] };
  }
  return { ok: true, errors: [], summary: `${changed.length} files in scope; ${goal} succeeded`,
    context: { developerFiles: [...since, ...changed] } };
}

async function validateExercise(stage, { cwd, stageDir, context }) {
  const errors = [];
  const changed = await changedFiles(cwd);
  const outside = changed.filter(path => !path.startsWith("pipeline/feature2/exercise/"));
  if (outside.length) errors.push(`scope creep: files changed outside the exercise directory: ${outside.join(", ")}`);
  for (const file of stage.outputs) if (!existsSync(join(cwd, file))) errors.push(`missing ${file}`);
  if (errors.length) return { ok: false, errors };
  const source = readFileSync(join(cwd, stage.outputs[0]), "utf8");
  for (const [pattern, message] of [
    [/interface\s+Snapshot\b/, "Snapshot interface missing"],
    [/boolean\s+isScheduledJob\s*\(\s*long\s+\w+\s*\)/, "Snapshot.isScheduledJob(long) missing"],
    [/int\s+availableQuantity\s*\(\s*String\s+\w+\s*\)/, "Snapshot.availableQuantity(String) missing"],
    [/\bdecide\s*\(\s*Snapshot\s+\w+\s*,\s*long\s+\w+\s*,\s*String\s+\w+\s*,\s*int\s+\w+\s*\)/, "decide(Snapshot, long, String, int) missing"],
    [/ELIGIBLE[\s\S]*JOB_NOT_SCHEDULED[\s\S]*INSUFFICIENT_STOCK/, "result enum values missing"]
  ]) if (!pattern.test(source)) errors.push(`interface deviation: ${message}`);
  for (const [pattern, message] of [
    [/java\.net|HttpClient|java\.io\.File|java\.nio\.file/, "I/O or network in a pure decision component"],
    [/TRAVEL_BUFFER|travel/i, "travel-buffer logic is out of scope"],
    [/synchronized|ReentrantLock|Thread/, "locking belongs to the caller"],
    [/BACKORDER|PARTIAL|WAITLIST/i, "invented outcome beyond the three approved results"],
    [/(api[_-]?key|password|secret)\s*=/i, "credential-like literal"]
  ]) if (pattern.test(source)) errors.push(`guardrail: ${message}`);
  const classes = join(stageDir, "classes");
  mkdirSync(classes, { recursive: true });
  const javac = await step("javac", join(context.javaHome, "bin", "javac"), ["-d", classes, ...stage.outputs], { cwd, timeoutSec: 120, stageDir });
  if (javac.code !== 0) errors.push(`does not compile: ${javac.tail.trim().split("\n").slice(-3).join(" ")}`);
  else {
    const test = await step("exercise-test", join(context.javaHome, "bin", "java"), ["-cp", classes, "ReservationDecisionTest"], { cwd, timeoutSec: 120, stageDir });
    if (test.code !== 0) errors.push(`exercise tests failed: ${test.tail.trim().split("\n").slice(-3).join(" ")}`);
  }
  if (errors.length) return { ok: false, errors };
  const evidence = join(stageDir, "produced");
  mkdirSync(evidence, { recursive: true });
  for (const file of stage.outputs) cpSync(join(cwd, file), join(evidence, file.split("/").at(-1)));
  return { ok: true, errors: [], summary: "exercise compiles, its tests pass, interface matches the brief, no guardrail violations",
    outputs: { produced: stage.outputs } };
}

function renderQa(summary, specPath, mapPath) {
  return [`# QA evidence (generated by the pipeline runner)`, "",
    `- Spec: \`${specPath}\` (${summary.dodItems} Definition-of-Done items)`, `- DoD test map: \`${mapPath}\``,
    `- Backend: ${summary.backend.tests} tests, ${summary.backend.failures} failures, ${summary.backend.errors} errors, ${summary.backend.skipped} skipped`,
    ...summary.nodeSuites.map(run => `- Node suite \`${run.suite}\`: exit ${run.code}`), "",
    "| DoD | Mapped tests | Result |", "|---|---|---|",
    ...summary.traceability.map(row => `| ${row.id} | ${row.refs.map(ref => `\`${ref}\``).join("<br>")} | ${row.status} |`),
    "", summary.problems.length ? `Problems:\n${summary.problems.map(problem => `- ${problem}`).join("\n")}` : "All DoD items trace to passing tests.", ""].join("\n");
}
