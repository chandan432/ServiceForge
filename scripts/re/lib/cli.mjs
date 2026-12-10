// Small helpers shared by the interactive command-line tools.
import { parseArgs } from "node:util";
import { loadConfig, repoRootOf } from "./core.mjs";

export const args = (options, { positionals = false } = {}) => parseArgs({ options, allowPositionals: positionals, strict: true });
export const context = values => {
  const cwd = values.cwd ?? process.cwd();
  const root = repoRootOf(cwd);
  return { cwd: root, root, config: loadConfig(root) };
};
export const stageOf = (config, id) => {
  const stage = config.stages[id];
  if (!stage) { console.error(`No stage '${id}' in pipeline/runner/pipeline.config.json. Use: node scripts/re/stage-info.mjs --pipeline reverse-engineer`); process.exit(2); }
  return stage;
};
