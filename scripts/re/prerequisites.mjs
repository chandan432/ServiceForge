// The prerequisite gate for target design: E1's package must be present, signed and unchanged. Nothing is inferred or backfilled.
//   node scripts/re/prerequisites.mjs [--stage prerequisites] [--cwd <dir>]     exit 0 ok | 1 halted
import { checkPrerequisites } from "./lib/core.mjs";
import { args, context, stageOf } from "./lib/cli.mjs";

const { values } = args({ stage: { type: "string", default: "prerequisites" }, cwd: { type: "string" } });
const { cwd, config } = context(values);
const result = checkPrerequisites({ cwd, stage: stageOf(config, values.stage) });
console.log(`${result.ok ? "OK" : "HALT"} ${result.message}`);
process.exit(result.ok ? 0 : 1);
