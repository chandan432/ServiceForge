// The mechanical half of "evidence or it didn't happen". For every `path:Lstart-Lend` (or `path:Lline`) citation in the given
// markdown files, verify the file exists in the frozen checkpoint and the line range is real. Optionally print a seeded random sample
// of cited lines so a human can open ten of them (the kata's self-verification step).
//   node scripts/re/cite-check.mjs <file.md ...> [--sample 10] [--seed 1] [--json]
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exists, lineCount, readText } from "./lib/snapshot.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const v = args[i + 1]; args.splice(i, 2); return v; };
const out = flag("--out", ""); const sample = Number(flag("--sample", 0)); let seed = Number(flag("--seed", 1)); const json = args.includes("--json"); if (json) args.splice(args.indexOf("--json"), 1);
const compact = args.includes("--invalid-only"); if (compact) args.splice(args.indexOf("--invalid-only"), 1);
const rand = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

const CITE = /`?((?:backend|frontend|dispatcher-mcp)\/[\w./@-]+\.[A-Za-z]+(?:::\w+)?):(?:L)?(\d+)(?:-L?(\d+))?`?/g;
const expandDocs = list => list.flatMap(item => { try { if (statSync(item).isDirectory()) return expandDocs(readdirSync(item).map(name => join(item, name)).sort()); } catch { return []; } return /\.md$/.test(item) && !/-raw\.md$/.test(item) ? [item] : []; });
const docs = expandDocs(args);
const results = []; let uncitedFlags = 0, needsEvidence = 0, notFound = 0;
for (const doc of docs) {
  const text = readFileSync(doc, "utf8");
  needsEvidence += (text.match(/NEEDS-EVIDENCE/g) ?? []).length;
  notFound += (text.match(/Not found in source code/g) ?? []).length;
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(CITE)) {
      const file = m[1].split("::")[0], start = Number(m[2]), end = Number(m[3] ?? m[2]);
      let status = "ok", detail = "";
      if (!exists(file)) { status = "MISSING-FILE"; detail = "file is not in the frozen checkpoint"; }
      else { const n = lineCount(file); if (start < 1 || end < start || end > n) { status = "BAD-RANGE"; detail = `file has ${n} lines`; } }
      results.push({ doc, docLine: i + 1, file, start, end, status, detail });
    }
  });
}
const bad = results.filter(r => r.status !== "ok");
if (json) console.log(JSON.stringify({ citations: results.length, invalid: bad.length, needsEvidence, notFound, results: compact ? bad : results }));
else {
  console.log(`cite-check: ${results.length} citation(s) in ${docs.length} document(s); ${bad.length} invalid; ${needsEvidence} NEEDS-EVIDENCE marker(s); ${notFound} 'Not found in source code' statement(s)`);
  for (const r of bad) console.log(`  INVALID ${r.status} ${r.doc}:${r.docLine} cites ${r.file}:${r.start}-${r.end} (${r.detail})`);
  if (sample) {
    const pool = results.filter(r => r.status === "ok"); const picked = [];
    while (picked.length < Math.min(sample, pool.length)) { const r = pool[Math.floor(rand() * pool.length)]; if (!picked.includes(r)) picked.push(r); }
    console.log(`\nSample of ${picked.length} citation(s) to open and verify by hand:`);
    if (out) writeFileSync(out, `# Verification sample\n\nOpen each cited location and confirm the claim beside it. A claim you cannot confirm is rejected. Status: ____ of ${picked.length} confirmed by ______ on ______.\n\n` + picked.map((r, i) => { const lines = readText(r.file).split("\n").slice(r.start - 1, Math.min(r.end, r.start + 3)); return `## ${i + 1}. \`${r.file}:${r.start}-${r.end}\`\n\nCited from \`${r.doc}:${r.docLine}\`. Confirmed: [ ]\n\n\`\`\`\n${lines.map((l, k) => `${String(r.start + k).padStart(4)}| ${l}`).join("\n")}\n\`\`\`\n`; }).join("\n"));
    for (const r of picked) { const lines = readText(r.file).split("\n").slice(r.start - 1, Math.min(r.end, r.start + 3)); console.log(`\n- ${r.doc}:${r.docLine} -> ${r.file}:${r.start}-${r.end}\n${lines.map((l, i) => `    ${String(r.start + i).padStart(4)}| ${l}`).join("\n")}`); }
  }
}
process.exit(bad.length ? 1 : 0);
