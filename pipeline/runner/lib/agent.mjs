// Runs one custom agent non-interactively through an agent host and returns its
// final answer plus token/credit usage. Hosts: "copilot" (GitHub Copilot CLI, the
// default) and "claude" (Claude Code, see hosts/claude.mjs). Guardrails: stage-scoped
// tool list, explicit allow/deny rules, usage caps, live model-call cap, time limit.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCommand } from "./process.mjs";
import { BASE_DENY, WRITE_TOOLS } from "./hosts/policy.mjs";
import { runClaude } from "./hosts/claude.mjs";

export { BASE_DENY };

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
    lastCallInputTokens: usage?.lastCallInputTokens ?? 0,
    costUsd: 0
  };
}

export async function runAgent({ host = "copilot", bin, ...options }) {
  if (host === "claude") return runClaude({ bin: bin || process.env.CLAUDE_BIN || "claude", ...options });
  if (host !== "copilot") throw new Error(`unknown agent host '${host}' (use copilot or claude)`);
  return runCopilot({ bin: bin || process.env.COPILOT_BIN || "copilot", ...options });
}

async function runCopilot({ bin, cwd, stageDir, attempt, agent, prompt,
  tools, allow = [], deny = [], limits = {}, model, extraArgs = [], mcp = null, readDirs = [] }) {
  if (mcp) {
    tools = [...tools, ...(mcp.readTools ?? []).map(tool => `serviceforge-${tool}`)];
    allow = [...allow, ...(mcp.readTools ?? []).map(tool => `serviceforge(${tool})`)];
    deny = [...deny, ...(mcp.denyTools ?? []).map(tool => `serviceforge(${tool})`)];
    if (mcp.configPath) extraArgs = [...extraArgs, "--additional-mcp-config", `@${mcp.configPath}`];
  }
  for (const dir of readDirs) extraArgs = [...extraArgs, "--add-dir", dir];
  const prefix = join(stageDir, `attempt-${attempt}`);
  const usageFile = `${prefix}-usage.json`;
  const transcriptFile = `${prefix}-transcript.md`;
  writeFileSync(`${prefix}-prompt.md`, prompt);
  const events = { modelCalls: 0, hookDenials: [], permissionDenials: [], toolCalls: [], writes: [], messages: [], sessionErrors: [] };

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
      if (WRITE_TOOLS.has(data.toolName)) events.writes.push({ id: data.toolCallId, tool: data.toolName, path: data.arguments?.path ?? "", args: data.arguments ?? {} });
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
    if (event.type === "session.error") events.sessionErrors.push({ type: data.errorType ?? "", code: data.errorCode ?? "", status: data.statusCode ?? 0, message: data.message ?? "" });
    return "";
  };

  const result = await runCommand(bin, agentArgs({
    agent, prompt, tools, allow, deny, usageFile, transcriptFile, maxAiCredits: limits.maxAiCredits, model
  }).concat(extraArgs), { cwd, timeoutMs: (limits.timeoutSec ?? 0) * 1000, logFile: `${prefix}-events.jsonl`, onLine });

  const usage = existsSync(usageFile) ? JSON.parse(readFileSync(usageFile, "utf8")) : null;
  return {
    host: "copilot",
    exitCode: result.code,
    killedReason: result.killedReason,
    spawnError: result.spawnError ?? false,
    errorTail: result.code === 0 ? "" : (events.sessionErrors.length
      ? events.sessionErrors.map(error => `${error.type || "error"} ${error.status || ""} ${error.code}: ${error.message}`.replace(/\s+/g, " ")).join("\n")
      : result.tail.slice(-1500)),
    sessionErrors: events.sessionErrors,
    finalMessage: events.messages.at(-1) ?? "",
    modelCalls: events.modelCalls,
    toolCalls: events.toolCalls,
    writes: events.writes,
    hookDenials: events.hookDenials,
    permissionDenials: events.permissionDenials,
    usage: summarizeUsage(usage),
    usageReported: Boolean(usage),
    costUsd: 0,
    costReported: false,
    nonNativeRole: false,
    transcript: existsSync(transcriptFile) ? transcriptFile : ""
  };
}
