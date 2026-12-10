// Stage types for the reverse-engineering and target-design pipelines (Modules E1 and E2).
//   tools        run deterministic commands (no LLM) in the worktree
//   scored-loop  producer agent -> mechanical checks -> read-only validator -> a gate the RUNNER recomputes -> revise or escalate
//   lock         record or verify SHA-256 hashes of artifacts that must never weaken
//   gate-record  write a human gate record from the runner's approval file (an agent can never write APPROVED)
// Plus helpers the single-pass agent stages share: artifact checks (headings read from the skills, citations, scope) and status.md.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StageError } from "./engine.mjs";
import * as core from "../../../scripts/re/lib/core.mjs";
import { AUTO_REJECT, RUBRICS, appendStatus, expand, fill, gateDecision, isStagnant, parseVerdict, requiredFixes, requiredHeadings } from "../../../scripts/re/lib/core.mjs";

// The gate logic lives once in scripts/re/lib/core.mjs and is shared with the interactive command-line tools.
export { AUTO_REJECT, RUBRICS, appendStatus, expand, gateDecision, isStagnant, parseVerdict, requiredFixes, requiredHeadings };
export const checkArtifacts = async args => core.checkArtifacts(args);

const ZERO = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0, aiCredits: 0, costUsd: 0, requests: 0 });
const add = (target, usage = {}) => { for (const key of Object.keys(target)) target[key] = Number((target[key] + (usage[key] ?? 0)).toFixed(3)); };

