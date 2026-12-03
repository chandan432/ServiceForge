// Claude Code host: runs one agent stage through `claude -p` (or `codemie-claude`,
// which wraps it) with stream-json events. Guardrails mirror the Copilot host:
// stage-scoped tools, deny-by-default permissions, repo secrets hook, strict MCP,
// model-call/token/cost/time limits. Never uses --bare (it would skip the hook)
// and never bypasses permissions.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StageError } from "../engine.mjs";
import { runCommand } from "../process.mjs";
import { BASE_DENY, parseRule, unique } from "./policy.mjs";

// Everything below was NOT confirmed against the local `claude --help` (v2.1.281)
// and rests on documentation only, or on assumptions. Isolated here on purpose.
export const CLAUDE_UNVERIFIED = [
  "Edit(...) rule anchoring for rules passed via --allowedTools/--disallowedTools: both `./glob` and absolute `//<cwd>/glob` forms are emitted so one matches",
  "Write/MultiEdit tool_input field names (file_path/content assumed from the docs; MultiEdit not documented)",
  "PreToolUse hook denial contract: the repo hook currently emits Copilot-shaped JSON and exit 1 on inspection errors, and exit 1 is non-blocking (fail-open) in Claude Code",
  "tool_result `is_error` field and permission_denied event field names",
  "result `subtype` values and process exit code for a budget stop (error_max_budget_usd documented, exit code not)",
  "per-step assistant `output_tokens` is a streaming placeholder, so the early token kill undercounts output",
  "`--agent <name>` loading .claude/agents/<name>.md in print mode",
  "codemie-claude forwarding -p/--output-format/--settings/--mcp-config and other flags unchanged to claude",
  "--max-turns is documented but absent from the local --help, so it is not used"
];

const TOOL_MAP = { view: "Read", grep: "Grep", glob: "Glob", create: "Write", edit: "Edit" };
const READ_TOOLS = new Set(["Read", "Grep", "Glob"]);
const WRITE_TOOL_NAMES = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const HOOK_MATCHER = "Write|Edit|MultiEdit|NotebookEdit";

export function mapTools(tools) {
  return unique(tools.map(tool => {
    const mapped = TOOL_MAP[tool];
    if (!mapped) throw new Error(`no Claude equivalent for neutral tool '${tool}'`);
    return mapped;
  }));
}

export function translateRule(rule, cwd) {
  const { kind, value } = parseRule(rule);
  if (kind === "write") return [`Edit(//${cwd.replace(/^\/+/, "")}/${value})`, `Edit(./${value})`];
  if (kind === "shell") return [`Bash(${value})`, `Bash(${value} *)`];
  if (kind === "serviceforge") return [`mcp__serviceforge__${value}`];
  throw new Error(`unsupported policy rule: ${rule}`);
}
const translateAll = (rules, cwd) => unique(rules.flatMap(rule => translateRule(rule, cwd)));

export function claudeHookSettings({ cwd }) {
  const script = join(cwd, ".github", "hooks", "secrets-scan.mjs");
  const command = `node ${/\s/.test(script) ? JSON.stringify(script) : script} --host claude`;
  return { hooks: { PreToolUse: [{ matcher: HOOK_MATCHER, hooks: [{ type: "command", command, timeout: 10 }] }] } };
}

// The shared MCP config is written in Copilot's shape; Claude reads stdio servers without `type`/`tools`.
export function claudeMcpConfig(source) {
  const servers = {};
  for (const [name, server] of Object.entries(source?.mcpServers ?? {})) {
    const { type, tools, ...rest } = server;
    servers[name] = ["local", "stdio", undefined].includes(type) ? rest : { type, ...rest };
  }
  return { mcpServers: servers };
}

