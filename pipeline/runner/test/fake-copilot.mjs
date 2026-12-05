#!/usr/bin/env node
// Test double for the Copilot CLI: emits the same JSONL event shapes and usage
// file as `copilot -p --output-format json --usage-output-file`. Behaviour is
// chosen with FAKE_SCENARIO so runner guardrails can be tested without tokens.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("fake-copilot 0.0.0 (test double)"); process.exit(0); }
const value = flag => args[args.indexOf(flag) + 1];
const prompt = value("-p");
const usageFile = value("--usage-output-file");
const transcript = value("--share");
const scenario = process.env.FAKE_SCENARIO ?? "ok";
if (process.env.FAKE_ARGS_LOG) appendFileSync(process.env.FAKE_ARGS_LOG, JSON.stringify(args) + "\n");
const emit = event => process.stdout.write(JSON.stringify(event) + "\n");
const usage = (input, output) => writeFileSync(usageFile, JSON.stringify({
  totalNanoAiu: (input + output) * 100000, modelMetrics: { fake: { requests: { count: 1 }, usage: {
    inputTokens: input, outputTokens: output, cacheReadTokens: Math.floor(input / 2), cacheWriteTokens: 0 } } },
  lastCallInputTokens: input
}));

emit({ type: "session.start", data: {} });
if (scenario === "sleep") { emit({ type: "model.call_start", data: {} }); setInterval(() => {}, 1000); }
else if (scenario === "loop") { for (let call = 0; call < 50; call += 1) emit({ type: "model.call_start", data: {} }); setInterval(() => {}, 1000); }
else if (scenario === "crash") { process.stderr.write("upstream 503\n"); process.exit(2); }
else if (scenario === "quota") {
  emit({ type: "model.call_start", data: {} });
  emit({ type: "session.error", data: { errorType: "quota", message: "You have exceeded your monthly quota", statusCode: 402, errorCode: "quota_exceeded" } });
  process.exit(1);
}
else if (scenario === "unauthenticated") { process.stderr.write("Error: No authentication information found.\n"); process.exit(1); }
else {
  emit({ type: "model.call_start", data: {} });
  if (scenario === "hook-deny") {
    emit({ type: "tool.execution_start", data: { toolName: "create" } });
    emit({ type: "tool.execution_complete", data: { success: false, error: { code: "denied", message: "Denied by preToolUse hook: Secrets scan blocked write: github-token" } } });
  }
  const content = scenario === "echo-prompt" ? prompt : (process.env.FAKE_REPLY_FILE ? readFileSync(process.env.FAKE_REPLY_FILE, "utf8") : (process.env.FAKE_REPLY ?? "done"));
  emit({ type: "assistant.message", data: { content, outputTokens: 10 } });
  usage(Number(process.env.FAKE_INPUT_TOKENS ?? 1000), 10);
  if (transcript) writeFileSync(transcript, `# transcript\n\n${content}\n`);
  emit({ type: "result", exitCode: 0 });
}
