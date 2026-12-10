// Recompute a validator's verdict and say what the orchestrator does next. Never trusts the validator's own score.
//   node scripts/re/gate.mjs --rubric e1|e2 --report <file|-> [--history 80,91] [--round 2] [--rounds 6] [--stagnation 3] [--json]
// Exit: 0 approved | 10 revise (loop again) | 11 escalate to a human | 12 escalate: stagnant | 13 loop exhausted | 2 malformed report
import { readFileSync } from "node:fs";
import { RUBRICS, nextAction, parseVerdict } from "./lib/core.mjs";
import { args } from "./lib/cli.mjs";

const { values } = args({ rubric: { type: "string" }, report: { type: "string" }, history: { type: "string", default: "" }, round: { type: "string", default: "1" },
  rounds: { type: "string", default: "6" }, stagnation: { type: "string", default: "3" }, json: { type: "boolean", default: false } });
const rubric = RUBRICS[values.rubric];
if (!rubric || !values.report) { console.error("usage: gate.mjs --rubric e1|e2 --report <file|-> [--history 80,91] [--round N] [--rounds N] [--stagnation N] [--json]"); process.exit(2); }
const text = values.report === "-" ? readFileSync(0, "utf8") : readFileSync(values.report, "utf8");
const parsed = parseVerdict(text);
if (!parsed.ok) { console.error(`gate: ${parsed.error}`); process.exit(2); }
const result = nextAction({ verdict: parsed.verdict, rubric, history: values.history ? values.history.split(",").map(Number) : [], round: Number(values.round), rounds: Number(values.rounds), stagnation: Number(values.stagnation) });
if (result.action === "malformed") { console.error(`gate: ${result.reason}`); process.exit(2); }
const d = result.decision;
if (values.json) console.log(JSON.stringify({ action: result.action, decision: d.decision, score: d.score, claimedScore: d.claimedScore, low: d.low, tagged: d.tagged.map(f => f.id), reason: result.reason, fixes: result.fixes }, null, 1));
else {
  console.log(`score ${d.score} recomputed from the dimensions (validator claimed ${d.claimedScore}); gate ${rubric.min}${rubric.floor ? `, floor ${rubric.floor}` : ""}`);
  console.log(`decision: ${d.decision}${d.tagged.length ? ` (${d.tagged.length} INVENTED/INCORRECT/MISSING finding(s) reject at any score)` : ""}${d.low.length ? `; below the floor: ${d.low.join(", ")}` : ""}`);
  console.log(`next action: ${result.action}${result.reason ? ` - ${result.reason}` : ""}`);
  if (result.fixes) console.log(`\n${result.fixes}`);
}
process.exit({ approved: 0, revise: 10, "escalate-human": 11, "escalate-stagnant": 12, exhausted: 13 }[result.action] ?? 2);