function frontmatterOf(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const fields = Object.fromEntries((match?.[1] ?? "").split("\n")
    .map(line => line.match(/^([\w-]+):\s*(.*)$/)).filter(Boolean)
    .map(([, key, value]) => [key, value.trim().replace(/^["']|["']$/g, "")]));
  return { fields, body: match ? text.slice(match[0].length) : text };
}

function findAgentFile(dir, suffix, agent) {
  const direct = join(dir, `${agent}${suffix}`);
  if (existsSync(direct)) return direct;
  if (!existsSync(dir)) return "";
  return readdirSync(dir).filter(name => name.endsWith(suffix)).map(name => join(dir, name))
    .find(path => frontmatterOf(readFileSync(path, "utf8")).fields.name === agent) ?? "";
}

export function resolveRole({ cwd, agent }) {
  if (findAgentFile(join(cwd, ".claude", "agents"), ".md", agent)) return { native: true, agent };
  const github = findAgentFile(join(cwd, ".github", "agents"), ".agent.md", agent);
  if (!github) {
    throw new StageError("fatal", `agent '${agent}' not found: looked for ${join(cwd, ".claude", "agents", `${agent}.md`)} and ${join(cwd, ".github", "agents", `${agent}.agent.md`)}`);
  }
  const { body } = frontmatterOf(readFileSync(github, "utf8"));
  const banner = `NOTE: the role below is a GitHub Copilot agent definition (${github.slice(cwd.length + 1)}), not a native Claude Code subagent. Follow it as plain markdown; tool names in it do not apply, and only the tools this session grants are available.`;
  return { native: false, appendPrompt: `${banner}\n\n${body.trim()}` };
}

export function claudeArgs({ role, prompt, tools, allow = [], deny = [], cwd, settingsFile, mcpConfigFile,
  mcp = null, readDirs = [], model, maxCostUsd }) {
  const builtin = mapTools(tools);
  const mcpAllow = (mcp?.readTools ?? []).map(tool => `mcp__serviceforge__${tool}`);
  const mcpDeny = (mcp?.denyTools ?? []).map(tool => `mcp__serviceforge__${tool}`);
  const allowed = unique([...builtin.filter(tool => READ_TOOLS.has(tool)), ...translateAll(allow, cwd), ...mcpAllow]);
  const denied = unique([...translateAll([...BASE_DENY, ...deny], cwd), ...mcpDeny, "Bash", "WebFetch", "WebSearch"]);
  const args = ["-p", prompt, "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--permission-mode", "dontAsk", "--permission-prompts", "none", "--setting-sources", "project",
    "--settings", settingsFile, "--strict-mcp-config", "--mcp-config", mcpConfigFile,
    "--tools", ...builtin, "--allowedTools", ...allowed, "--disallowedTools", ...denied,
    "--exclude-dynamic-system-prompt-sections", "--disable-slash-commands"];
  if (role?.native) args.push("--agent", role.agent);
  else if (role?.appendPrompt) args.push("--append-system-prompt", role.appendPrompt);
  if (model) args.push("--model", model);
  if (maxCostUsd) args.push("--max-budget-usd", String(maxCostUsd));
  for (const dir of readDirs) args.push("--add-dir", dir);
  return args;
}

const textOf = content => (typeof content === "string" ? content
  : Array.isArray(content) ? content.map(part => part?.text ?? "").join("\n") : JSON.stringify(content ?? ""));

export function summarizeClaudeUsage(result) {
  if (!result) return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, requests: 0, total: 0, uncachedInput: 0, aiCredits: 0, lastCallInputTokens: 0, costUsd: 0 };
  const usage = result.usage ?? {};
  const fresh = usage.input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const input = fresh + cacheRead + cacheWrite; // Anthropic reports cache tokens outside input_tokens
  const output = usage.output_tokens ?? 0;
  return { input, output, cacheRead, cacheWrite, requests: result.num_turns ?? 0, total: input + output,
    uncachedInput: fresh + cacheWrite, aiCredits: 0, lastCallInputTokens: 0, costUsd: Number(result.total_cost_usd ?? 0) };
}

export async function runClaude({ bin = process.env.CLAUDE_BIN || "claude", cwd, stageDir, attempt, agent, prompt,
  tools, allow = [], deny = [], limits = {}, model, extraArgs = [], mcp = null, readDirs = [] }) {
  const prefix = join(stageDir, `attempt-${attempt}`);
  const eventsFile = `${prefix}-events.jsonl`;
  writeFileSync(`${prefix}-prompt.md`, prompt);

  const role = resolveRole({ cwd, agent });
  const settingsFile = `${prefix}-claude-settings.json`;
  const mcpConfigFile = `${prefix}-claude-mcp.json`;
  writeFileSync(settingsFile, JSON.stringify(claudeHookSettings({ cwd }), null, 2));
  const mcpSource = mcp?.configPath ? JSON.parse(readFileSync(mcp.configPath, "utf8")) : { mcpServers: {} };
  writeFileSync(mcpConfigFile, JSON.stringify(claudeMcpConfig(mcpSource), null, 2));

  const events = { messages: new Set(), toolCalls: [], writes: [], hookDenials: [], permissionDenials: [], result: null, tokens: 0 };
  const seenTools = new Set();
  const onLine = line => {
    let event;
    try { event = JSON.parse(line); } catch { return ""; }
    if (event.type === "assistant" && event.message) {
      const id = event.message.id;
      if (id && !events.messages.has(id)) {
        events.messages.add(id);
        const usage = event.message.usage ?? {};
        events.tokens += (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.output_tokens ?? 0);
        if (limits.maxModelCalls && events.messages.size > limits.maxModelCalls) return `model-call limit ${limits.maxModelCalls} exceeded`;
        if (limits.maxTokens && events.tokens > limits.maxTokens) return `token limit ${limits.maxTokens} exceeded`;
      }
      for (const block of event.message.content ?? []) {
        if (block.type !== "tool_use" || seenTools.has(block.id)) continue;
        seenTools.add(block.id);
        events.toolCalls.push(block.name);
        if (WRITE_TOOL_NAMES.has(block.name)) {
          events.writes.push({ id: block.id, tool: block.name, path: block.input?.file_path ?? block.input?.notebook_path ?? "", args: block.input ?? {} });
        }
      }
    } else if (event.type === "user" && Array.isArray(event.message?.content)) {
      for (const block of event.message.content) {
        if (block.type !== "tool_result") continue;
        const text = textOf(block.content);
        const blocked = block.is_error === true || (block.is_error === undefined && /denied|blocked/i.test(text));
        const write = events.writes.find(item => item.id === block.tool_use_id);
        if (write) write.succeeded = !blocked;
        if (blocked) {
          if (/hook|Secrets scan blocked/i.test(text)) events.hookDenials.push(text.slice(0, 500));
          else if (/permission|denied|not allowed|not permitted/i.test(text)) events.permissionDenials.push(text.slice(0, 500));
        }
      }
    } else if (event.type === "permission_denied") {
      events.permissionDenials.push(String(event.message ?? event.reason ?? event.tool_name ?? JSON.stringify(event)).slice(0, 500));
    } else if (event.type === "result") events.result = event;
    return "";
  };

  const args = claudeArgs({ role, prompt, tools, allow, deny, cwd, settingsFile, mcpConfigFile, mcp, readDirs, model, maxCostUsd: limits.maxCostUsd })
    .concat(extraArgs);
  const run = await runCommand(bin, args, { cwd, timeoutMs: (limits.timeoutSec ?? 0) * 1000, logFile: eventsFile, onLine });

  const result = events.result;
  for (const denial of result?.permission_denials ?? []) {
    const note = typeof denial === "string" ? denial : `${denial.tool_name ?? "tool"} denied`;
    if (!events.permissionDenials.includes(note)) events.permissionDenials.push(note);
  }
  const failedResult = Boolean(result) && (result.is_error === true || (result.subtype && result.subtype !== "success"));
  let exitCode = run.code;
  let errorTail = "";
  if (exitCode !== 0 || failedResult) {
    if (exitCode === 0) exitCode = 1;
    const stderrLines = run.tail.split("\n").filter(text => { try { return !JSON.parse(text)?.type; } catch { return text.trim() !== ""; } });
    errorTail = [...stderrLines.slice(-6), ...(result ? [`${result.subtype ?? "error"}: ${textOf(result.result)}`] : [])].join("\n").slice(-1500);
  }
  const usage = summarizeClaudeUsage(result);
  usage.requests = usage.requests || events.messages.size;
  return {
    host: "claude", exitCode, killedReason: run.killedReason, spawnError: run.spawnError ?? false, errorTail,
    finalMessage: typeof result?.result === "string" ? result.result : "",
    modelCalls: events.messages.size, toolCalls: events.toolCalls, writes: events.writes,
    hookDenials: events.hookDenials, permissionDenials: events.permissionDenials,
    usage, usageReported: Boolean(result), costUsd: usage.costUsd, costReported: result?.total_cost_usd !== undefined,
    nonNativeRole: !role.native, transcript: existsSync(eventsFile) ? eventsFile : ""
  };
}
