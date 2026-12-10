// Stage types for the reverse-engineering and target-design pipelines (Modules E1 and E2).
//   tools        run deterministic commands (no LLM) in the worktree
//   scored-loop  producer agent -> mechanical checks -> read-only validator -> a gate the RUNNER recomputes -> revise or escalate
//   lock         record or verify SHA-256 hashes of artifacts that must never weaken
//   gate-record  write a human gate record from the runner's approval file (an agent can never write APPROVED)
// Plus helpers the single-pass agent stages share: artifact checks (headings read from the skills, citations, scope) and status.md.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { StageError } from "./engine.mjs";
import { runCommand } from "./process.mjs";

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? `{${key}}`);
const sha = text => createHash("sha256").update(text).digest("hex");
const ZERO = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0, aiCredits: 0, costUsd: 0, requests: 0 });
const add = (target, usage = {}) => { for (const key of Object.keys(target)) target[key] = Number((target[key] + (usage[key] ?? 0)).toFixed(3)); };

// ---------------------------------------------------------------- rubric, verdict and gate (pure, unit-tested)
export const RUBRICS = {
  e1: { weights: { "source-code-accuracy": 35, "format-compliance": 25, "completeness": 25, "diagram-quality": 15 }, optional: ["diagram-quality"], min: 95, floor: 90, band: 5 },
  e2: { weights: { "requirement-coverage": 30, "constraint-realism": 25, "internal-consistency": 20, "traceability": 15, "clarity": 10 }, optional: [], min: 85, floor: 0, band: 5 }
};
export const AUTO_REJECT = ["INVENTED", "INCORRECT", "MISSING"];

export function parseVerdict(text) {
  const line = String(text ?? "").split("\n").reverse().find(item => item.trim().startsWith("RESULT:"));
  if (!line) return { ok: false, error: "the validator's reply has no final 'RESULT: {json}' line" };
  try { return { ok: true, verdict: JSON.parse(line.trim().slice("RESULT:".length)) }; }
  catch (error) { return { ok: false, error: `the RESULT line is not valid JSON (${error.message})` }; }
}

// The orchestrator never trusts a validator's own score or verdict: it re-parses every dimension.
export function gateDecision(verdict, rubric) {
  const dimensions = verdict.dimensions ?? {};
  const problems = [];
  let total = 0, weight = 0;
  const low = [];
  for (const [name, w] of Object.entries(rubric.weights)) {
    const value = dimensions[name];
    if (typeof value === "number" && value >= 0 && value <= 100) {
      total += value * w; weight += w;
      if (value < rubric.floor) low.push(`${name} ${value}`);
    } else if (!(rubric.optional.includes(name) && (value === "not-applicable" || value === null))) problems.push(`dimension '${name}' is missing or not a 0-100 number`);
  }
  if (problems.length) return { ok: false, error: problems.join("; ") };
  const score = weight ? Number((total / weight).toFixed(1)) : 0;
  const findings = Array.isArray(verdict.findings) ? verdict.findings : [];
  const tagged = findings.filter(finding => AUTO_REJECT.includes(finding.tag));
  const human = findings.filter(finding => finding.fixable === "human");
  const decision = tagged.length ? "reject" : score >= rubric.min && !low.length ? "approved" : score >= rubric.min - rubric.band ? "revise" : "reject";
  return { ok: true, score, low, tagged, human, decision, claimedScore: verdict.score, claimedVerdict: verdict.verdict, findings };
}

export function requiredFixes(findings) {
  const fixable = findings.filter(finding => finding.fixable !== "human");
  if (!fixable.length) return "";
  return ["Required Fixes (from the validator; change ONLY these claims, re-verify each against source, rewrite nothing else):",
    ...fixable.map(finding => `- [${finding.id ?? "F"} ${finding.tag ?? "WEAK"} ${finding.severity ?? "minor"}] ${finding.artifact ?? ""}: ${finding.claim ?? ""}${finding.evidence ? ` (evidence: ${finding.evidence})` : ""}`)].join("\n");
}

// Stagnant: the last `window` scored rounds all failed to beat the best score before them.
export function isStagnant(scores, window) {
  const scored = scores.filter(value => typeof value === "number");
  if (scored.length <= window) return false;
  const best = Math.max(...scored.slice(0, scored.length - window));
  return scored.slice(-window).every(value => value <= best);
}

