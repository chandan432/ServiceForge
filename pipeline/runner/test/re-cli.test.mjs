// The interactive command-line path (scripts/re/*.mjs) against the same core the runner uses. No model, no network.
//   node --test pipeline/runner/test/re-cli.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as core from "../../../scripts/re/lib/core.mjs";
import * as runner from "../lib/re-stages.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const scratch = t => { const dir = mkdtempSync(join(tmpdir(), "re-cli-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const write = (path, text) => { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, text); };
const cli = (dir, script, args = [], input) => spawnSync(process.execPath, [join(root, "scripts/re", script), ...args], { cwd: dir, encoding: "utf8", input });
const ALL = { "source-code-accuracy": 96, "format-compliance": 96, "completeness": 96, "diagram-quality": 96 };
const result = (dimensions, findings = [], claimed = 99) => `reviewed everything\nRESULT: ${JSON.stringify({ score: claimed, verdict: "APPROVED", dimensions, critical: {}, findings })}`;

test("the runner and the interactive tools run the very same gate code, not two copies", () => {
  for (const name of ["RUBRICS", "gateDecision", "parseVerdict", "isStagnant", "requiredFixes", "requiredHeadings", "expand", "appendStatus"]) assert.equal(runner[name], core[name], name);
});

test("gate.mjs recomputes the score and returns the next action as an exit code", t => {
  const dir = scratch(t);
  const run = (report, extra = []) => cli(dir, "gate.mjs", ["--rubric", "e1", "--report", "-", ...extra], report);
  const approved = run(result(ALL));
  assert.equal(approved.status, 0); assert.match(approved.stdout, /next action: approved/);
  const lied = run(result({ ...ALL, "source-code-accuracy": 60 }, [], 99));
  assert.equal(lied.status, 10); assert.match(lied.stdout, /score 83\.4 recomputed from the dimensions \(validator claimed 99\)/);
  const invented = run(result({ ...ALL, "source-code-accuracy": 100, "format-compliance": 100, "completeness": 100, "diagram-quality": 100 }, [{ id: "F-1", tag: "INVENTED", severity: "critical", fixable: "agent", artifact: "a.md", claim: "a screen", evidence: "no match" }]));
  assert.equal(invented.status, 10); assert.match(invented.stdout, /reject at any score/); assert.match(invented.stdout, /F-1 INVENTED critical\] a\.md: a screen/);
  assert.equal(run(result({ ...ALL, "completeness": 92 }, [{ id: "F-9", tag: "MISSING", severity: "critical", fixable: "human", claim: "scope call" }])).status, 11);
  const flat = { "source-code-accuracy": 91, "format-compliance": 91, "completeness": 91, "diagram-quality": 91 };
  assert.equal(run(result(flat), ["--history", "80,91,91,90"]).status, 12, "three flat rounds are stagnant");
  assert.equal(run(result({ ...ALL, "completeness": 92, "format-compliance": 92 }), ["--history", "80,91,91,90"]).status, 10, "a round that beats the best is not stagnant");
  assert.equal(run(result({ ...ALL, "completeness": 92, "format-compliance": 92 }), ["--round", "6", "--rounds", "6"]).status, 13, "the cap is reached");
  assert.equal(run("no verdict line here").status, 2);
});

function repoWith(t, stages, pipelines = {}) {
  const dir = scratch(t);
  execFileSync("git", ["init", "-q"], { cwd: dir }); execFileSync("git", ["config", "user.email", "t@e.x"], { cwd: dir }); execFileSync("git", ["config", "user.name", "t"], { cwd: dir });
  write(join(dir, "pipeline/runner/pipeline.config.json"), JSON.stringify({ stages, pipelines }));
  write(join(dir, ".claude/skills/stub/SKILL.md"), "---\nname: stub\n---\n\n```\nRequired headings (doc.md)\n## Scope\n```\n");
  write(join(dir, "modernization/README.md"), "x\n");
  execFileSync("git", ["add", "."], { cwd: dir }); execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });
  return dir;
}

