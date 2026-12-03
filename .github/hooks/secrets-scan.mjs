import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const writeTools = new Set([
  "create", "edit", "str_replace_editor", "apply_patch",
  "write_file", "replace_string_in_file", "multi_replace_string_in_file",
  "create_file", "insert_edit_into_file", "Write", "Edit"
]);
const patterns = [
  ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ["aws-access-key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["credential-assignment", /\b(?:api[_-]?key|client[_-]?secret|password|access[_-]?token)\b["']?\s*[:=]\s*["'][A-Za-z0-9/+_=.-]{16,}["']/i]
];

export function inspect(event) {
  const tool = event.toolName ?? event.tool_name;
  if (typeof tool !== "string") throw new Error("Missing tool name");
  if (!writeTools.has(tool)) return { scanned: false, tool, findings: [] };
  let args = event.toolArgs ?? event.tool_input;
  if (typeof args === "string") {
    // apply_patch may have a raw patch rather than a JSON argument object.
    if (args.trimStart().startsWith("{")) args = JSON.parse(args);
  }
  if (args == null || !["object", "string"].includes(typeof args)) {
    throw new Error("Missing write arguments");
  }
  const strings = [];
  function collect(value) {
    if (typeof value === "string") strings.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  }
  collect(args);
  if (!strings.length) throw new Error("No inspectable write content");
  const findings = patterns.filter(([, pattern]) => strings.some(text => pattern.test(text)))
    .map(([name]) => name);
  return {
    scanned: true, tool, findings,
    argsSha256: createHash("sha256").update(JSON.stringify(args)).digest("hex")
  };
}

function main() {
  try {
    const result = inspect(JSON.parse(readFileSync(0, "utf8")));
    if (result.scanned) {
      mkdirSync(resolve(root, ".c2-hook-evidence"), { recursive: true, mode: 0o700 });
      appendFileSync(resolve(root, ".c2-hook-evidence", "events.jsonl"),
        JSON.stringify({ timestamp: new Date().toISOString(), ...result,
          decision: result.findings.length ? "deny" : "no-objection" }) + "\n",
        { mode: 0o600 });
    }
    // A clean scan must not grant permissions that the host would otherwise deny.
    console.log(JSON.stringify(result.findings.length ? {
      permissionDecision: "deny",
      permissionDecisionReason: `Secrets scan blocked write: ${result.findings.join(", ")}`
    } : {}));
  } catch {
    console.error("Secrets hook could not inspect or record the write; denying tool use.");
    console.log(JSON.stringify({
      permissionDecision: "deny",
      permissionDecisionReason: "Secrets hook inspection/evidence failure"
    }));
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