// ---------------------------------------------------------------- artifacts: expansion, headings from skills, citations, scope
export function expand(cwd, pattern) {
  if (!pattern.includes("*")) return existsSync(join(cwd, pattern)) ? [pattern] : [];
  const dir = dirname(pattern);
  const regex = new RegExp(`^${pattern.split("/").at(-1).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return existsSync(join(cwd, dir)) ? readdirSync(join(cwd, dir)).filter(name => regex.test(name)).map(name => `${dir}/${name}`).sort() : [];
}

const ALIASES = [[/^every section/, /(^|\/)0[1-9]-[^/]+\.md$/], [/^each scenario file/, /behavioral-test-scenarios\/[^/]+\.md$/], [/^each lld-spec/, /lld-specs\/[^/]+\.md$/]];

// "Required headings (<doc>[, note])" fenced blocks in the SKILL.md files are the single source of truth for what a document must contain.
export function requiredHeadings(cwd, skills, docName) {
  for (const skill of skills) {
    const file = join(cwd, ".claude", "skills", skill, "SKILL.md");
    if (!existsSync(file)) continue;
    for (const block of readFileSync(file, "utf8").matchAll(/```\s*\n(Required headings \(([^)]*)\))\n([\s\S]*?)```/g)) {
      const name = block[2].split(",")[0].trim();
      const alias = ALIASES.find(([label]) => label.test(name));
      const pattern = alias ? alias[1] : new RegExp(`^${name.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/<[^>]+>/g, "[^/]+")}$`);
      if (pattern.test(docName) || (!alias && !name.includes("/") && pattern.test(docName.split("/").at(-1)))) return block[3].split("\n").map(line => line.trim()).filter(line => line.startsWith("#"));
    }
  }
  return null;
}

export async function checkArtifacts({ stage, cwd, context, stageDir, run = runCommand }) {
  const errors = [];
  const files = [];
  const extras = [];
  for (const pattern of stage.extras ?? []) {
    const found = expand(cwd, fill(pattern, context));
    if (!found.length) errors.push(`missing ${fill(pattern, context)}`);
    extras.push(...found);
  }
  for (const pattern of stage.artifacts ?? []) {
    const found = expand(cwd, fill(pattern, context));
    if (!found.length) errors.push(`missing ${fill(pattern, context)}${pattern.includes("*") ? " (no file matches)" : ""}`);
    files.push(...found);
  }
  if (stage.minFiles && files.length + extras.length < stage.minFiles) errors.push(`expected at least ${stage.minFiles} files, found ${files.length}`);
  for (const file of files) {
    const text = readFileSync(join(cwd, file), "utf8");
    if (!text.trim()) { errors.push(`${file} is empty`); continue; }
    const doc = file.slice((stage.docRoot ?? "").length);
    const headings = requiredHeadings(cwd, stage.skills ?? [], doc);
    if (headings === null && stage.skills?.length) errors.push(`${file}: no 'Required headings (${doc})' block in the skills ${stage.skills.join(", ")}; the output contract is undefined for this file`);
    const lines = text.split("\n").map(line => line.trim());
    for (const heading of headings ?? []) {
      // A heading with a <placeholder> means "a heading that starts with this prefix"; the template line itself is an error.
      const placeholder = heading.includes("<") && heading.includes(">");
      const prefix = placeholder ? heading.slice(0, heading.indexOf("<")).trimEnd() : heading;
      if (!lines.some(line => line.startsWith(prefix) && (!placeholder || line !== heading))) errors.push(`${file} lacks the required heading '${placeholder ? `${prefix} <real title>` : heading}'`);
      if (placeholder && lines.includes(heading)) errors.push(`${file} still contains the template placeholder heading '${heading}'; replace it with a real heading`);
    }
    if (/Status:\s*APPROVED/i.test(text)) errors.push(`${file} contains 'Status: APPROVED'; only the runner may record an approval`);
  }
  for (const file of extras) if (!readFileSync(join(cwd, file), "utf8").trim()) errors.push(`${file} is empty`);
  let citations = 0;
  if ([...files, ...extras].length && stage.citations !== false) {
    const cite = await run(process.execPath, ["scripts/re/cite-check.mjs", ...files, ...extras, "--json", "--invalid-only"], { cwd, timeoutMs: 60000 });
    try {
      const report = JSON.parse(cite.tail.slice(cite.tail.indexOf("{")));
      citations = report.citations;
      for (const bad of report.results.filter(item => item.status !== "ok").slice(0, 8)) errors.push(`invalid citation ${bad.file}:${bad.start}-${bad.end} in ${bad.doc}:${bad.docLine} (${bad.detail || bad.status})`);
      if ((stage.minCitations ?? 0) > report.citations) errors.push(`only ${report.citations} citations; at least ${stage.minCitations} are required (evidence or it did not happen)`);
    } catch { errors.push("cite-check produced no report"); }
  }
  const reports = [];
  for (const [index, command] of (stage.checks ?? []).entries()) {
    const [bin, ...args] = command.map(part => fill(part, context));
    const result = await run(bin === "node" ? process.execPath : bin, args, { cwd, timeoutMs: 120000, logFile: stageDir ? join(stageDir, `check-${index + 1}.log`) : undefined });
    reports.push(`$ ${command.join(" ")} (exit ${result.code})\n${result.tail.trim().split("\n").slice(-25).join("\n")}`);
    if (result.code !== 0) errors.push(`check '${command.join(" ")}' failed: ${result.tail.trim().split("\n").slice(-6).join(" | ")}`);
  }
  return { ok: !errors.length, errors, files: [...files, ...extras], citations, reports };
}

// ---------------------------------------------------------------- status.md: the only state an orchestrator needs to resume
export function appendStatus(cwd, { phase, step, iteration = 0, event, score }) {
  const file = join(cwd, "modernization", "status.md");
  mkdirSync(dirname(file), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, "# Status\n\nMachine-parseable, append-only. See modernization/README.md.\n\n");
  appendFileSync(file, `- ${new Date().toISOString()} | phase=${phase} | step=${step} | iteration=${iteration} | event=${event}${score === undefined ? "" : ` | score=${score}`}\n`);
}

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

    async lock({ stage, stageDir, context }) {
      const cwd = workdir(context);
      const lockFile = join(cwd, "modernization", "gates", "locks.json");
      const locks = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : {};
      const changed = [];
      for (const relative of stage.files) {
        const path = join(cwd, relative);
        if (!existsSync(path)) throw new StageError("fatal", `cannot lock ${relative}: it does not exist`);
        let text = readFileSync(path, "utf8");
        if (stage.mode === "record") {
          if (!/Status:\s*(draft|locked)/i.test(text)) throw new StageError("fatal", `${relative} has no 'Status: draft' line to lock`);
          text = text.replace(/Status:\s*draft/i, "Status: locked");
          writeFileSync(path, text);
        }
        const hash = sha(text);
        if (stage.mode === "record") {
          if (locks[relative] && locks[relative].sha256 !== hash) throw new StageError("gate", `${relative} is locked and has changed since ${locks[relative].lockedAt}; only a human-approved revision may change it`);
          locks[relative] ??= { sha256: hash, lockedAt: new Date().toISOString(), lockedBy: "runner" };
        } else if (!locks[relative] || locks[relative].sha256 !== hash) changed.push(relative);
      }
      if (stage.mode === "record") {
        mkdirSync(dirname(lockFile), { recursive: true });
        writeFileSync(lockFile, JSON.stringify(locks, null, 2) + "\n");
        return { summary: `locked ${stage.files.length} artifacts (SHA-256 in modernization/gates/locks.json)`, outputs: { locked: stage.files } };
      }
      if (changed.length) throw new StageError("gate", `locked artifact(s) changed or never locked: ${changed.join(", ")}`);
      return { summary: `${stage.files.length} locked artifacts unchanged` };
    },

    // The prerequisite gate: a missing, unsigned or changed input halts the stage and names it. Nothing is inferred or backfilled.
    async prerequisites({ stage, context }) {
      const cwd = workdir(context);
      const problems = [];
      for (const path of stage.requires ?? []) {
        if (!expand(cwd, path).length) problems.push(`missing input ${path}`);
      }
      for (const gate of stage.approvedGates ?? []) {
        const file = join(cwd, gate);
        if (!existsSync(file)) problems.push(`gate record ${gate} is absent (the human sign-off never happened)`);
        else if (!/Status:\s*APPROVED/.test(readFileSync(file, "utf8"))) problems.push(`gate record ${gate} is not APPROVED`);
      }
      if (stage.verifyLocks) {
        const lockFile = join(cwd, "modernization", "gates", "locks.json");
        if (!existsSync(lockFile)) problems.push("modernization/gates/locks.json is absent: nothing was locked");
        else for (const [path, record] of Object.entries(JSON.parse(readFileSync(lockFile, "utf8")))) {
          if (!existsSync(join(cwd, path))) problems.push(`locked artifact ${path} is gone`);
          else if (sha(readFileSync(join(cwd, path), "utf8")) !== record.sha256) problems.push(`locked artifact ${path} changed since it was locked`);
        }
      }
      if (problems.length) throw new StageError("gate", `prerequisite gate failed: ${problems.join("; ")}`);
      return { summary: `all ${(stage.requires ?? []).length} inputs present, ${(stage.approvedGates ?? []).length} gate records APPROVED${stage.verifyLocks ? ", locks verified" : ""}` };
    },

    async "gate-record"({ stage, context }) {
      const cwd = workdir(context);
      const approvalFile = join(context.runDir, stage.approval, "approval.json");
      if (!existsSync(approvalFile)) throw new StageError("fatal", `no approval record at ${stage.approval}/approval.json; the gate cannot be recorded`);
      const record = JSON.parse(readFileSync(approvalFile, "utf8"));
      const target = join(cwd, stage.file);
      mkdirSync(dirname(target), { recursive: true });
      const files = record.artifact?.files ?? (record.artifact ? [{ path: record.artifact.path, sha256: record.artifact.sha256 }] : []);
      writeFileSync(target, [`# ${stage.title}`, "", "Status: APPROVED", "",
        `- Approved by: ${record.approvedBy}`, `- Approved at: ${record.approvedAt}`, `- Note: ${record.note || "none"}`,
        "- Written by: the pipeline runner from the run's approval record. No agent can write this file's status.", "",
        "| Approved artifact | SHA-256 |", "|---|---|", ...files.map(file => `| \`${file.path}\` | \`${file.sha256}\` |`), ""].join("\n"));
      return { summary: `${stage.file} recorded as APPROVED by ${record.approvedBy}` };
    }
  };
}

export const sha256 = sha;
