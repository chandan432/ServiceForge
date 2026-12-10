// The mechanical checks for one stage, read from pipeline/runner/pipeline.config.json (the same contract the runner enforces):
// files exist, required headings from the skills, every citation is real, supporting files, coverage commands, nothing outside scope.
//   node scripts/re/check-artifacts.mjs --stage <stage-id> [--cwd <dir>] [--json]        exit 0 ok | 1 problems
import { checkArtifacts, outsideScope } from "./lib/core.mjs";
import { args, context, stageOf } from "./lib/cli.mjs";

const { values } = args({ stage: { type: "string" }, cwd: { type: "string" }, json: { type: "boolean", default: false } });
if (!values.stage) { console.error("usage: check-artifacts.mjs --stage <stage-id> [--cwd <dir>] [--json]"); process.exit(2); }
const { cwd, config } = context(values);
const stage = stageOf(config, values.stage);
const result = checkArtifacts({ stage, cwd, context: {} });
const outside = outsideScope(cwd, stage.scope ?? ["modernization/"]);
if (outside.length) result.errors.push(`files changed outside this stage's scope: ${outside.join(", ")} - revert them`);
const ok = !result.errors.length;
if (values.json) console.log(JSON.stringify({ stage: values.stage, ok, files: result.files, citations: result.citations, errors: result.errors, reports: result.reports }, null, 1));
else if (ok) console.log(`OK ${values.stage}: ${result.files.length} artifacts, ${result.citations} citations, required headings verified, nothing outside scope`);
else { console.log(`FAIL ${values.stage}: ${result.errors.length} problem(s). Give these to the producer exactly:`); for (const error of result.errors) console.log(`- ${error}`); }
if (!values.json && result.reports.length) console.log(`\n${result.reports.join("\n\n")}`);
process.exit(ok ? 0 : 1);
