import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Plugin copy: the decision log goes to the consuming project, never into the installed plugin directory.
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const writeTools = new Set([
  "create", "edit", "str_replace_editor", "apply_patch",
  "write_file", "replace_string_in_file", "multi_replace_string_in_file",
  "create_file", "insert_edit_into_file", "Write", "Edit", "MultiEdit", "NotebookEdit"
]);
const patterns = [
  ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ["aws-access-key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["credential-assignment", /\b(?:api[_-]?key|client[_-]?secret|password|access[_-]?token)\b["']?\s*[:=]\s*["'][A-Za-z0-9/+_=.-]{16,}["']/i]
];

// Key-order-independent, so the runner can pair a tool call with its hook decision on any host.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
export const hashArgs = args => createHash("sha256").update(canonicalJson(args)).digest("hex");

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
    argsSha256: hashArgs(args)
  };
}

// Copilot reads {permissionDecision} from stdout; Claude Code blocks on exit 2 (stderr is the
// reason) and treats exit 1 as non-blocking, so every failure path must exit 2 under --host claude.
function respond(host, decision, reason) {
  if (host === "claude") {
    if (decision === "deny") {
      console.error(reason);
      console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }));
      process.exitCode = 2;
    }
    return;
  }
  console.log(JSON.stringify(decision === "deny" ? { permissionDecision: "deny", permissionDecisionReason: reason } : {}));
}

function main() {
  const host = process.argv.includes("--host") ? process.argv[process.argv.indexOf("--host") + 1] : "copilot";
  try {
    const result = inspect(JSON.parse(readFileSync(0, "utf8")));
    if (result.scanned) {
      mkdirSync(resolve(root, ".c2-hook-evidence"), { recursive: true, mode: 0o700 });
      try { appendFileSync(resolve(root, ".c2-hook-evidence", ".gitignore"), "*\n", { flag: "wx" }); } catch { /* exists */ }
      appendFileSync(resolve(root, ".c2-hook-evidence", "events.jsonl"),
        JSON.stringify({ timestamp: new Date().toISOString(), host, ...result,
          decision: result.findings.length ? "deny" : "no-objection" }) + "\n",
        { mode: 0o600 });
    }
    // A clean scan must not grant permissions that the host would otherwise deny.
    if (result.findings.length) respond(host, "deny", `Secrets scan blocked write: ${result.findings.join(", ")}`);
    else respond(host, "allow");
  } catch {
    console.error("Secrets hook could not inspect or record the write; denying tool use.");
    respond(host, "deny", "Secrets hook inspection/evidence failure");
    if (host !== "claude") process.exitCode = 1;
  }
}

// Compare real paths: via a symlinked path (macOS /var -> /private/var) a plain resolve() differs from
// import.meta.url, main() would be skipped, and the hook would exit 0 with no output, i.e. allow every write.
const invokedDirectly = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (process.argv[1] && invokedDirectly()) main();
