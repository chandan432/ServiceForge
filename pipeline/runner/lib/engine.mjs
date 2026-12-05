// Pipeline engine: runs configured stages in order with three limits per stage
// (attempts, time, tokens/credits) and run-wide limits, checkpoints after every
// stage so a run can resume, retries with backoff or corrective feedback, and
// escalates to a human with a written record when it cannot safely continue.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const EXIT = { OK: 0, FAILED: 1, NEEDS_HUMAN: 3 };

// Failure classes decide the recovery strategy.
export class StageError extends Error {
  constructor(kind, message, details = {}) {
    super(message);
    this.kind = kind; // transient | invalid-output | limit | gate | fatal
    this.details = details;
  }
}

const zeroUsage = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0, aiCredits: 0, costUsd: 0, requests: 0 });
function addUsage(target, usage = {}) {
  for (const key of Object.keys(target)) target[key] = Number((target[key] + (usage[key] ?? 0)).toFixed(3));
}

export function loadState(runDir) {
  const file = join(runDir, "state.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

function saveState(runDir, state) {
  writeFileSync(join(runDir, "state.json"), JSON.stringify(state, null, 2) + "\n");
}

export async function runPipeline({ runDir, runId, pipeline, stages, implementations, config, context, sleep, now = () => Date.now(), log = console.log }) {
  mkdirSync(runDir, { recursive: true });
  const state = loadState(runDir) ?? {
    runId, pipeline: pipeline.name, host: context.host ?? "copilot", startedAt: new Date(now()).toISOString(), status: "running",
    stages: {}, usage: zeroUsage(), elapsedMs: 0, escalation: null, context: {}
  };
  state.status = "running";
  state.escalation = null;
  Object.assign(context, state.context);
  // Live resources (backend process) never survive a restart of the runner.
  context.resourcesLive = false;
  const limits = config.runLimits;
  const resumeOffset = state.elapsedMs;
  const runStart = now();
  const pause = sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));

  const checkRunLimits = stageId => {
    const elapsed = resumeOffset + (now() - runStart);
    if (limits.maxWallClockSec && elapsed > limits.maxWallClockSec * 1000) return `run time limit ${limits.maxWallClockSec}s reached before ${stageId}`;
    if (limits.maxTotalTokens && state.usage.total > limits.maxTotalTokens) return `run token limit ${limits.maxTotalTokens} exceeded (${state.usage.total})`;
    if (limits.maxAiCredits && state.usage.aiCredits > limits.maxAiCredits) return `run AI-credit limit ${limits.maxAiCredits} exceeded (${state.usage.aiCredits})`;
    if (limits.maxCostUsd && state.usage.costUsd > limits.maxCostUsd) return `run cost limit $${limits.maxCostUsd} exceeded ($${state.usage.costUsd})`;
    return "";
  };

  let exitCode = EXIT.OK;
  try {
    for (const stageId of pipeline.stages) {
      const stage = stages[stageId];
      const record = state.stages[stageId] ?? { status: "pending", attempts: [] };
      state.stages[stageId] = record;
      const done = record.status === "passed" || record.status === "skipped";
      // Stages that own a live resource (the disposable backend) must run again after a resume.
      if (done && !(stage.rerunOnResume && !context.resourcesLive)) { log(`= ${stageId}: ${record.status} (checkpoint)`); continue; }
      if (done) record.attempts = [];

      const runLimit = checkRunLimits(stageId);
      if (runLimit) throw Object.assign(new StageError("limit", runLimit), { stageId });

      const stageLimits = { maxAttempts: 1, ...config.stageDefaults, ...stage.limits };
      const stageDir = join(runDir, stageId);
      mkdirSync(stageDir, { recursive: true });
      let feedback = "";
      record.status = "running";
      saveState(runDir, state);

      // A resume follows human intervention, so the stage gets a fresh attempt budget;
      // attempt numbers keep counting so earlier transcripts are preserved.
      const firstAttempt = record.attempts.length + 1;
      for (let attempt = firstAttempt; ; attempt += 1) {
        const tries = attempt - firstAttempt + 1;
        const started = now();
        log(`> ${stageId}: attempt ${tries}/${stageLimits.maxAttempts}${firstAttempt > 1 ? ` (resumed, #${attempt} overall)` : ""}`);
        const entry = { attempt, startedAt: new Date(started).toISOString() };
        record.attempts.push(entry);
        try {
          const result = await implementations[stage.type]({ stage, stageId, stageDir, attempt, limits: stageLimits, context, feedback, runId });
          entry.durationMs = now() - started;
          entry.usage = result.usage ?? null;
          addUsage(state.usage, result.usage);
          if (stageLimits.maxTokens && (result.usage?.total ?? 0) > stageLimits.maxTokens) {
            throw new StageError("limit", `stage token limit ${stageLimits.maxTokens} exceeded (${result.usage.total})`);
          }
          if (stageLimits.maxCostUsd && (result.usage?.costUsd ?? 0) > stageLimits.maxCostUsd) {
            throw new StageError("limit", `stage cost limit $${stageLimits.maxCostUsd} exceeded ($${result.usage.costUsd})`);
          }
          entry.outcome = result.status ?? "passed";
          record.status = result.status ?? "passed";
          record.summary = result.summary ?? "";
          record.outputs = result.outputs ?? {};
          Object.assign(context, result.context ?? {});
          Object.assign(state.context, result.context ?? {});
          log(`  ${stageId}: ${record.status} — ${record.summary}`);
          break;
        } catch (error) {
          entry.durationMs = entry.durationMs ?? now() - started;
          const failure = error instanceof StageError ? error : new StageError("fatal", error.message);
          if (failure.details?.usage && !entry.usage) { entry.usage = failure.details.usage; addUsage(state.usage, failure.details.usage); }
          entry.outcome = `${failure.kind}: ${failure.message}`;
          log(`  ${stageId}: ${failure.kind} — ${failure.message}`);
          const retryable = failure.kind === "transient" || failure.kind === "invalid-output";
          if (!retryable || tries >= stageLimits.maxAttempts) {
            record.status = { gate: "stopped", approval: "awaiting-approval" }[failure.kind] ?? "failed";
            record.summary = failure.message;
            throw Object.assign(failure, { stageId, attempts: tries });
          }
          if (failure.kind === "invalid-output") feedback = failure.message;
          else await pause(Math.min(30000, 1000 * 2 ** (tries - 1)));
        } finally {
          saveState(runDir, state);
        }
      }
    }
    state.status = "completed";
  } catch (error) {
    const needsHuman = ["gate", "limit", "approval"].includes(error.kind) || error.kind === "invalid-output";
    exitCode = needsHuman ? EXIT.NEEDS_HUMAN : EXIT.FAILED;
    state.status = error.kind === "approval" ? "awaiting-approval" : needsHuman ? "escalated" : "failed";
    state.escalation = {
      stage: error.stageId ?? "", kind: error.kind ?? "fatal", reason: error.message,
      attempts: error.attempts ?? 0, nextStep: nextStep(error, runId, config)
    };
    writeFileSync(join(runDir, "escalation.md"), renderEscalation(state));
  } finally {
    state.elapsedMs = resumeOffset + (now() - runStart);
    state.finishedAt = new Date(now()).toISOString();
    saveState(runDir, state);
    for (const cleanup of context.cleanups ?? []) await cleanup();
    context.cleanups = [];
  }
  return { exitCode, state };
}

function nextStep(error, runId, config) {
  const resume = `node pipeline/runner/run.mjs --resume ${runId}`;
  switch (error.kind) {
    case "approval": return `Review the artifact, then approve: ${resume} --approve ${error.stageId}`;
    case "gate": return `A human decides: fix the findings and rerun, or record an explicit risk acceptance. Rerun the gate with ${resume} after changes.`;
    case "limit":
      if (/quota|billing/i.test(error.message)) return `The agent host account has no quota left. A human restores quota or signs in to another host (--host copilot|claude is fixed per run, so start a new run, or resume this one after quota returns): ${resume}.`;
      return `Inspect usage in this run's report; raise the limit in ${config.path} only with a reason, then ${resume}.`;
    case "invalid-output": return `The agent could not meet the output contract after its retries; inspect the attempt transcripts, then ${resume}.`;
    default: return `Fix the cause shown in the stage log, then ${resume} (completed stages are skipped).`;
  }
}

function renderEscalation(state) {
  const e = state.escalation;
  return [`# Escalation — run ${state.runId}`, "",
    `- **Stage:** ${e.stage}`, `- **Kind:** ${e.kind}`, `- **Reason:** ${e.reason}`,
    `- **Attempts used:** ${e.attempts}`, `- **Next step:** ${e.nextStep}`, ""].join("\n");
}
