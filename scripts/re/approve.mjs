// A HUMAN approves a gate. This tool refuses to run without an interactive terminal, so an agent cannot run it through a shell tool,
// and it makes the person type their own name. It records exactly what was approved (SHA-256 of each file) and writes the gate record.
//   node scripts/re/approve.mjs --stage scope-approval|architecture-approval|target-approval --by "Your Name" [--note "why"]
// Run it in your own terminal (not through an agent). Agents are also denied this command in .claude/settings.json.
import { createInterface } from "node:readline";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { appendStatus, writeGateRecord } from "./lib/core.mjs";
import { approvalRecord } from "../../pipeline/runner/lib/approval.mjs";
import { args, context, stageOf } from "./lib/cli.mjs";

const { values } = args({ stage: { type: "string" }, by: { type: "string" }, note: { type: "string", default: "" }, cwd: { type: "string" } });
if (!values.stage || !values.by) { console.error('usage: approve.mjs --stage <approval-stage> --by "Your Name" [--note "..."]'); process.exit(2); }
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("REFUSED: approving a gate needs a person at an interactive terminal. Run this command yourself in your own terminal; an agent cannot approve.");
  process.exit(3);
}
const { cwd, config } = context(values);
const stage = stageOf(config, values.stage);
if (stage.type !== "approval") { console.error(`${values.stage} is not an approval stage`); process.exit(2); }
const record = approvalRecord({ stageId: values.stage, approver: values.by, note: values.note, context: { workdir: cwd }, repoRoot: cwd, stage });
console.log(`You are approving: ${stage.artifact}\n`);
for (const file of record.artifact.files) console.log(`  ${file.sha256.slice(0, 12)}  ${file.path}`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question(`\nThis records that ${values.by} reviewed exactly these files. Type your name to confirm: `, answer => {
  rl.close();
  if (answer.trim() !== values.by) { console.error("Name did not match. Nothing was recorded."); process.exit(1); }
  const approvalFile = join(cwd, "modernization", "gates", "approvals", `${values.stage}.json`);
  mkdirSync(dirname(approvalFile), { recursive: true });
  writeFileSync(approvalFile, JSON.stringify(record, null, 2) + "\n");
  const gate = Object.values(config.stages).find(item => item.type === "gate-record" && item.approval === values.stage);
  const written = gate ? writeGateRecord({ cwd, approvalFile, file: gate.file, title: gate.title }) : { ok: true, message: "approval recorded (no gate record configured)" };
  appendStatus(cwd, { phase: stage.phase ?? "gate", step: values.stage, event: "gate-approved" });
  console.log(`\n${written.message}`);
});
