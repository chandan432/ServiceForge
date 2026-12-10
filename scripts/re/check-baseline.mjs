// Mechanical check for the test baseline: the agent-written regression-baseline.md must snapshot exactly what passes today.
// Every passing test id from baseline.mjs must appear, the totals must match, and no failing test may be listed as a baseline.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT } from "./lib/snapshot.mjs";

const rawFile = join(OUT, "document/test-baseline/regression-baseline-raw.json");
const docFile = join(OUT, "document/test-baseline/regression-baseline.md");
if (!existsSync(rawFile) || !existsSync(docFile)) { console.error("check-baseline: raw baseline or regression-baseline.md is missing"); process.exit(1); }
const raw = JSON.parse(readFileSync(rawFile, "utf8"));
const doc = readFileSync(docFile, "utf8");
const tests = raw.suites.flatMap(suite => suite.tests);
const errors = [];
for (const test of tests.filter(item => item.status === "pass")) if (!doc.includes(test.id)) errors.push(`passing test not in the baseline: ${test.id}`);
for (const test of tests.filter(item => item.status !== "pass")) if (doc.includes(test.id) && !/not (in|part of) the baseline|excluded|failing today/i.test(doc.split("\n").find(line => line.includes(test.id)) ?? "")) errors.push(`non-passing test listed as baseline: ${test.id} (${test.status})`);
if (!new RegExp(`\\b${raw.totals.pass}\\b`).test(doc)) errors.push(`the passing total ${raw.totals.pass} does not appear in the document`);
if (!/Status:\s*(draft|locked)/i.test(doc)) errors.push("no Status line");
if (errors.length) { console.error(`check-baseline: ${errors.length} problem(s)\n- ${errors.slice(0, 10).join("\n- ")}`); process.exit(1); }
console.log(`check-baseline: ${raw.totals.pass} passing tests all present; totals match`);