test("check-artifacts.mjs reads the stage contract from the config, hands back the problems verbatim, and passes once they are fixed", t => {
  const dir = repoWith(t, { demo: { type: "agent", phase: "scan", artifacts: ["modernization/x/doc.md"], docRoot: "modernization/x/", skills: ["stub"], citations: false } });
  write(join(dir, "modernization/x/doc.md"), "# Doc\nnothing\n");
  const bad = cli(dir, "check-artifacts.mjs", ["--stage", "demo"]);
  assert.equal(bad.status, 1); assert.match(bad.stdout, /lacks the required heading '## Scope'/); assert.match(bad.stdout, /Give these to the producer exactly/);
  write(join(dir, "modernization/x/doc.md"), "# Doc\n## Scope\nok\n");
  const good = cli(dir, "check-artifacts.mjs", ["--stage", "demo"]);
  assert.equal(good.status, 0, good.stdout + good.stderr); assert.match(good.stdout, /^OK demo: 1 artifacts/);
  write(join(dir, "stray.txt"), "x");
  const stray = cli(dir, "check-artifacts.mjs", ["--stage", "demo"]);
  assert.equal(stray.status, 1); assert.match(stray.stdout, /outside this stage's scope: stray\.txt/);
  assert.equal(cli(dir, "check-artifacts.mjs", ["--stage", "nope"]).status, 2);
});

test("lock.mjs locks, verifies and catches tampering; prerequisites.mjs halts and names what is missing", t => {
  const dir = repoWith(t, { lock: { type: "lock", mode: "record", files: ["modernization/scan/nfr.md"] }, "lock-verify": { type: "lock", mode: "verify", files: ["modernization/scan/nfr.md"] },
    prerequisites: { type: "prerequisites", requires: ["modernization/scan/nfr.md", "modernization/target/inputs/user-preferences.md"], approvedGates: ["modernization/gates/scope-gate.md"], verifyLocks: true } });
  write(join(dir, "modernization/scan/nfr.md"), "# NFR\nStatus: draft\n- NFR-01\n");
  assert.equal(cli(dir, "lock.mjs", ["record"]).status, 0);
  assert.match(readFileSync(join(dir, "modernization/scan/nfr.md"), "utf8"), /Status: locked/);
  assert.equal(cli(dir, "lock.mjs", ["verify"]).status, 0);
  const halted = cli(dir, "prerequisites.mjs");
  assert.equal(halted.status, 1); assert.match(halted.stdout, /missing input modernization\/target\/inputs\/user-preferences\.md/); assert.match(halted.stdout, /scope-gate\.md is absent/);
  writeFileSync(join(dir, "modernization/scan/nfr.md"), "# NFR\nStatus: locked\n- weakened\n");
  const tampered = cli(dir, "lock.mjs", ["verify"]);
  assert.equal(tampered.status, 1); assert.match(tampered.stdout, /changed or never locked/);
});

test("status.mjs resumes from disk evidence, and refuses to append an approval or a lock by hand", t => {
  const stages = { a: { type: "tools", phase: "scan" }, b: { type: "scored-loop", phase: "analyse", rubric: "e1" }, gate: { type: "approval", phase: "specify" }, rec: { type: "gate-record", approval: "gate", file: "modernization/gates/g.md" } };
  const dir = repoWith(t, stages, { p: { stages: ["a", "b", "gate", "rec"] } });
  assert.equal(cli(dir, "status.mjs", ["append", "--phase", "scan", "--step", "a", "--event", "produced"]).status, 0);
  assert.equal(cli(dir, "status.mjs", ["append", "--phase", "analyse", "--step", "b", "--event", "validated", "--iteration", "1", "--score", "96"]).status, 0);
  assert.equal(cli(dir, "status.mjs", ["append", "--phase", "specify", "--step", "gate", "--event", "gate-approved"]).status, 2, "a person's approval is never appended by hand");
  assert.equal(cli(dir, "status.mjs", ["append", "--phase", "x", "--step", "x", "--event", "locked"]).status, 2);
  let resume = cli(dir, "status.mjs", ["resume", "--pipeline", "p"]);
  assert.match(resume.stdout, /done {2}a/); assert.match(resume.stdout, /done {2}b .*validated 96/); assert.match(resume.stdout, /Resume at: gate/);
  write(join(dir, "modernization/gates/g.md"), "# g\nStatus: APPROVED\n");
  resume = cli(dir, "status.mjs", ["resume", "--pipeline", "p"]);
  assert.match(resume.stdout, /All stages done/, "the gate record on disk is the evidence");
});

test("approve.mjs refuses without an interactive terminal and writes nothing, so an agent's shell cannot approve a gate", t => {
  const dir = repoWith(t, { "scope-approval": { type: "approval", artifact: "x", approves: ["modernization/specify/a.md"] } });
  write(join(dir, "modernization/specify/a.md"), "scope\n");
  const refused = cli(dir, "approve.mjs", ["--stage", "scope-approval", "--by", "A. Human"], "A. Human\n");
  assert.equal(refused.status, 3); assert.match(refused.stderr, /needs a person at an interactive terminal/);
  assert.equal(existsSync(join(dir, "modernization/gates")), false, "no approval or gate record was written");
});

test("the orchestrator agents and skill are wired: both surfaces, no write tools, approval commands denied to agents, every command they cite exists", () => {
  for (const [claude, copilot] of [["re-orchestrator", "re-orchestrator"], ["target-orchestrator", "target-orchestrator"]]) {
    const body = readFileSync(join(root, `.claude/agents/${claude}.md`), "utf8");
    const tools = (body.match(/^tools:\s*(.+)$/m) ?? [])[1];
    assert.ok(!/\b(Write|Edit|MultiEdit)\b/.test(tools), `${claude} writes nothing itself: ${tools}`);
    assert.match(body, /never run `scripts\/re\/approve\.mjs`/);
    assert.ok(existsSync(join(root, `.github/agents/${copilot}.agent.md`)), `${copilot} has no Copilot surface`);
  }
  const settings = JSON.parse(readFileSync(join(root, ".claude/settings.json"), "utf8"));
  for (const rule of ["Bash(node scripts/re/approve.mjs:*)", "Write(modernization/gates/**)", "Edit(modernization/gates/**)"]) assert.ok(settings.permissions.deny.includes(rule), rule);
  const skill = readFileSync(join(root, ".claude/skills/re-orchestration/SKILL.md"), "utf8");
  const cited = [...new Set([...skill.matchAll(/scripts\/re\/([\w-]+)\.mjs/g)].map(match => match[1]))];
  assert.ok(cited.length >= 7);
  for (const name of cited) assert.ok(existsSync(join(root, `scripts/re/${name}.mjs`)), `the skill cites scripts/re/${name}.mjs, which does not exist`);
});
