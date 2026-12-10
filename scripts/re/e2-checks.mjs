// E2 mechanical checks: counting, not judgement. Steps 2 and 3 are checked by these scripts instead of a validator, and Step 1's three
// coverage checks are fed to the design-validator.   node scripts/re/e2-checks.mjs plan|stories|architecture [--json]
// Exit 1 on blocking failures. Tables are parsed tolerantly (markdown pipe tables, backticks and bold stripped).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT } from "./lib/snapshot.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const asJson = rest.includes("--json");
const p = relative => join(OUT, relative);
const read = relative => (existsSync(p(relative)) ? readFileSync(p(relative), "utf8") : null);
const strip = s => s.replace(/[`*]/g, "").trim();
const cells = line => line.trim().replace(/^\||\|\s*$/g, "").split("|").map(strip);
const blank = v => v === undefined || /^(|-|—|–|n\/a|tbd|null|\?)$/i.test(v.trim());

export function parseTables(text) {
  const lines = text.split("\n"), out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].trim().startsWith("|") && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const header = cells(lines[i]); const rows = []; let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith("|")) { rows.push(cells(lines[j])); j++; }
      out.push({ header, rows, line: i + 1 }); i = j - 1;
    }
  }
  return out;
}
const col = (table, re) => table.header.findIndex(h => re.test(h));
const findTable = (text, ...res) => parseTables(text).find(t => res.every(re => col(t, re) >= 0));
export function section(text, number) {
  const m = new RegExp(`^##\\s*${number}\\b[^\\n]*\\n`, "m").exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^##\s/m);
  return next < 0 ? rest : rest.slice(0, next);
}
const acIds = text => [...new Set([...text.matchAll(/\bAC-\d+\.\d+\b/g)].map(m => m[0]))];
const featureNumbers = text => [...new Set([...acIds(text).map(a => a.match(/AC-(\d+)\./)[1]), ...[...text.matchAll(/^#{1,5}\s*(?:Feature\s+|F-?)(\d+)\b/gim)].map(m => m[1])])];
const featureId = cell => (cell.match(/(?:Feature\s+|F-?)?(\d+)/i) ?? [])[1];
const slug = module => module.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const failures = [], notes = [];
const fail = msg => failures.push(msg);
const note = msg => notes.push(msg);
const need = (relative) => { const t = read(relative); if (t === null) fail(`missing input: modernization/${relative}`); return t; };

const MODES = [/^automated transform/i, /^rewrite with compliance review/i, /^rewrite/i, /^strangler/i, /^lift[- ]and[- ]shift/i, /^exclude/i];

function modules() {
  const raw = need("target/module-scores-raw.json");
  return raw ? JSON.parse(raw).modules.map(m => m.module) : [];
}

function checkPlan() {
  const denominator = modules();
  const routing = need("target/complexity-routing-table.md");
  if (routing) {
    const table = findTable(routing, /^module$/i, /^mode$/i);
    if (!table) fail("complexity-routing-table.md: no routing table with 'Module' and 'Mode' columns");
    else {
      const m = col(table, /^module$/i), mode = col(table, /^mode$/i), why = col(table, /reason/i);
      const dims = ["coupling", "coverage", "complexity", "compliance", "framework", "nfr"].map(d => [d, col(table, new RegExp(d, "i"))]);
      for (const [d, i] of dims) if (i < 0) fail(`routing table has no '${d}' dimension column`);
      const seen = new Map();
      for (const row of table.rows) {
        const id = row[m];
        seen.set(id, (seen.get(id) ?? 0) + 1);
        for (const [d, i] of dims) if (i >= 0 && (blank(row[i]) || !/[1-5]/.test(row[i]))) fail(`module ${id}: dimension '${d}' is blank or not a 1-5 score ("${row[i] ?? ""}")`);
        if (blank(row[mode]) || !MODES.some(re => re.test(row[mode]))) fail(`module ${id}: mode "${row[mode] ?? ""}" is not one of the six modes`);
        if (why >= 0 && blank(row[why])) fail(`module ${id}: no reasoning published`);
      }
      for (const d of denominator) if (!seen.has(d)) fail(`module ${d} is not routed (denominator has ${denominator.length})`);
      for (const [id, n] of seen) { if (n > 1) fail(`module ${id} is routed ${n} times (must be exactly once)`); if (!denominator.includes(id)) fail(`routing table row '${id}' is not a module of the denominator`); }
      note(`routing: ${seen.size} rows for ${denominator.length} modules`);
    }
    const bridge = findTable(routing, /^feature/i, /module/i);
    const catalog = need("specify/functional-requirements.md");
    if (!bridge) fail("complexity-routing-table.md: no 'Feature to module map' table (columns Feature and Module(s))");
    else if (catalog) {
      const fi = col(bridge, /^feature/i), mi = col(bridge, /module/i);
      const mapped = new Map(bridge.rows.map(r => [featureId(r[fi]), r[mi] ?? ""]));
      for (const f of featureNumbers(catalog)) {
        const target = mapped.get(f);
        if (target === undefined) fail(`feature ${f} of functional-requirements.md maps to no module`);
        else if (!denominator.some(d => target.includes(d))) fail(`feature ${f} maps to '${target}', which names no module of the denominator`);
      }
      note(`feature-to-module: ${featureNumbers(catalog).length} features checked`);
    }
  }
  const backlog = need("target/task-backlog.md");
  if (backlog) {
    const table = findTable(backlog, /^id$/i);
    if (!table) fail("task-backlog.md: no table with an 'Id' column");
    else {
      let n = 0;
      for (const row of table.rows) {
        if (!/^T-?\d+/i.test(row[0] ?? "")) continue;
        n++;
        const text = row.join(" | ");
        if (!/\b(T-)?AC-\d+(\.\d+)?\b/.test(text)) fail(`task ${row[0]}: no acceptance-criterion id`);
        if (!/(?:backend|frontend|dispatcher-mcp)\/[\w./-]+:\d+|modernization\/[\w./-]+\.md|\b[\w-]+\.md\b|\]\(/.test(text)) fail(`task ${row[0]}: no evidence link`);
      }
      if (!n) fail("task-backlog.md: no task rows (ids like T-01)");
      note(`backlog: ${n} tasks checked`);
    }
  }
}

function checkStories() {
  const catalog = need("specify/functional-requirements.md");
  const stories = need("target/feature-stories.md");
  const e1 = catalog ? new Set(acIds(catalog)) : new Set();
  if (stories) {
    const used = acIds(stories);
    const defined = new Set([...stories.matchAll(/\bT-AC-\d+\b/g)].map(m => m[0]));
    for (const id of used) if (!e1.has(id)) fail(`feature-stories.md cites ${id}, which is not in E1 functional-requirements.md (fabricated AC id)`);
    note(`stories: ${used.length} E1 AC ids used, ${defined.size} target-only (T-AC-) ids`);
  }
  const scenarioDir = p("target/behavioral-test-scenarios");
  const files = existsSync(scenarioDir) ? readdirSync(scenarioDir).filter(f => f.endsWith(".md")) : [];
  if (!files.length) fail("target/behavioral-test-scenarios/ has no scenario files");
  const covered = new Set(files.flatMap(f => acIds(readFileSync(join(scenarioDir, f), "utf8"))));
  const features = catalog ? featureNumbers(catalog) : [];
  if (files.length === 1 && features.length > 1) fail("a single combined scenario file breaks the coverage check: write one file per capability");
  const targetAcs = new Set([...e1, ...(stories ? acIds(stories) : [])]);
  const uncovered = [...targetAcs].filter(a => !covered.has(a)).sort();
  const covPct = targetAcs.size ? Math.round(((targetAcs.size - uncovered.length) / targetAcs.size) * 100) : 0;
  note(`AC coverage: ${targetAcs.size - uncovered.length}/${targetAcs.size} (${covPct}%) covered by ${files.length} scenario file(s); non-blocking`);
  if (uncovered.length) note(`UNCOVERED acceptance criteria (list them all in ac-coverage-check.md): ${uncovered.join(", ")}`);
  const routed = (() => { const r = read("target/complexity-routing-table.md"); const t = r && findTable(r, /^module$/i, /^mode$/i); return t ? t.rows.map(x => x[col(t, /^module$/i)]).filter(Boolean) : modules(); })();
  const lldDir = p("target/lld-specs");
  const llds = new Set(existsSync(lldDir) ? readdirSync(lldDir).filter(f => f.endsWith(".md")).map(f => f.replace(/\.md$/, "")) : []);
  for (const m of routed) if (!llds.has(slug(m))) fail(`no low-level design for routed module ${m} (expected target/lld-specs/${slug(m)}.md)`);
  for (const l of llds) if (!routed.some(m => slug(m) === l)) note(`lld-specs/${l}.md matches no routed module`);
  note(`lld: ${routed.filter(m => llds.has(slug(m))).length}/${routed.length} routed modules have a low-level design`);
  return { uncovered };
}

function checkArchitecture() {
  const arch = need("target/target-architecture.md");
  const c4 = need("target/c4-target-state.md");
  const adr = need("target/adr-log.md");
  const nfr = need("scan/nfr-baseline.md");
  const compliance = need("scan/compliance-map.md");
  const catalog = need("specify/functional-requirements.md");
  if (!arch) return;
  for (let n = 1; n <= 9; n++) if (section(arch, n) === null) fail(`target-architecture.md has no '## ${n}.' section`);

  // 1. every NFR of the baseline appears in section 6, markers intact
  const s6 = section(arch, 6) ?? "";
  if (nfr) {
    const ids = [...new Set([...nfr.matchAll(/\bNFR-\d+\b/g)].map(m => m[0]))];
    const rowsOf = (text) => text.split("\n").filter(l => l.trim().startsWith("|"));
    let entries = ids.map(id => ({ id, line: rowsOf(nfr).find(l => l.includes(id)) ?? nfr.split("\n").find(l => l.includes(id)) ?? "" }));
    if (!entries.length) { const t = parseTables(nfr)[0]; entries = (t?.rows ?? []).filter(r => r[0] && !/^-+$/.test(r[0])).map(r => ({ id: r[0], line: r.join(" | ") })); note("nfr-baseline.md has no NFR-nn ids; falling back to first-column table entries"); }
    if (!entries.length) fail("scan/nfr-baseline.md has no identifiable entries (expected NFR-nn ids)");
    for (const e of entries) {
      const row = s6.split("\n").filter(l => l.includes(e.id));
      if (!row.length) fail(`NFR ${e.id} is missing from §6 NFR Budgets`);
      else if (/NEEDS-EVIDENCE/.test(e.line) && !row.some(l => /NEEDS-EVIDENCE/.test(l))) fail(`NFR ${e.id} is NEEDS-EVIDENCE in the baseline but its marker is lost in §6`);
      else if (/NEEDS-EVIDENCE/.test(e.line) && row.some(l => /\b\d+(\.\d+)?\s*(ms|s|sec|seconds|rps|req\/s|tps|%|qps)\b/i.test(l.replace(/NEEDS-EVIDENCE/g, "")) && !/relative|no (slower|worse)|legacy|baseline/i.test(l))) fail(`NFR ${e.id}: §6 appears to state a concrete number where the baseline says NEEDS-EVIDENCE`);
    }
    note(`NFR coverage: ${entries.length} baseline entries checked against §6`);
  }
  // 2. every PII flow in the compliance map has an isolation design in section 7
  const s7 = section(arch, 7) ?? "";
  if (compliance) {
    const flows = [...new Set([...compliance.matchAll(/\b(?:PII|FLOW|CF)-\d+\b/g)].map(m => m[0]))];
    if (!flows.length) note("compliance-map.md has no PII-nn/FLOW-nn ids; the map may be empty or unnumbered");
    for (const f of flows) {
      const lines = s7.split("\n").filter(l => l.includes(f));
      if (!lines.length) fail(`compliance flow ${f} is missing from §7`);
      else if (!lines.some(l => /isolat/i.test(l))) fail(`compliance flow ${f}: §7 names it but states no isolation design`);
    }
    note(`compliance: ${flows.length} flows checked against §7`);
  }
  // 3. every feature of the catalog is addressed (section 9 coverage table)
  const s9 = section(arch, 9) ?? "";
  if (catalog) {
    const features = featureNumbers(catalog);
    for (const f of features) if (!new RegExp(`(?:Feature\\s+|F-?)${f}\\b`, "i").test(s9)) fail(`feature ${f} of the catalog is not in the §9 feature coverage table`);
    note(`feature coverage: ${features.length} catalog features checked against §9`);
  }
  // 4. names agree across the architecture, the C4 views and the ADR log
  if (adr && c4) {
    const names = new Set();
    for (const m of adr.matchAll(/^\W*Affects\W*:?\s*(.+)$/gim)) for (const n of m[1].split(",").map(strip).filter(Boolean)) names.add(n);
    if (!names.size) fail("adr-log.md: no 'Affects:' lines naming components");
    const s4 = section(arch, 4) ?? "";
    for (const n of names) {
      if (!s4.includes(n)) fail(`ADR names '${n}', which is not in target-architecture.md §4`);
      if (!c4.includes(n)) fail(`ADR names '${n}', which is not in c4-target-state.md`);
    }
    note(`naming: ${names.size} ADR-affected components checked against §4 and the C4 file`);
  }
  if (adr && !/^##\s*ADR-\d+/m.test(adr)) fail("adr-log.md has no '## ADR-nnn' records");
  if (c4) for (const level of ["Level 1", "Level 2", "Level 3"]) if (!new RegExp(`^##\\s*${level}`, "m").test(c4)) fail(`c4-target-state.md has no '${level}' section`);
  const gl = read("target/guardrails.md");
  if (!gl) fail("missing input: modernization/target/guardrails.md");
  else if (!/guideline/i.test(gl)) note("guardrails.md does not mention enterprise guidelines");
}

const commands = { plan: checkPlan, stories: checkStories, architecture: checkArchitecture };
if (!commands[cmd]) { console.error("usage: e2-checks.mjs plan|stories|architecture [--json]"); process.exit(2); }
const extra = commands[cmd]() ?? {};
if (asJson) console.log(JSON.stringify({ check: cmd, ok: !failures.length, blocking: failures, notes, ...extra }, null, 1));
else {
  console.log(`e2-checks ${cmd}: ${failures.length ? `${failures.length} BLOCKING failure(s)` : "ok"}`);
  for (const n of notes) console.log(`  note: ${n}`);
  for (const f of failures) console.log(`  FAIL: ${f}`);
}
process.exit(failures.length ? 1 : 0);
