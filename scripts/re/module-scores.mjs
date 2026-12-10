// E2 Step 2, deterministic half: the routing denominator and the four mechanically derivable dimensions of the six-dimension score.
// A "module" is each distinct declared package or folder that holds at least one production type in the code graph.
// Framework gap and NFR criticality are NOT derivable: they stay null here and the planner fills them from target-architecture §4 and §6.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { OUT, header, lineCount, readText, write } from "./lib/snapshot.mjs";

const graph = JSON.parse(readFileSync(join(OUT, "analyse/code-graph-raw.json"), "utf8"));
const coverage = JSON.parse(readFileSync(join(OUT, "analyse/coverage-map-raw.json"), "utf8"));
const security = JSON.parse(readFileSync(join(OUT, "scan/cve-sast-secrets-report-raw.json"), "utf8"));

const TYPE_KINDS = new Set(["class", "record", "interface", "enum"]);
const typeNodes = graph.nodes.filter(n => TYPE_KINDS.has(n.kind));
const modules = [...new Set(typeNodes.map(n => n.package))].sort();
const filesOf = Object.fromEntries(modules.map(m => [m, [...new Set(typeNodes.filter(n => n.package === m).map(n => n.file))].sort()]));
const moduleOfFile = Object.fromEntries(Object.entries(filesOf).flatMap(([m, fs]) => fs.map(f => [f, m])));
const nodeModule = id => { const n = graph.nodes.find(x => x.id === id) ?? graph.nodes.find(x => x.id === id.split("#")[0]); return n ? moduleOfFile[n.file] ?? null : null; };

// Coupling: edges that cross a module boundary, counted per module (in plus out), percentile-bucketed to 1-5 within this run.
const fanIn = Object.fromEntries(modules.map(m => [m, 0])), fanOut = { ...fanIn };
for (const e of graph.edges) {
  if (e.kind === "import") continue;
  const a = nodeModule(e.from), b = nodeModule(e.to);
  if (a && b && a !== b) { fanOut[a]++; fanIn[b]++; }
}
const bucketByPercentile = (values) => {
  const n = values.length;
  return values.map(v => n === 1 ? 1 : Math.min(5, 1 + Math.floor((values.filter(x => x < v).length / (n - 1)) * 5)));
};
const fan = modules.map(m => fanIn[m] + fanOut[m]);
const couplingScores = bucketByPercentile(fan);

// Test coverage today: one minus (files with a referencing test over files), bucketed 1-5 (5 = least covered).
const testedFiles = new Set(coverage.rows.filter(r => r.tests.length).map(r => r.file));
const coverageRatio = modules.map(m => filesOf[m].filter(f => testedFiles.has(f)).length / filesOf[m].length);
const coverageScores = coverageRatio.map(r => Math.min(5, 1 + Math.floor((1 - r) * 5)));

// Behavioural complexity proxy: lines plus branch density from the frozen sources. The planner must confirm or override and say which.
const BRANCH = /\b(if|else\s+if|for|while|case|catch|switch)\b|&&|\|\||\?\s|\?\?/g;
const proxy = modules.map(m => {
  let lines = 0, branches = 0;
  for (const f of filesOf[m]) { const text = readText(f); lines += lineCount(f); branches += (text.match(BRANCH) ?? []).length; }
  return { lines, branches, density: lines ? +(branches / lines * 100).toFixed(1) : 0, proxy: +(branches + lines / 20).toFixed(1) };
});
const complexityScores = bucketByPercentile(proxy.map(p => p.proxy));

// Compliance sensitivity: 5 if any module file appears in a PII finding or in the compliance map's citations, else 1.
const piiFiles = new Set(security.findings.filter(f => f.kind === "PII").map(f => f.at.split(":")[0]));
const complianceMap = join(OUT, "scan/compliance-map.md");
const mapFiles = existsSync(complianceMap) ? [...readFileSync(complianceMap, "utf8").matchAll(/((?:backend|frontend|dispatcher-mcp)\/[\w./@-]+\.[A-Za-z]+):\d+/g)].map(m => m[1]) : [];
for (const f of mapFiles) piiFiles.add(f);
const complianceScores = modules.map(m => filesOf[m].some(f => piiFiles.has(f)) ? 5 : 1);

const rows = modules.map((m, i) => ({
  module: m, files: filesOf[m], types: typeNodes.filter(n => n.package === m).length, lines: proxy[i].lines, fanIn: fanIn[m], fanOut: fanOut[m],
  coupling: couplingScores[i], testCoverage: coverageScores[i], testedFileRatio: +coverageRatio[i].toFixed(2),
  complexity: complexityScores[i], complexityProxy: proxy[i], compliance: complianceScores[i],
  piiFiles: filesOf[m].filter(f => piiFiles.has(f)), frameworkGap: null, nfrCriticality: null
}));

let md = header("Module scores (raw): routing denominator and four derived dimensions", "scripts/re/module-scores.mjs");
md += `${modules.length} modules (each declared package or folder with at least one production type). **This list is the routing denominator**: every module must appear exactly once in \`complexity-routing-table.md\`. Scores are 1 to 5; higher means harder or riskier to convert. The compliance map ${existsSync(complianceMap) ? "was" : "was not yet"} available when this ran.\n\n`;
md += "| Module | Files | Types | Lines | Fan-in | Fan-out | Coupling | Test coverage | Behavioural complexity | Compliance | Framework gap | NFR criticality |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n";
for (const r of rows) md += `| \`${r.module}\` | ${r.files.length} | ${r.types} | ${r.lines} | ${r.fanIn} | ${r.fanOut} | ${r.coupling} | ${r.testCoverage} (${Math.round(r.testedFileRatio * 100)}% of files referenced by tests) | ${r.complexity} (proxy ${r.complexityProxy.proxy}: ${r.complexityProxy.branches} branches, ${r.complexityProxy.density}/100 lines) | ${r.compliance}${r.piiFiles.length ? ` (${r.piiFiles.map(f => `\`${f.split("/").pop()}\``).join(", ")})` : ""} | null (planner) | null (planner) |\n`;
md += "\n## How each dimension is derived\n\n- **Coupling:** cross-module edges (calls, DI, instantiation, HTTP, template; imports excluded) in plus out, percentile-bucketed to 1-5 within this run, from `analyse/code-graph-raw.json`.\n- **Test coverage:** `1 - (files referenced by a test / files)`, bucketed to 1-5, from `analyse/coverage-map-raw.json` (a name-match approximation, not a coverage run).\n- **Behavioural complexity:** a proxy, `branches + lines / 20`, percentile-bucketed. The planner must confirm or override it and say which.\n- **Compliance sensitivity:** 5 if any module file is in a PII finding of `scan/cve-sast-secrets-report-raw.json` or is cited by `scan/compliance-map.md`, else 1.\n- **Framework gap and NFR criticality:** not derivable. The planner fills both from `target-architecture.md` §4 and §6.\n";
write("target/module-scores-raw.md", md);
write("target/module-scores-raw.json", JSON.stringify({ ref: graph.ref, modules: rows }, null, 1) + "\n");
console.log(`module-scores: ${modules.length} modules\n${rows.map(r => `  ${r.module} (files ${r.files.length}, coupling ${r.coupling}, coverage ${r.testCoverage}, complexity ${r.complexity}, compliance ${r.compliance})`).join("\n")}`);
