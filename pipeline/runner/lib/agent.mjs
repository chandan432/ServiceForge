// Runs one custom agent non-interactively through GitHub Copilot CLI and returns
// its final answer plus exact token/credit usage. Guardrails enforced here:
// stage-scoped tool list (fewer prompt tokens), explicit allow/deny permission
// rules, native AI-credit cap, live model-call cap, and the stage time limit.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCommand } from "./process.mjs";

// Applied to every agent stage: agents may not push, rewrite history, delete
// trees, reach the network, or edit their own instructions, agents and hooks.
export const BASE_DENY = [
  "shell(git push)", "shell(git reset)", "shell(git checkout)", "shell(git clean)",
  "shell(rm)", "shell(curl)", "shell(wget)", "shell(sudo)",
  "write(.github/**)", "write(.claude/**)", "write(pipeline/rules/**)", "write(pipeline/orchestration.md)"
];

// Tools the secrets hook scans before they run (see .github/hooks/secrets-scan.mjs).
const WRITE_TOOLS = new Set(["create", "edit", "str_replace_editor", "apply_patch"]);

export function agentArgs({ agent, prompt, tools, allow = [], deny = [], usageFile, transcriptFile, maxAiCredits, model }) {
  const args = [
    "-p", prompt, "--agent", agent,
    "--output-format", "json", "--usage-output-file", usageFile, "--share", transcriptFile,
    "--no-ask-user", "--no-auto-update", "--trust-folder", "--disable-builtin-mcps",
    "--no-color", "--available-tools", ...tools
  ];
  for (const rule of allow) args.push("--allow-tool", rule);
  for (const rule of [...BASE_DENY, ...deny]) args.push("--deny-tool", rule);
  if (maxAiCredits) args.push("--max-ai-credits", String(maxAiCredits));
  if (model) args.push("--model", model);
  return args;
}

export function summarizeUsage(usage) {
  const totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, requests: 0 };
  for (const metric of Object.values(usage?.modelMetrics ?? {})) {
    totals.input += metric.usage?.inputTokens ?? 0;
    totals.output += metric.usage?.outputTokens ?? 0;
    totals.cacheRead += metric.usage?.cacheReadTokens ?? 0;
    totals.cacheWrite += metric.usage?.cacheWriteTokens ?? 0;
    totals.requests += metric.requests?.count ?? 0;
  }
  return {
    ...totals,
    total: totals.input + totals.output,
    // Input tokens not served from the prompt cache: the part that actually grows cost.
    uncachedInput: Math.max(0, totals.input - totals.cacheRead),
    aiCredits: Number(((usage?.totalNanoAiu ?? 0) / 1e9).toFixed(3)),
    lastCallInputTokens: usage?.lastCallInputTokens ?? 0
  };
}

export async function runAgent({ bin = process.env.COPILOT_BIN || "copilot", cwd, stageDir, attempt, agent, prompt,
  tools, allow, deny, limits = {}, model, extraArgs = [] }) {
  const prefix = join(stageDir, `attempt-${attempt}`);
  const usageFile = `${prefix}-usage.json`;
  const transcriptFile = `${prefix}-transcript.md`;
  writeFileSync(`${prefix}-prompt.md`, prompt);
  const events = { modelCalls: 0, hookDenials: [], permissionDenials: [], toolCalls: [], writes: [], messages: [] };

  const onLine = line => {
    let event;
    try { event = JSON.parse(line); } catch { return ""; }
    const data = event.data ?? {};
    if (event.type === "model.call_start") {
      events.modelCalls += 1;
      if (limits.maxModelCalls && events.modelCalls > limits.maxModelCalls) {
        return `model-call limit ${limits.maxModelCalls} exceeded`;
      }
    }
    if (event.type === "tool.execution_start") {
      events.toolCalls.push(data.toolName);
      if (WRITE_TOOLS.has(data.toolName)) events.writes.push({ id: data.toolCallId, tool: data.toolName, path: data.arguments?.path ?? "" });
    }
    if (event.type === "tool.execution_complete") {
      const write = events.writes.find(item => item.id === data.toolCallId);
      if (write) write.succeeded = data.success === true;
    }
    if (event.type === "tool.execution_complete" && data.success === false) {
      const message = data.error?.message ?? "";
      if (/preToolUse hook/i.test(message)) events.hookDenials.push(message);
      else if (data.error?.code === "denied") events.permissionDenials.push(message);
    }
    if (event.type === "assistant.message" && data.content) events.messages.push(data.content);
    return "";
  };

  const result = await runCommand(bin, agentArgs({
    agent, prompt, tools, allow, deny, usageFile, transcriptFile, maxAiCredits: limits.maxAiCredits, model
  }).concat(extraArgs), { cwd, timeoutMs: (limits.timeoutSec ?? 0) * 1000, logFile: `${prefix}-events.jsonl`, onLine });

  const usage = existsSync(usageFile) ? JSON.parse(readFileSync(usageFile, "utf8")) : null;
  return {
    exitCode: result.code,
    killedReason: result.killedReason,
    spawnError: result.spawnError ?? false,
    errorTail: result.code === 0 ? "" : result.tail.slice(-1500),
    finalMessage: events.messages.at(-1) ?? "",
    modelCalls: events.modelCalls,
    toolCalls: events.toolCalls,
    writes: events.writes,
    hookDenials: events.hookDenials,
    permissionDenials: events.permissionDenials,
    usage: summarizeUsage(usage),
    usageReported: Boolean(usage),
    transcript: existsSync(transcriptFile) ? transcriptFile : ""
  };
}
