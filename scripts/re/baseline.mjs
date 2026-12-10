// Step 0 of Phase 4 (test baseline): run the legacy test suites at the frozen checkpoint and record, per test, what passes TODAY.
// It records; it never fixes or weakens a test. Exit 0 even when some tests fail; exit 1 only if no suite could run at all.
//   node scripts/re/baseline.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { REF, REPO, commit, header, write } from "./lib/snapshot.mjs";

const javaHome = process.env.JAVA_HOME || join(homedir(), ".local/opt/jdk-17.0.21.1+2/Contents/Home");
const env = { ...process.env, JAVA_HOME: javaHome, PATH: [join(javaHome, "bin"), join(homedir(), ".local/opt/apache-maven-3.9.9/bin"), process.env.PATH].join(":") };
const dir = mkdtempSync(join(tmpdir(), "re-baseline-"));
const tree = join(dir, "tree");
const suites = [];
const run = (command, args, cwd, timeout) => spawnSync(command, args, { cwd, env, encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024 });

function parseSurefireDir(reportsDir) {
  const tests = [];
  if (!existsSync(reportsDir)) return tests;
  for (const file of readdirSync(reportsDir).filter(name => /^TEST-.*\.xml$/.test(name))) {
    const xml = readFileSync(join(reportsDir, file), "utf8");
    for (const [, attributes, body] of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const attr = key => attributes.match(new RegExp(`\\b${key}="([^"]*)"`))?.[1] ?? "";
      const skipped = body && /<skipped\b/.test(body);
      const failed = body && /<(failure|error)\b/.test(body);
      tests.push({ suite: "backend", id: `${attr("classname").split(".").pop()}#${attr("name")}`, status: failed ? "fail" : skipped ? "skipped" : "pass", seconds: Number(attr("time")) });
    }
  }
  return tests;
}

try {
  execFileSync("git", ["worktree", "add", "-q", "--detach", tree, REF], { cwd: REPO });
  for (const project of ["frontend", "dispatcher-mcp"]) {
    const modules = join(REPO, project, "node_modules");
    if (existsSync(modules) && !existsSync(join(tree, project, "node_modules"))) symlinkSync(modules, join(tree, project, "node_modules"));
  }

  const backend = run("./mvnw", ["-q", "-B", "test"], join(tree, "backend"), 900000);
  const backendTests = parseSurefireDir(join(tree, "backend", "target", "surefire-reports"));
  suites.push({ name: "backend (JUnit via Maven)", command: "backend/mvnw -q -B test", ran: backendTests.length > 0, exitCode: backend.status, tests: backendTests, note: backendTests.length ? "" : (backend.stderr || backend.stdout || "").slice(-300) });

  const build = existsSync(join(tree, "dispatcher-mcp", "node_modules")) ? run("npm", ["--prefix", "dispatcher-mcp", "run", "build"], tree, 180000) : { status: 1, stderr: "dispatcher-mcp/node_modules is missing; run npm --prefix dispatcher-mcp ci in the main checkout" };
  for (const file of ["dispatcher-mcp/test/feature-4.test.mjs", "frontend/test/feature-2-screen.test.cjs"]) {
    if (file.startsWith("dispatcher-mcp/") && build.status !== 0) { suites.push({ name: file, command: `node --test ${file}`, ran: false, exitCode: build.status, tests: [], note: `MCP build failed: ${(build.stderr || "").slice(-200)}` }); continue; }
    const result = run(process.execPath, ["--test", "--test-reporter=spec", file], tree, 180000);
    const out = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    const tests = [...out.matchAll(/^\s*([✔✖﹣])\s+(.+?)\s+\((\d+(?:\.\d+)?)ms\)\s*$/gm)].map(([, mark, name, ms]) => ({ suite: file, id: name, status: mark === "✔" ? "pass" : mark === "✖" ? "fail" : "skipped", seconds: Number(ms) / 1000 }));
    suites.push({ name: file, command: `node --test ${file}`, ran: tests.length > 0, exitCode: result.status, tests, note: tests.length ? "" : out.slice(-300) });
  }
} finally {
  try { execFileSync("git", ["worktree", "remove", "--force", tree], { cwd: REPO, stdio: "ignore" }); } catch { /* already gone */ }
  rmSync(dir, { recursive: true, force: true });
  try { execFileSync("git", ["worktree", "prune"], { cwd: REPO, stdio: "ignore" }); } catch { /* ignore */ }
}

const all = suites.flatMap(s => s.tests.map(t => ({ ...t, suite: s.name })));
const count = status => all.filter(t => t.status === status).length;
const totals = { tests: all.length, pass: count("pass"), fail: count("fail"), skipped: count("skipped") };
let md = header("Regression baseline (raw)", "scripts/re/baseline.mjs");
md += `Suites were run in a throw-away worktree at \`${REF}\` (commit ${commit()}). This records what passes **today**; it does not fix or weaken anything. Only tests marked pass belong in the locked \`regression-baseline.md\`.\n\n`;
md += `**Totals: ${totals.tests} tests, ${totals.pass} pass, ${totals.fail} fail, ${totals.skipped} skipped.**\n\n| Suite | Command | Ran | Exit | Pass | Fail | Skipped |\n|---|---|---|---|---|---|---|\n`;
for (const s of suites) md += `| ${s.name} | \`${s.command}\` | ${s.ran ? "yes" : "NO"} | ${s.exitCode} | ${s.tests.filter(t => t.status === "pass").length} | ${s.tests.filter(t => t.status === "fail").length} | ${s.tests.filter(t => t.status === "skipped").length} |\n`;
for (const s of suites.filter(x => !x.ran)) md += `\nSuite \`${s.name}\` did not run: ${String(s.note).replace(/\s+/g, " ").trim()}\n`;
md += "\n## Every test\n\n| Suite | Test | Status | Seconds |\n|---|---|---|---|\n";
for (const t of all.sort((a, b) => a.suite.localeCompare(b.suite) || a.id.localeCompare(b.id))) md += `| ${t.suite} | \`${t.id}\` | ${t.status} | ${t.seconds.toFixed(3)} |\n`;
write("document/test-baseline/regression-baseline-raw.md", md);
write("document/test-baseline/regression-baseline-raw.json", JSON.stringify({ ref: REF, commit: commit(), totals, suites: suites.map(s => ({ ...s, tests: s.tests })) }, null, 1) + "\n");
console.log(`baseline: ${totals.tests} tests, ${totals.pass} pass, ${totals.fail} fail, ${totals.skipped} skipped across ${suites.filter(s => s.ran).length}/${suites.length} suites`);
process.exit(suites.some(s => s.ran) ? 0 : 1);
