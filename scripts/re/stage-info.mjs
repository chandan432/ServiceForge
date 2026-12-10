// What a stage is, from the single source of truth (pipeline/runner/pipeline.config.json).
//   node scripts/re/stage-info.mjs --pipeline reverse-engineer          list the stages in order
//   node scripts/re/stage-info.mjs <stage-id> [--prompt]                 show one stage (prompts hidden unless --prompt)
import { args, context, stageOf } from "./lib/cli.mjs";

const { values, positionals } = args({ pipeline: { type: "string" }, prompt: { type: "boolean", default: false }, cwd: { type: "string" } }, { positionals: true });
const { config } = context(values);
if (values.pipeline) {
  const pipeline = config.pipelines[values.pipeline];
  if (!pipeline) { console.error(`unknown pipeline; use one of ${Object.keys(config.pipelines).join(", ")}`); process.exit(2); }
  console.log(pipeline.description);
  for (const id of pipeline.stages) { const s = config.stages[id]; console.log(`${id.padEnd(22)} ${s.type.padEnd(13)} ${s.agent ?? (s.producer ? `${s.producer.agent} -> ${s.validator.agent}` : s.approval ?? "")}${s.rounds ? ` (max ${s.rounds} rounds)` : ""}`); }
} else if (positionals[0]) {
  const stage = structuredClone(stageOf(config, positionals[0]));
  if (!values.prompt) { delete stage.prompt; if (stage.producer) delete stage.producer.prompt; if (stage.validator) delete stage.validator.prompt; }
  console.log(JSON.stringify(stage, null, 2));
} else { console.error("usage: stage-info.mjs --pipeline <name> | <stage-id> [--prompt]"); process.exit(2); }
