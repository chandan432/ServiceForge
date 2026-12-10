// Step 0 of Phase 1: a language-agnostic file census. The denominator for every later coverage claim.
import { header, isGenerated, isTest, language, lineCount, listAll, listSubject, readText, write } from "./lib/snapshot.mjs";

const subject = listSubject();
const kind = file => isGenerated(file) ? "generated (lock file)" : isTest(file) ? "test" : /(^|\/)(pom\.xml|package\.json|angular\.json|tsconfig[^/]*\.json|\.mvn|mvnw)/.test(file) || /\.(properties)$/.test(file) ? "build/config" : /src\/main\/(java)|\.ts$|\.html$|\.css$/.test(file) ? "production" : "other";
const rows = subject.map(file => {
  let lines = 0;
  try { lines = lineCount(file); } catch { /* binary */ }
  return { file, language: language(file), kind: kind(file), lines };
});

const byKey = (key) => {
  const map = new Map();
  for (const row of rows) { const k = `${row[key[0]]}|${row[key[1]] ?? ""}`; const v = map.get(k) ?? { files: 0, lines: 0 }; v.files++; v.lines += row.lines; map.set(k, v); }
  return map;
};
const table = byKey(["language", "kind"]);
const outside = listAll().filter(file => !subject.includes(file));
const outsideBy = {};
for (const file of outside) { const top = file.split("/")[0]; outsideBy[top] = (outsideBy[top] ?? 0) + 1; }

let md = header("Source inventory (raw)", "scripts/re/census.mjs");
md += `Scope: \`backend/\`, \`frontend/\`, \`dispatcher-mcp/\` at the frozen checkpoint. ${subject.length} files, ${rows.reduce((s, r) => s + r.lines, 0)} lines.\n\n`;
md += "## By language and kind\n\n| Language | Kind | Files | Lines |\n|---|---|---|---|\n";
for (const [k, v] of [...table.entries()].sort()) { const [l, kd] = k.split("|"); md += `| ${l} | ${kd} | ${v.files} | ${v.lines} |\n`; }
const prod = rows.filter(r => r.kind === "production");
md += `\nProduction source (the denominator for coverage and dead-code claims): **${prod.length} files, ${prod.reduce((s, r) => s + r.lines, 0)} lines**. Tests: ${rows.filter(r => r.kind === "test").length} files.\n\n`;
md += "## Every file\n\n| File | Language | Kind | Lines |\n|---|---|---|---|\n";
for (const row of rows.sort((a, b) => a.file.localeCompare(b.file))) md += `| \`${row.file}\` | ${row.language} | ${row.kind} | ${row.lines} |\n`;
md += "\n## Outside the reverse-engineering scope\n\nThese tracked top-level folders are the forward-engineering pipeline, its evidence and tooling. They are **not** legacy source and must not be cited as evidence about the application.\n\n| Folder | Files |\n|---|---|\n";
for (const [folder, count] of Object.entries(outsideBy).sort()) md += `| \`${folder}\` | ${count} |\n`;

write("scan/source-inventory-raw.md", md);
write("scan/source-inventory-raw.json", JSON.stringify({ ref: "legacy-frozen-v1", files: rows, outsideScope: outsideBy }, null, 2) + "\n");
console.log(`census: ${rows.length} files in scope (${prod.length} production, ${rows.filter(r => r.kind === "test").length} test), ${outside.length} outside scope`);
