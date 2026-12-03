// Host-neutral policy shared by every agent host. The rule syntax below
// (write(glob), shell(cmd), serviceforge(tool)) is the neutral policy language;
// each host translates it into its own CLI flags.

// Applied to every agent stage: agents may not push, rewrite history, delete
// trees, reach the network, or edit their own instructions, agents and hooks.
export const BASE_DENY = [
  "shell(git push)", "shell(git reset)", "shell(git checkout)", "shell(git clean)",
  "shell(rm)", "shell(curl)", "shell(wget)", "shell(sudo)",
  "write(.github/**)", "write(.claude/**)", "write(pipeline/rules/**)", "write(pipeline/orchestration.md)",
  "write(pipeline/risk-acceptance.md)", "write(docs/evidence/**)", "write(memory_pipeline/**)"
];

// Tools the secrets hook scans before they run (see .github/hooks/secrets-scan.mjs).
export const WRITE_TOOLS = new Set(["create", "edit", "str_replace_editor", "apply_patch"]);

export function parseRule(rule) {
  const match = /^(\w+)\((.*)\)$/.exec(rule);
  if (!match) throw new Error(`unsupported policy rule: ${rule}`);
  return { kind: match[1], value: match[2] };
}

export const unique = list => [...new Set(list)];
