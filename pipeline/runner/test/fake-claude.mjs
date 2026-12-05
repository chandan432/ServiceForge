#!/usr/bin/env node
// Test double for `claude -p --output-format stream-json --verbose`: emits the
// documented event shapes (system init, assistant with message.id/usage and
// tool_use, user tool_result, result with usage and total_cost_usd). Behaviour is
// chosen with FAKE_SCENARIO so host guardrails are tested without tokens or login.
import { appendFileSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("0.0.0 (fake-claude test double)"); process.exit(0); }
if (args[0] === "auth" && args[1] === "status") { console.log(JSON.stringify({ loggedIn: process.env.FAKE_LOGGED_IN !== "0" })); process.exit(process.env.FAKE_LOGGED_IN === "0" ? 1 : 0); }
if (process.env.FAKE_ARGS_LOG) appendFileSync(process.env.FAKE_ARGS_LOG, JSON.stringify(args) + "\n");
const scenario = process.env.FAKE_SCENARIO ?? "ok";
const emit = event => process.stdout.write(JSON.stringify(event) + "\n");
const usage = (input, output) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: Math.floor(input / 2), cache_creation_input_tokens: 0 });
const assistant = (id, content, tokens = [100, 10]) => emit({ type: "assistant", message: { id, role: "assistant", content, usage: usage(...tokens) } });
const reply = process.env.FAKE_REPLY_FILE ? readFileSync(process.env.FAKE_REPLY_FILE, "utf8") : (process.env.FAKE_REPLY ?? "done");
const result = (extra = {}) => emit({ type: "result", subtype: "success", is_error: false, result: reply,
  num_turns: 1, total_cost_usd: 0.0123, usage: usage(Number(process.env.FAKE_INPUT_TOKENS ?? 1000), 10), permission_denials: [], ...extra });
const writeCall = (id, text) => ({ type: "tool_use", id, name: "Write", input: { file_path: "/work/out.txt", content: text } });
const toolResult = (id, content, isError) => emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, ...(isError === undefined ? {} : { is_error: isError }) }] } });

emit({ type: "system", subtype: "init", session_id: "s1" });
if (scenario === "sleep") { assistant("m1", []); setInterval(() => {}, 1000); }
else if (scenario === "loop") { for (let call = 0; call < 50; call += 1) assistant(`m${call}`, []); setInterval(() => {}, 1000); }
else if (scenario === "tokens") { for (let call = 0; call < 5; call += 1) assistant(`m${call}`, [], [40000, 100]); setInterval(() => {}, 1000); }
else if (scenario === "crash") { process.stderr.write("upstream 503\n"); process.exit(2); }
else if (scenario === "unauthenticated") { process.stderr.write("Error: Not logged in. Please run /login\n"); process.exit(1); }
else if (scenario === "no-result") { assistant("m1", []); }
else if (scenario === "budget-exceeded") {
  assistant("m1", []);
  result({ subtype: "error_max_budget_usd", is_error: true, result: "", total_cost_usd: 5.01 });
  process.exit(1);
} else {
  assistant("m1", [writeCall("t1", scenario === "hook-deny" ? "ghp_" + "X".repeat(36) : "hello")]);
  if (scenario === "hook-deny") toolResult("t1", "PreToolUse:Write hook blocking error: Secrets scan blocked write: github-token", true);
  else if (scenario === "permission-deny") {
    toolResult("t1", "Permission to use Write has been denied because Claude Code is running in don't ask mode.", true);
    emit({ type: "permission_denied", tool_name: "Write", message: "Write denied by permission rules" });
  } else if (scenario === "unknown-error-flag") toolResult("t1", "File created successfully");
  else toolResult("t1", "File created successfully", false);
  assistant("m2", [{ type: "text", text: "done" }], [200, 20]);
  if (scenario === "no-cost") { const { total_cost_usd, ...rest } = { type: "result", subtype: "success", is_error: false, result: "done", num_turns: 2, usage: usage(500, 5) }; emit(rest); }
  else result(scenario === "permission-deny" ? { permission_denials: [{ tool_name: "Write", tool_use_id: "t1" }] } : {});
}
