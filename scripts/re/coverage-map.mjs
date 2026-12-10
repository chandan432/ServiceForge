// Test coverage as seen from the graph, not self-reported: which production types and methods do the test sources actually reference?
// This is a name-match approximation over test source text (no coverage run). It is labelled as such wherever it is used.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT, header, isTest, listSubject, readText, write } from "./lib/snapshot.mjs";

const g = JSON.parse(readFileSync(join(OUT, "analyse/code-graph-raw.json"), "utf8"));
const tests = listSubject().filter(isTest).map(file => ({ file, text: readText(file) }));
const types = g.nodes.filter(n => ["class", "record", "interface", "enum"].includes(n.kind));
const methods = g.nodes.filter(n => n.kind === "method");
const simple = id => id.split(/[.:]/).pop();
const methodName = id => id.split("#")[1].replace(/\/\d+$/, "");

const rows = types.map(t => {
  const refs = tests.filter(x => new RegExp(`\\b${simple(t.id)}\\b`).test(x.text) || (t.file.endsWith(".ts") && x.text.includes(t.file.split("/").pop().replace(/\.ts$/, ""))));
  const own = methods.filter(m => m.id.startsWith(`${t.id}#`));
  const covered = own.filter(m => refs.some(x => new RegExp(`\\b${methodName(m.id)}\\s*\\(`).test(x.text)));
  return { type: t.id, file: t.file, tests: refs.map(r => r.file), methods: own.length, coveredMethods: covered.length, uncovered: own.filter(m => !covered.includes(m)).map(m => m.id) };
});
const prodFiles = [...new Set(types.map(t => t.file))];
const withTests = prodFiles.filter(f => rows.some(r => r.file === f && r.tests.length));
let md = header("Coverage map (raw)", "scripts/re/coverage-map.mjs");
md += `Method: a type is referenced when a test source mentions its name; a method is referenced when a test source calls an identifier with that name. **This is a name-match approximation from the graph and the test text, not a coverage run**; an agent must say so when it cites this.\n\n`;
md += `Files with at least one referencing test: **${withTests.length} of ${prodFiles.length}** production files containing a type.\n\n`;
md += "| Type | File | Referencing tests | Methods referenced | Unreferenced methods |\n|---|---|---|---|---|\n";
for (const r of rows.sort((a, b) => a.type.localeCompare(b.type))) md += `| \`${r.type}\` | \`${r.file}\` | ${r.tests.length ? r.tests.map(t => `\`${t.split("/").pop()}\``).join(", ") : "none"} | ${r.coveredMethods}/${r.methods} | ${r.uncovered.map(u => `\`${u.split("#")[1]}\``).join(", ") || "-"} |\n`;
write("analyse/coverage-map-raw.md", md);
write("analyse/coverage-map-raw.json", JSON.stringify({ filesWithTests: withTests.length, files: prodFiles.length, rows }, null, 1) + "\n");
console.log(`coverage-map: ${withTests.length}/${prodFiles.length} production files referenced by tests`);
