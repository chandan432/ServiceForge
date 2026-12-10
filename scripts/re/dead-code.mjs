// Step 0 of Phase 2: dead-code candidates by reachability from real entry points, then the four false-positive checks.
// Nothing is deleted or excluded here: the output is a list of candidates for the analysis agent to verify and for a human to sign.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT, header, isTest, listSubject, readText, write } from "./lib/snapshot.mjs";

const g = JSON.parse(readFileSync(join(OUT, "analyse/code-graph-raw.json"), "utf8"));
const nodes = new Map(g.nodes.map(n => [n.id, n]));
const out = new Map(); for (const e of g.edges) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e); }
const typeOf = id => id.split("#")[0];
const reached = new Set();
const queue = g.entryPoints.map(e => e.id);
const reach = id => { if (!reached.has(id)) { reached.add(id); queue.push(id); } };
while (queue.length) {
  const id = queue.shift(); reached.add(id);
  for (const e of out.get(id) ?? []) reach(e.to);
  if (!id.includes("#") && !id.startsWith("file:")) for (const n of g.nodes) if (n.id.startsWith(`${id}#<init>`)) reach(n.id);       // a reached type runs its constructors
  if (id.includes("#") && !id.startsWith("mcp:")) reach(typeOf(id));                                                                    // a reached method reaches its type
}
for (const e of g.entryPoints) if (e.kind === "exception-handler") reach(typeOf(e.id));

const testText = listSubject().filter(isTest).map(f => ({ f, t: readText(f) }));
const ambiguousNames = new Set(g.edges.filter(e => e.confidence === "AMBIGUOUS").map(e => e.to));
const props = readText("backend/src/main/resources/application.properties");
const serialised = new Set(g.nodes.filter(n => /\/(dto|model)\//.test(n.file) || /\/models\//.test(n.file)).map(n => n.id));

const candidates = [];
for (const n of g.nodes) {
  if (reached.has(n.id) || n.kind === "module" || n.kind.startsWith("mcp-")) continue;
  if (n.kind === "constructor" && reached.has(typeOf(n.id))) continue;
  const simple = n.id.split(/[#.:]/).filter(Boolean).pop().replace(/\/\d+$/, "");
  const typeName = typeOf(n.id).split(/[.:]/).pop();
  const checks = {
    dynamicDispatch: ambiguousNames.has(n.id) ? "FALSE-POSITIVE: target of an AMBIGUOUS edge (an unresolved lambda call may reach it)" : "clear",
    configDriven: (n.annotations ?? []).some(a => /Service|Component|Configuration|Bean|RestController|Controller|ExceptionHandler|Scheduled|EventListener|Injectable|NgModule/.test(a)) ? "FALSE-POSITIVE: framework-managed annotation" : serialised.has(typeOf(n.id)) && n.kind !== "class" && n.kind !== "record" ? "FALSE-POSITIVE: member of a serialised DTO or model (called by Jackson or Angular binding)" : props.includes(typeName) ? "FALSE-POSITIVE: named in application.properties" : "clear",
    testOnly: testText.filter(({ t }) => new RegExp(`\\b${simple.replace(/[<>]/g, "")}\\s*\\(|\\.${simple.replace(/[<>]/g, "")}\\b`).test(t)).map(x => x.f).slice(0, 2),
    externalCaller: n.kind === "method" && /controller|index\.ts/.test(n.file) ? "FALSE-POSITIVE: public endpoint or tool surface, callable from outside the repository" : "clear"
  };
  const falsePositive = Object.values(checks).some(v => typeof v === "string" && v.startsWith("FALSE-POSITIVE"));
  const testOnly = checks.testOnly.length > 0;
  candidates.push({ id: n.id, kind: n.kind, at: `${n.file}:${n.start}`, classification: (n.annotations ?? []).includes("Deprecated") ? "deprecated" : "unreachable", checks,
    verdict: falsePositive ? "FALSE-POSITIVE" : testOnly ? "TEST-ONLY (production-unreachable; reachable only from the test suite)" : "CANDIDATE" });
}
const by = v => candidates.filter(c => c.verdict.startsWith(v));
let md = header("Dead-code candidates (raw)", "scripts/re/dead-code.mjs");
md += `Reachability: ${reached.size} of ${g.nodes.length} graph nodes are reachable from ${g.entryPoints.length} entry points (${g.entryPoints.map(e => e.kind).filter((k, i, a) => a.indexOf(k) === i).join(", ")}). **${candidates.length} unreached nodes**: ${by("CANDIDATE").length} candidates, ${by("TEST-ONLY").length} test-only, ${by("FALSE-POSITIVE").length} false positives (published, not hidden). Nothing is excluded or deleted by this tool.\n\n`;
md += "| Node | Kind | Evidence | Verdict | Dynamic dispatch | Config-driven | Test-only refs | External caller |\n|---|---|---|---|---|---|---|---|\n";
for (const c of candidates.sort((a, b) => a.verdict.localeCompare(b.verdict) || a.id.localeCompare(b.id))) md += `| \`${c.id}\` | ${c.kind} | \`${c.at}\` | **${c.verdict}** | ${c.checks.dynamicDispatch} | ${c.checks.configDriven} | ${c.checks.testOnly.join(", ") || "none"} | ${c.checks.externalCaller} |\n`;
write("analyse/dead-code-candidates-raw.md", md);
write("analyse/dead-code-candidates-raw.json", JSON.stringify({ reached: reached.size, total: g.nodes.length, candidates }, null, 1) + "\n");
console.log(`dead-code: ${reached.size}/${g.nodes.length} reachable; ${candidates.length} unreached -> ${by("CANDIDATE").length} candidate, ${by("TEST-ONLY").length} test-only, ${by("FALSE-POSITIVE").length} false-positive`);