// ---------------------------------------------------------------- the stage implementations
export function makeReStages(implementations, helpers) {
  const { step } = helpers;
  const workdir = context => context.workdir ?? context.repoRoot;

  return {
    async tools({ stage, stageDir, context }) {
      const cwd = workdir(context);
      const summary = [];
      for (const [index, command] of stage.commands.entries()) {
        const [bin, ...args] = command;
        const result = await step(`tools-${index + 1}`, bin === "node" ? process.execPath : bin, args, { cwd, env: { JAVA_HOME: context.javaHome ?? "", RE_REF: context.reRef ?? "legacy-frozen-v1" }, timeoutSec: stage.limits?.timeoutSec ?? 300, stageDir });
        if (result.code !== 0) throw new StageError("fatal", `${command.join(" ")} failed: ${result.tail.trim().split("\n").slice(-3).join(" | ")}`);
        summary.push(result.tail.trim().split("\n").at(-1));
      }
      return { summary: summary.join("; ") };
    },

    async "scored-loop"({ stage, stageId, stageDir, limits, context }) {
      const cwd = workdir(context);
      const rubric = RUBRICS[stage.rubric];
      if (!rubric) throw new StageError("fatal", `unknown rubric '${stage.rubric}'`);
      const rounds = stage.rounds ?? 6;
      const usage = ZERO();
      const history = [];
      const scores = [];
      let revision = "";
      // Resumes keep earlier transcripts: continue numbering after the attempts already on disk.
      let call = existsSync(stageDir) ? readdirSync(stageDir).filter(name => /^attempt-\d+-prompt\.md$/.test(name)).length : 0;
      const saveHistory = () => writeFileSync(join(stageDir, "history.json"), JSON.stringify(history, null, 2) + "\n");
      const guard = () => {
        if (limits.maxTokens && usage.total > limits.maxTokens) throw new StageError("limit", `${stageId}: token limit ${limits.maxTokens} exceeded across the loop (${usage.total})`, { usage });
        if (limits.maxCostUsd && usage.costUsd > limits.maxCostUsd) throw new StageError("limit", `${stageId}: cost limit $${limits.maxCostUsd} exceeded across the loop ($${usage.costUsd})`, { usage });
      };
      const agentStage = (base, prompt, extra = {}) => ({ type: "agent", cwd: stage.cwd ?? "workdir", ...base, prompt, ...extra });

      for (let round = 1; round <= rounds; round += 1) {
        // Resume at the first incomplete step: documents that already pass every mechanical check go straight to the validator.
        let reused = null;
        if (round === 1 && stage.reuseExisting !== false) {
          const existing = await checkArtifacts({ stage, cwd, context, stageDir });
          if (existing.ok && existing.files.length && !(await helpers.outsideScope(cwd, stage.scope ?? ["modernization/"])).length) {
            reused = existing;
            history.push({ round, reusedExistingArtifacts: true });
            helpers.status(cwd, stage, { step: stageId, iteration: round, event: "produced" });
          }
        }
        const prompt = fill(stage.producer.prompt, context) + (revision ? `\n\nREVISION MODE (round ${round}). The previous round did not pass the gate.\n${revision}` : "");
        if (!reused) {
          let produced;
          try { produced = await implementations.agent({ stage: agentStage(stage.producer, prompt), stageId, stageDir, attempt: ++call, limits: { ...limits, ...stage.producer.limits }, context, feedback: "" }); }
          catch (error) { if (error.details?.usage) add(usage, error.details.usage); throw Object.assign(error, { details: { ...error.details, usage } }); }
          add(usage, produced.usage); guard();
        }

        const mechanical = reused ?? await checkArtifacts({ stage, cwd, context, stageDir });
        const scope = await helpers.outsideScope(cwd, stage.scope ?? ["modernization/"]);
        if (scope.length) mechanical.errors.push(`files changed outside this stage's scope: ${scope.join(", ")} - revert them`);
        if (!mechanical.ok || scope.length) {
          const repeated = history.at(-1)?.mechanical === false && JSON.stringify(history.at(-1).problems) === JSON.stringify(mechanical.errors);
          history.push({ round, mechanical: false, problems: mechanical.errors });
          saveHistory();
          if (repeated) {
            helpers.status(cwd, stage, { step: stageId, iteration: round, event: "escalated" });
            throw new StageError("gate", `${stageId}: the same mechanical failure repeated in rounds ${round - 1} and ${round}, so the agent cannot fix it; the output contract may be unsatisfiable. Problems: ${mechanical.errors.join(" | ").slice(0, 500)}`, { usage });
          }
          revision = `Mechanical checks failed before any validator ran (fix exactly these):\n${mechanical.errors.map(item => `- ${item}`).join("\n")}`;
          helpers.status(cwd, stage, { step: stageId, iteration: round, event: "revised" });
          continue;
        }

        // The validator sees the mechanical evidence the runner computed, then re-opens the source itself.
        const validatorPrompt = fill(stage.validator.prompt, context)
          + `\n\nMechanical evidence from the runner (already verified; do not repeat it): ${mechanical.files.length} artifact(s) present with their required headings, ${mechanical.citations} citations all pointing at real files and line ranges.\nArtifacts to validate:\n${mechanical.files.map(file => `- ${file}`).join("\n")}`
          + (mechanical.reports.length ? `\n\nMechanical coverage checks run by the runner (counts, not opinions):\n${mechanical.reports.join("\n\n")}` : "");
        let verdict = null;
        for (let tryNo = 1; tryNo <= 2 && !verdict; tryNo += 1) {
          try {
            const checked = await implementations.agent({ stage: agentStage(stage.validator, validatorPrompt, { validate: "verdict" }), stageId, stageDir, attempt: ++call, limits: { ...limits, ...stage.validator.limits }, context, feedback: "" });
            add(usage, checked.usage); guard();
            verdict = checked.outputs.verdictJson;
          } catch (error) {
            if (error.details?.usage) add(usage, error.details.usage);
            if (error.kind !== "invalid-output") throw Object.assign(error, { details: { ...error.details, usage } });
          }
        }
        if (!verdict) throw new StageError("invalid-output", `${stageId}: the validator never produced a parseable RESULT line`, { usage });
        const decision = gateDecision(verdict, rubric);
        if (!decision.ok) { history.push({ round, mechanical: true, problems: [decision.error] }); saveHistory(); revision = `The validator's RESULT was malformed: ${decision.error}`; continue; }
        scores.push(decision.score);
        history.push({ round, mechanical: true, score: decision.score, decision: decision.decision, claimedScore: decision.claimedScore, tagged: decision.tagged.length, low: decision.low });
        saveHistory();
        helpers.status(cwd, stage, { step: stageId, iteration: round, event: "validated", score: decision.score });
        if (decision.decision === "approved") {
          return { summary: `approved in round ${round}/${rounds} at ${decision.score}/100 (gate ${rubric.min}, floor ${rubric.floor || "none"}); ${mechanical.files.length} artifacts, ${mechanical.citations} citations`, usage,
            outputs: { rounds: round, score: decision.score, history, artifacts: mechanical.files }, context: { [`${stageId}Score`]: decision.score } };
        }
        const humanOnly = decision.human.filter(finding => AUTO_REJECT.includes(finding.tag) || finding.severity === "critical");
        if (humanOnly.length) {
          helpers.status(cwd, stage, { step: stageId, iteration: round, event: "escalated", score: decision.score });
          throw new StageError("gate", `${stageId}: ${humanOnly.length} finding(s) need a human decision: ${humanOnly.map(finding => `${finding.id} ${finding.claim}`).join(" | ").slice(0, 400)}`, { usage });
        }
        if (isStagnant(scores, stage.stagnation ?? 3)) {
          helpers.status(cwd, stage, { step: stageId, iteration: round, event: "escalated", score: decision.score });
          throw new StageError("gate", `${stageId}: stagnant, ${stage.stagnation ?? 3} rounds without beating the best score (${Math.max(...scores)}); escalating before the cap of ${rounds}`, { usage });
        }
        revision = requiredFixes(decision.findings) || `The score ${decision.score} is below the gate (${rubric.min}); the validator named no fixable finding, so improve the weakest dimensions: ${decision.low.join(", ") || "all"}.`;
      }
      helpers.status(cwd, stage, { step: stageId, iteration: rounds, event: "escalated" });
      throw new StageError("gate", `${stageId}: the loop used its ${rounds} rounds without passing the gate (best ${scores.length ? Math.max(...scores) : "n/a"}); best-effort output is in the worktree with findings in history.json`, { usage });
    },

    async lock({ stage, context }) {
      const result = core.lockFiles({ cwd: workdir(context), files: stage.files, mode: stage.mode });
      if (!result.ok) throw new StageError(result.kind, result.message);
      return stage.mode === "record" ? { summary: result.message, outputs: { locked: stage.files } } : { summary: result.message };
    },

    async prerequisites({ stage, context }) {
      const result = core.checkPrerequisites({ cwd: workdir(context), stage });
      if (!result.ok) throw new StageError("gate", result.message);
      return { summary: result.message };
    },

    async "gate-record"({ stage, context }) {
      const result = core.writeGateRecord({ cwd: workdir(context), approvalFile: join(context.runDir, stage.approval, "approval.json"), file: stage.file, title: stage.title });
      if (!result.ok) throw new StageError("fatal", result.message);
      return { summary: result.message };
    }
  };
}
