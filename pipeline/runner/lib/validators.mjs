// Output contracts for generated artifacts. Shared by the runner (to validate
// every agent output before the next stage) and by scripts/pipeline-wiring.test.mjs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const CHECKLIST_IDS = ["AC-1", "AC-2", "AC-3", "Q-1", "Q-2", "Q-3", "S-1", "S-2", "S-3", "S-4",
  "C-1", "C-2", "C-3", "D-1", "D-2", "D-3"];
const SPEC_FIELDS = ["Status", "One-line intent", "Depends on", "In scope", "Out of scope"];

export function countDefinitionOfDone(specText) {
  const start = specText.search(/^## Definition of Done\s*$/m);
  if (start >= 0) {
    const rest = specText.slice(start).split("\n").slice(1);
    const end = rest.findIndex(line => /^## |^\*\*Success metrics/.test(line));
    return (end < 0 ? rest : rest.slice(0, end)).filter(line => /^- /.test(line)).length;
  }
  const row = specText.match(/^\| \*\*Definition of Done\*\* \|(.*)\|\s*$/m);
  if (!row) return 0;
  const numbered = row[1].match(/(?:^|<br>)\s*\d+\.\s/g);
  if (numbered) return numbered.length;
  return row[1].split(/<br>|;/).map(part => part.trim()).filter(Boolean).length;
}

export function validateSpec(specText, { requireProfile = false } = {}) {
  const errors = [];
  if (!/^# Feature \d+ — /m.test(specText)) errors.push("title must be '# Feature N — <Name>'");
  for (const field of SPEC_FIELDS) {
    if (!new RegExp(`\\*\\*${field}\\*\\*`).test(specText)) errors.push(`missing field **${field}**`);
  }
  if (/\*\*Depends on\*\* \|\s*(the previous feature|previous feature|feature \d+)\s*\|/i.test(specText)) {
    errors.push("Depends on must name a specific decision, not a feature in general");
  }
  const dod = countDefinitionOfDone(specText);
  if (dod === 0) errors.push("Definition of Done has no checkable items");
  if (/works correctly|as expected|user-friendly/i.test(specText.match(/Definition of Done[\s\S]*/)?.[0] ?? "")) {
    errors.push("Definition of Done contains untestable wording (e.g. 'works correctly')");
  }
  if (!/^## Artifacts this feature touches/m.test(specText)) errors.push("missing '## Artifacts this feature touches'");
  if (requireProfile) {
    const profile = specText.split(/^## Review profile\s*$/m)[1]?.split(/^## /m)[0] ?? "";
    if (!profile) errors.push("missing '## Review profile' section for the reviewer");
    else for (const id of ["AC-2", "AC-3", "D-1", "D-2"]) if (!new RegExp(`^- \\**${id}`, "m").test(profile)) errors.push(`Review profile has no ${id} bullet`);
  }
  return { ok: errors.length === 0, errors, dodCount: dod };
}

// The design agent's output contract: a short ADR plus an ordered task plan (see .claude/agents/design-agent.md).
export function validateDesign(text) {
  const errors = [];
  if (!/^## ADR\s*$/m.test(text)) errors.push("missing '## ADR' section");
  for (const label of ["Context", "Decision", "Reason", "Impact"]) {
    if (!new RegExp(`(\\*\\*|^#{3,4}\\s*)${label}\\b`, "mi").test(text)) errors.push(`the ADR has no ${label}`);
  }
  if (!/^## Plan\s*$/m.test(text)) errors.push("missing '## Plan' section");
  const taskCount = (text.match(/^\|\s*T-\d+\s*\|/gm) ?? []).length;
  if (taskCount < 4 || taskCount > 6) errors.push(`the plan needs 4 to 6 tasks (rows starting '| T-01 |'), found ${taskCount}`);
  if (!/highest[- ]risk/i.test(text)) errors.push("the plan must mark the highest-risk task");
  return { ok: errors.length === 0, errors, taskCount };
}

export function validateReviewReport(text) {
  const errors = [];
  const statuses = {};
  if ((text.match(/^## [1-5]\. /gm) ?? []).length !== 5) errors.push("needs exactly five '## N. <area>' sections");
  for (const id of CHECKLIST_IDS) {
    const match = text.match(new RegExp(`\\*\\*${id} — (Pass|Fail|Needs Human Decision)`));
    if (match) statuses[id] = match[1];
    else errors.push(`${id} is not resolved as '**${id} — Pass|Fail|Needs Human Decision'`);
  }
  const lastLine = text.trim().split("\n").at(-1) ?? "";
  const verdict = lastLine.match(/Verdict: (Ship|No-Ship)\b/)?.[1] ?? "";
  if (!verdict) errors.push("last line must start with '**Verdict: Ship.**' or '**Verdict: No-Ship.**'");
  const blocking = Object.entries(statuses).filter(([, status]) => status !== "Pass").map(([id]) => id);
  if (verdict === "Ship" && blocking.length) errors.push(`Ship is invalid while ${blocking.join(", ")} are not Pass`);
  return { ok: errors.length === 0, errors, statuses, verdict, blocking };
}

export function parseSurefire(reportsDir) {
  const summary = { tests: 0, failures: 0, errors: 0, skipped: 0, passed: new Set(), failed: new Set() };
  if (!existsSync(reportsDir)) return summary;
  for (const file of readdirSync(reportsDir).filter(name => /^TEST-.*\.xml$/.test(name))) {
    const xml = readFileSync(join(reportsDir, file), "utf8");
    const suite = xml.match(/<testsuite\b[^>]*>/)?.[0] ?? "";
    for (const key of ["tests", "failures", "errors", "skipped"]) {
      summary[key] += Number(suite.match(new RegExp(`\\b${key}="(\\d+)"`))?.[1] ?? 0);
    }
    for (const [, attributes, body] of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const name = attributes.match(/\bname="([^"]+)"/)?.[1];
      const className = attributes.match(/\bclassname="([^"]+)"/)?.[1]?.split(".").at(-1);
      const id = `${className}#${name}`;
      if (body && /<(failure|error|skipped)\b/.test(body)) summary.failed.add(id);
      else summary.passed.add(id);
    }
  }
  return summary;
}

export function parseNodeTestPasses(output) {
  return [...output.matchAll(/^\s*✔ (.+?) \(\d+(?:\.\d+)?ms\)\s*$/gm)].map(([, name]) => `node:${name}`);
}

// Rows like: | DOD-07 | `ClassTest#method`; `#other` | Pass |
export function parseDodMap(mapText) {
  const map = new Map();
  for (const [, id, cell] of mapText.matchAll(/^\|\s*(DOD-\d+)\s*\|([^|]*)\|/gm)) {
    let className = "";
    const refs = [];
    for (const [, ref] of cell.matchAll(/`([^`]+)`/g)) {
      const [owner, method] = ref.split("#");
      if (method !== undefined) {
        className = owner || className;
        refs.push(`${className}#${method}`);
      } else refs.push(ref);
    }
    map.set(id, refs);
  }
  return map;
}

export function validateTraceability({ dodCount, mapText, surefire, repoRoot }) {
  const errors = [];
  const map = parseDodMap(mapText);
  const rows = [];
  for (let index = 1; index <= dodCount; index += 1) {
    const id = `DOD-${String(index).padStart(2, "0")}`;
    const refs = map.get(id) ?? [];
    if (!refs.length) { errors.push(`${id} has no mapped test`); rows.push({ id, refs, status: "missing" }); continue; }
    const problems = [];
    for (const ref of refs) {
      if (ref.includes("#")) {
        if (surefire.failed.has(ref)) problems.push(`${ref} failed`);
        else if (!surefire.passed.has(ref)) problems.push(`${ref} did not run`);
      } else if (/[\\/]/.test(ref) && /\.\w+$/.test(ref)) {
        if (!existsSync(join(repoRoot, ref))) problems.push(`${ref} does not exist`);
      } else if (/^[A-Z]\w*Test$/.test(ref)) {
        // A whole test class: it must have run, and none of its tests may fail.
        const prefix = `${ref}#`;
        if ([...surefire.failed].some(id => id.startsWith(prefix))) problems.push(`${ref} has failing tests`);
        else if (![...surefire.passed].some(id => id.startsWith(prefix))) problems.push(`${ref} did not run`);
      } else if (!surefire.passed.has(`node:${ref}`)) problems.push(`node test '${ref}' did not pass`);
    }
    if (problems.length) errors.push(`${id}: ${problems.join("; ")}`);
    rows.push({ id, refs, status: problems.length ? "fail" : "pass" });
  }
  return { ok: errors.length === 0, errors, rows };
}
