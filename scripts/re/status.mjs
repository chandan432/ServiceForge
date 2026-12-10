// status.md is the only state an orchestrator needs to restart.
//   node scripts/re/status.mjs append --phase p --step s --event e [--iteration n] [--score x]
//   node scripts/re/status.mjs resume --pipeline reverse-engineer|target-design      prints each stage and where to restart
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appendStatus, readStatus, resumePoint } from "./lib/core.mjs";
import { args, context } from "./lib/cli.mjs";

const { values, positionals } = args({ phase: { type: "string" }, step: { type: "string" }, event: { type: "string" }, iteration: { type: "string", default: "0" }, score: { type: "string" },
  pipeline: { type: "string" }, cwd: { type: "string" } }, { positionals: true });
const { cwd, config } = context(values);
if (positionals[0] === "append") {
  if (!values.phase || !values.step || !values.event) { console.error("append needs --phase --step --event"); process.exit(2); }
  if (["gate-approved", "locked"].includes(values.event)) { console.error(`'${values.event}' is written only by the approve and lock tools, never appended by hand or by an agent`); process.exit(2); }
  appendStatus(cwd, { phase: values.phase, step: values.step, iteration: Number(values.iteration), event: values.event, score: values.score === undefined ? undefined : Number(values.score) });
  console.log("appended");
} else if (positionals[0] === "resume") {
  if (!config.pipelines[values.pipeline]) { console.error("resume needs --pipeline reverse-engineer|target-design"); process.exit(2); }
  const events = readStatus(cwd);
  // Evidence on disk beats a log line: a gate is done only if its record says APPROVED, a lock only if it is in locks.json.
  const extra = new Set();
  const approved = file => existsSync(join(cwd, file)) && /Status:\s*APPROVED/.test(readFileSync(join(cwd, file), "utf8"));
  for (const [id, stage] of Object.entries(config.stages)) {
    if (stage.type === "gate-record" && approved(stage.file)) { extra.add(id); extra.add(stage.approval); }
    if (stage.type === "lock" && stage.mode === "record" && existsSync(join(cwd, "modernization/gates/locks.json")) && stage.files.every(f => JSON.parse(readFileSync(join(cwd, "modernization/gates/locks.json"), "utf8"))[f])) extra.add(id);
  }
  const { rows, next } = resumePoint(config, values.pipeline, events, extra);
  for (const row of rows) console.log(`${row.done ? "done " : "todo "} ${row.id.padEnd(22)} ${row.type.padEnd(13)} ${row.last}`);
  console.log(next ? `\nResume at: ${next}` : "\nAll stages done.");
} else { console.error("usage: status.mjs append|resume ..."); process.exit(2); }
