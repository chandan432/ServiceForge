// The gate logic of the reverse-engineering and target-design pipelines, written once.
// The code runner (pipeline/runner/lib/re-stages.mjs) and the interactive command-line tools (scripts/re/*.mjs) both import this
// file, so a decision is the same whichever way a person drives the pipeline. Synchronous, no LLM, no network.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CITE_CHECK = join(HERE, "..", "cite-check.mjs");
export const sha256 = text => createHash("sha256").update(text).digest("hex");
export const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? `{${key}}`);

export const repoRootOf = (cwd = process.cwd()) => {
  const run = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" });
  return run.status === 0 ? run.stdout.trim() : resolve(HERE, "..", "..", "..");
};
export const loadConfig = root => JSON.parse(readFileSync(join(root, "pipeline", "runner", "pipeline.config.json"), "utf8"));

// ---------------------------------------------------------------- rubric, verdict and gate (pure)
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

// An orchestrator never trusts a validator's own score or verdict: it re-parses every dimension.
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

// What an orchestrator does after a validator round, from one place: approved | revise | escalate-human | escalate-stagnant | exhausted.
export function nextAction({ verdict, rubric, history = [], round = 1, rounds = 6, stagnation = 3 }) {
  const decision = gateDecision(verdict, rubric);
  if (!decision.ok) return { action: "malformed", reason: decision.error, decision };
  const scores = [...history, decision.score];
  if (decision.decision === "approved") return { action: "approved", decision };
  const humanOnly = decision.human.filter(finding => AUTO_REJECT.includes(finding.tag) || finding.severity === "critical");
  if (humanOnly.length) return { action: "escalate-human", reason: `${humanOnly.length} finding(s) need a human decision: ${humanOnly.map(finding => `${finding.id} ${finding.claim}`).join(" | ").slice(0, 400)}`, decision };
  if (isStagnant(scores, stagnation)) return { action: "escalate-stagnant", reason: `${stagnation} rounds without beating the best score (${Math.max(...scores)})`, decision };
  if (round >= rounds) return { action: "exhausted", reason: `${rounds} rounds used without passing the gate (best ${Math.max(...scores)})`, decision };
  return { action: "revise", fixes: requiredFixes(decision.findings) || `The score ${decision.score} is below the gate (${rubric.min}); improve the weakest dimensions: ${decision.low.join(", ") || "all"}.`, decision };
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

const runNode = (cwd, args) => spawnSync(process.execPath, args, { cwd, encoding: "utf8", timeout: 120000, maxBuffer: 64 * 1024 * 1024 });

export function checkArtifacts({ stage, cwd, context = {}, stageDir }) {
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
  if (stage.minFiles && files.length + extras.length < stage.minFiles) errors.push(`expected at least ${stage.minFiles} files, found ${files.length + extras.length}`);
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
    if (/Status:\s*APPROVED/i.test(text)) errors.push(`${file} contains 'Status: APPROVED'; only a person may record an approval`);
  }
  for (const file of extras) if (!readFileSync(join(cwd, file), "utf8").trim()) errors.push(`${file} is empty`);
  let citations = 0;
  const all = [...files, ...extras];
  if (all.length && stage.citations !== false) {
    const cite = runNode(cwd, [CITE_CHECK, ...all, "--json", "--invalid-only"]);
    try {
      const report = JSON.parse(cite.stdout.slice(cite.stdout.indexOf("{")));
      citations = report.citations;
      for (const bad of report.results.filter(item => item.status !== "ok").slice(0, 8)) errors.push(`invalid citation ${bad.file}:${bad.start}-${bad.end} in ${bad.doc}:${bad.docLine} (${bad.detail || bad.status})`);
      if ((stage.minCitations ?? 0) > report.citations) errors.push(`only ${report.citations} citations; at least ${stage.minCitations} are required (evidence or it did not happen)`);
    } catch { errors.push("cite-check produced no report"); }
  }
  const reports = [];
  for (const command of stage.checks ?? []) {
    const [bin, ...args] = command.map(part => fill(part, context));
    const result = spawnSync(bin === "node" ? process.execPath : bin, args.map(arg => arg.startsWith("scripts/") ? join(repoRootOf(cwd), arg) : arg), { cwd, encoding: "utf8", timeout: 120000 });
    const tail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split("\n");
    reports.push(`$ ${command.join(" ")} (exit ${result.status})\n${tail.slice(-25).join("\n")}`);
    if (result.status !== 0) errors.push(`check '${command.join(" ")}' failed: ${tail.slice(-6).join(" | ")}`);
  }
  return { ok: !errors.length, errors, files: all, citations, reports };
}

// Files changed in the working tree (including new ones) that fall outside the allowed prefixes. Read-only: it never touches the index.
const NOT_OUTPUT = ["frontend/node_modules", "dispatcher-mcp/node_modules", "scripts/re/node_modules", ".c2-hook-evidence"];
export function outsideScope(cwd, allowed = ["modernization/"]) {
  const run = spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return run.stdout.split("\n").filter(Boolean).map(line => line.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, ""))
    .filter(path => !NOT_OUTPUT.some(prefix => path === prefix || path.startsWith(`${prefix}/`)))
    .filter(path => !allowed.some(prefix => path.startsWith(prefix)));
}

