// Record or verify SHA-256 locks (nfr-baseline, compliance-map, regression-baseline). Files come from the config stage.
//   node scripts/re/lock.mjs record|verify [--stage <id>] [--cwd <dir>]     exit 0 ok | 1 changed or missing
import { lockFiles } from "./lib/core.mjs";
import { args, context, stageOf } from "./lib/cli.mjs";

const { values, positionals } = args({ stage: { type: "string" }, cwd: { type: "string" } }, { positionals: true });
const mode = positionals[0];
if (!["record", "verify"].includes(mode)) { console.error("usage: lock.mjs record|verify [--stage <id>]"); process.exit(2); }
const { cwd, config } = context(values);
const stage = stageOf(config, values.stage ?? (mode === "record" ? "lock" : "lock-verify"));
const result = lockFiles({ cwd, files: stage.files, mode });
console.log(`${result.ok ? "OK" : "FAIL"} ${result.message}`);
process.exit(result.ok ? 0 : 1);