// ---------------------------------------------------------------- locks, gate records, prerequisites
export function lockFiles({ cwd, files, mode }) {
  const lockFile = join(cwd, "modernization", "gates", "locks.json");
  const locks = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : {};
  const changed = [];
  for (const relative of files) {
    const path = join(cwd, relative);
    if (!existsSync(path)) return { ok: false, kind: "fatal", message: `cannot lock ${relative}: it does not exist` };
    let text = readFileSync(path, "utf8");
    if (mode === "record") {
      if (!/Status:\s*(draft|locked)/i.test(text)) return { ok: false, kind: "fatal", message: `${relative} has no 'Status: draft' line to lock` };
      text = text.replace(/Status:\s*draft/i, "Status: locked");
      writeFileSync(path, text);
    }
    const hash = sha256(text);
    if (mode === "record") {
      if (locks[relative] && locks[relative].sha256 !== hash) return { ok: false, kind: "gate", message: `${relative} is locked and has changed since ${locks[relative].lockedAt}; only a human-approved revision may change it` };
      locks[relative] ??= { sha256: hash, lockedAt: new Date().toISOString(), lockedBy: "runner" };
    } else if (!locks[relative] || locks[relative].sha256 !== hash) changed.push(relative);
  }
  if (mode === "record") {
    mkdirSync(dirname(lockFile), { recursive: true });
    writeFileSync(lockFile, JSON.stringify(locks, null, 2) + "\n");
    return { ok: true, message: `locked ${files.length} artifacts (SHA-256 in modernization/gates/locks.json)` };
  }
  if (changed.length) return { ok: false, kind: "gate", message: `locked artifact(s) changed or never locked: ${changed.join(", ")}` };
  return { ok: true, message: `${files.length} locked artifacts unchanged` };
}

export function writeGateRecord({ cwd, approvalFile, file, title }) {
  if (!existsSync(approvalFile)) return { ok: false, message: `no approval record at ${approvalFile}; the gate cannot be recorded` };
  const record = JSON.parse(readFileSync(approvalFile, "utf8"));
  const target = join(cwd, file);
  mkdirSync(dirname(target), { recursive: true });
  const files = record.artifact?.files ?? (record.artifact ? [{ path: record.artifact.path, sha256: record.artifact.sha256 }] : []);
  writeFileSync(target, [`# ${title}`, "", "Status: APPROVED", "",
    `- Approved by: ${record.approvedBy}`, `- Approved at: ${record.approvedAt}`, `- Note: ${record.note || "none"}`,
    "- Written by: the pipeline tooling from a person's approval record. No agent can write this file's status.", "",
    "| Approved artifact | SHA-256 |", "|---|---|", ...files.map(item => `| \`${item.path}\` | \`${item.sha256}\` |`), ""].join("\n"));
  return { ok: true, message: `${file} recorded as APPROVED by ${record.approvedBy}` };
}

// The prerequisite gate: a missing, unsigned or changed input halts the stage and names it. Nothing is inferred or backfilled.
export function checkPrerequisites({ cwd, stage }) {
  const problems = [];
  for (const path of stage.requires ?? []) if (!expand(cwd, path).length) problems.push(`missing input ${path}`);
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
      else if (sha256(readFileSync(join(cwd, path), "utf8")) !== record.sha256) problems.push(`locked artifact ${path} changed since it was locked`);
    }
  }
  if (problems.length) return { ok: false, message: `prerequisite gate failed: ${problems.join("; ")}` };
  return { ok: true, message: `all ${(stage.requires ?? []).length} inputs present, ${(stage.approvedGates ?? []).length} gate records APPROVED${stage.verifyLocks ? ", locks verified" : ""}` };
}

// ---------------------------------------------------------------- status.md: the only state an orchestrator needs to resume
export function appendStatus(cwd, { phase, step, iteration = 0, event, score }) {
  const file = join(cwd, "modernization", "status.md");
  mkdirSync(dirname(file), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, "# Status\n\nMachine-parseable, append-only. See modernization/README.md.\n\n");
  appendFileSync(file, `- ${new Date().toISOString()} | phase=${phase} | step=${step} | iteration=${iteration} | event=${event}${score === undefined ? "" : ` | score=${score}`}\n`);
}

export function readStatus(cwd) {
  const file = join(cwd, "modernization", "status.md");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(line => line.startsWith("- ")).map(line => {
    const parts = Object.fromEntries(line.slice(2).split(" | ").slice(1).map(part => part.split("=")));
    return { at: line.slice(2).split(" | ")[0], phase: parts.phase, step: parts.step, iteration: Number(parts.iteration), event: parts.event, score: parts.score === undefined ? undefined : Number(parts.score) };
  });
}

// Where to restart: the stages of a pipeline, each marked done when its closing event was recorded (or the disk shows it is done).
// Gates and locks are done only on disk evidence (a log line is not a sign-off). Preflight, worktree and publish belong to the code runner.
const DONE = new Set(["approved", "produced", "locked", "gate-approved"]);
const RUNNER_ONLY = new Set(["preflight", "worktree", "publish"]);
export function resumePoint(config, pipelineName, events, extraDone = new Set()) {
  const stages = config.pipelines[pipelineName]?.stages ?? [];
  const rows = stages.filter(id => !RUNNER_ONLY.has(config.stages[id]?.type)).map(id => {
    const stage = config.stages[id] ?? {};
    const last = events.filter(event => event.step === id).at(-1);
    const diskOnly = stage.type === "approval" || stage.type === "gate-record" || (stage.type === "lock" && stage.mode === "record");
    let done = extraDone.has(id) || (!diskOnly && Boolean(last) && DONE.has(last.event));
    if (stage.type === "scored-loop" && last?.event === "validated" && last.score >= (RUBRICS[stage.rubric]?.min ?? Infinity)) done = true;
    return { id, type: stage.type, done, last: last ? `${last.event}${last.score === undefined ? "" : ` ${last.score}`}` : "not started" };
  });
  return { rows, next: rows.find(row => !row.done)?.id ?? null };
}
