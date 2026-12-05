// Host adapter tests: Claude Code and Copilot argv guardrails, event parsing,
// limits and recovery signals. Uses fake CLIs only: no network, login or tokens.
//   node --test pipeline/runner/test/hosts.test.mjs
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { agentArgs, runAgent } from "../lib/agent.mjs";
import { CLAUDE_UNVERIFIED, claudeArgs, claudeHookSettings, claudeMcpConfig, resolveRole, translateRule } from "../lib/hosts/claude.mjs";

const fakeClaude = fileURLToPath(new URL("./fake-claude.mjs", import.meta.url));
chmodSync(fakeClaude, 0o755);

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "hosts-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function workspace(t, { native = true, github = true } = {}) {
  const dir = scratch(t);
  if (native) { mkdirSync(join(dir, ".claude/agents"), { recursive: true }); writeFileSync(join(dir, ".claude/agents/review-agent.md"), "---\nname: review-agent\n---\nbody\n"); }
  if (github) { mkdirSync(join(dir, ".github/agents"), { recursive: true }); writeFileSync(join(dir, ".github/agents/review-agent.agent.md"), "---\nname: review-agent\ntools: ['read']\n---\n# Review agent\nYou are read-only.\n"); }
  return dir;
}

async function claude(t, scenario, { limits = {}, env = {}, workspaceOptions, ...options } = {}) {
  const cwd = workspace(t, workspaceOptions);
  Object.assign(process.env, { FAKE_SCENARIO: scenario, ...env });
  t.after(() => { delete process.env.FAKE_SCENARIO; for (const key of Object.keys(env)) delete process.env[key]; });
  const stageDir = scratch(t);
  const result = await runAgent({ host: "claude", bin: fakeClaude, cwd, stageDir, attempt: 1, agent: "review-agent", prompt: "hello",
    tools: ["view"], allow: [], deny: [], limits, ...options });
  return { ...result, cwd, stageDir };
}

const flagValues = (args, flag) => {
  const start = args.indexOf(flag);
  if (start < 0) return [];
  const values = [];
  for (let index = start + 1; index < args.length && !args[index].startsWith("--"); index += 1) values.push(args[index]);
  return values;
};

const base = { role: { native: true, agent: "review-agent" }, prompt: "p", tools: ["view", "grep", "glob"], cwd: "/work/tree",
  settingsFile: "s.json", mcpConfigFile: "m.json", mcp: { readTools: ["get_part_stock"], denyTools: ["reserve_part_for_job"] } };

test("claude argv carries every guardrail and never bypasses permissions", () => {
  const args = claudeArgs({ ...base, allow: ["write(pipeline/features/**)"], readDirs: ["/runs/r1"], model: "sonnet", maxCostUsd: 3 });
  for (const flag of ["--verbose", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]) assert.ok(args.includes(flag), flag);
  assert.deepEqual(flagValues(args, "--permission-mode"), ["dontAsk"]);
  assert.deepEqual(flagValues(args, "--permission-prompts"), ["none"]);
  assert.deepEqual(flagValues(args, "--setting-sources"), ["project"]);
  assert.deepEqual(flagValues(args, "--output-format"), ["stream-json"]);
  assert.deepEqual(flagValues(args, "--mcp-config"), ["m.json"]);
  assert.deepEqual(flagValues(args, "--max-budget-usd"), ["3"]);
  assert.deepEqual(flagValues(args, "--add-dir"), ["/runs/r1"]);
  assert.deepEqual(flagValues(args, "--agent"), ["review-agent"]);
  for (const forbidden of ["--bare", "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "bypassPermissions"]) {
    assert.ok(!args.includes(forbidden), `${forbidden} must never be passed`);
  }
  const denied = flagValues(args, "--disallowedTools");
  for (const rule of ["Edit(./.github/**)", "Edit(./.claude/**)", "Edit(./pipeline/rules/**)", "Edit(./pipeline/orchestration.md)",
    "Bash(git push)", "Bash(git push *)", "Bash(rm *)", "Bash(curl *)", "Bash", "WebFetch", "mcp__serviceforge__reserve_part_for_job"]) {
    assert.ok(denied.includes(rule), `deny ${rule}`);
  }
  assert.ok(denied.some(rule => rule.startsWith("Edit(//work/tree/.github/")), "absolute-anchored form is also denied");
});

test("claude: read-only stage gets read tools and read-only MCP tools, no write tools", () => {
  const args = claudeArgs(base);
  assert.deepEqual(flagValues(args, "--tools"), ["Read", "Grep", "Glob"]);
  assert.deepEqual(flagValues(args, "--allowedTools"), ["Read", "Grep", "Glob", "mcp__serviceforge__get_part_stock"]);
  assert.ok(!flagValues(args, "--tools").some(tool => ["Write", "Edit", "Bash"].includes(tool)));
});

test("claude: a writer stage gets Write/Edit tools but only path-scoped allow rules", () => {
  const args = claudeArgs({ ...base, tools: ["view", "create", "edit"], allow: ["write(backend/src/main/**)"], mcp: null });
  assert.deepEqual(flagValues(args, "--tools"), ["Read", "Write", "Edit"]);
  const allowed = flagValues(args, "--allowedTools");
  assert.ok(allowed.includes("Edit(./backend/src/main/**)") && allowed.includes("Read"));
  assert.ok(!allowed.includes("Write") && !allowed.includes("Edit"), "no unscoped write permission");
});

test("rule translation covers the neutral policy language", () => {
  assert.deepEqual(translateRule("shell(rm)", "/w"), ["Bash(rm)", "Bash(rm *)"]);
  assert.deepEqual(translateRule("serviceforge(get_part_stock)", "/w"), ["mcp__serviceforge__get_part_stock"]);
  assert.deepEqual(translateRule("write(a/**)", "/w"), ["Edit(//w/a/**)", "Edit(./a/**)"]);
  assert.throws(() => translateRule("nonsense", "/w"));
  assert.throws(() => claudeArgs({ ...base, tools: ["bash"] }), /no Claude equivalent/);
});

test("hook settings register the repo secrets hook for every write tool in the stage's worktree", () => {
  const settings = claudeHookSettings({ cwd: "/work/tree" });
  const [entry] = settings.hooks.PreToolUse;
  for (const tool of ["Write", "Edit", "MultiEdit", "NotebookEdit"]) assert.ok(entry.matcher.split("|").includes(tool), tool);
  assert.equal(entry.hooks[0].command, "node /work/tree/.github/hooks/secrets-scan.mjs --host claude");
  assert.equal(entry.hooks[0].timeout, 10);
});

test("shared MCP config is converted to Claude's stdio shape", () => {
  const config = claudeMcpConfig({ mcpServers: { serviceforge: { type: "local", command: "node", args: ["x"], env: { A: "1" }, tools: ["*"] } } });
  assert.deepEqual(config, { mcpServers: { serviceforge: { command: "node", args: ["x"], env: { A: "1" } } } });
});

test("claude run: usage, cost, writes with raw args and hook settings are captured", async t => {
  const result = await claude(t, "ok", { env: { FAKE_INPUT_TOKENS: "4000" } });
  assert.equal(result.exitCode, 0);
  assert.equal(result.host, "claude");
  assert.equal(result.finalMessage, "done");
  assert.equal(result.modelCalls, 2);
  assert.deepEqual([result.usage.input, result.usage.output, result.usage.cacheRead, result.usage.uncachedInput], [6000, 10, 2000, 4000]);
  assert.equal(result.costUsd, 0.0123);
  assert.equal(result.usage.costUsd, 0.0123);
  assert.equal(result.costReported, true);
  assert.equal(result.usageReported, true);
  assert.equal(result.nonNativeRole, false);
  assert.equal(result.writes.length, 1);
  assert.deepEqual(result.writes[0].args, { file_path: "/work/out.txt", content: "hello" });
  assert.equal(result.writes[0].succeeded, true);
  assert.ok(result.transcript.endsWith("attempt-1-events.jsonl"));
  const settings = JSON.parse(readFileSync(join(result.stageDir, "attempt-1-claude-settings.json"), "utf8"));
  assert.match(settings.hooks.PreToolUse[0].hooks[0].command, /secrets-scan\.mjs --host claude$/);
});

test("claude run: an empty MCP config is written when the stage has none, so global servers never load", async t => {
  const result = await claude(t, "ok");
  assert.deepEqual(JSON.parse(readFileSync(join(result.stageDir, "attempt-1-claude-mcp.json"), "utf8")), { mcpServers: {} });
});

test("claude run: the stage MCP config is passed through when present", async t => {
  const dir = scratch(t);
  const configPath = join(dir, "mcp.json");
  writeFileSync(configPath, JSON.stringify({ mcpServers: { serviceforge: { type: "local", command: "node", args: ["s"], tools: ["*"] } } }));
  const result = await claude(t, "ok", { mcp: { configPath, readTools: ["get_part_stock"], denyTools: ["reserve_part_for_job"] } });
  assert.deepEqual(JSON.parse(readFileSync(join(result.stageDir, "attempt-1-claude-mcp.json"), "utf8")).mcpServers.serviceforge, { command: "node", args: ["s"] });
});

test("claude run: a hook denial is evidence and the write is marked failed", async t => {
  const result = await claude(t, "hook-deny");
  assert.equal(result.hookDenials.length, 1);
  assert.match(result.hookDenials[0], /Secrets scan blocked write: github-token/);
  assert.equal(result.writes[0].succeeded, false);
  assert.deepEqual(result.permissionDenials, []);
});

test("claude run: permission denials are recorded separately from hook denials", async t => {
  const result = await claude(t, "permission-deny");
  assert.deepEqual(result.hookDenials, []);
  assert.ok(result.permissionDenials.length >= 1);
  assert.equal(result.writes[0].succeeded, false);
});

test("claude run: a tool_result without is_error counts as success unless it says denied", async t => {
  assert.equal((await claude(t, "unknown-error-flag")).writes[0].succeeded, true);
});

test("claude run: unreported cost and a missing result event are flagged, not invented", async t => {
  const noCost = await claude(t, "no-cost");
  assert.equal(noCost.costReported, false);
  assert.equal(noCost.costUsd, 0);
  assert.equal(noCost.usageReported, true);
  const noResult = await claude(t, "no-result");
  assert.equal(noResult.usageReported, false);
  assert.equal(noResult.costReported, false);
  assert.equal(noResult.finalMessage, "");
});

test("claude run: a budget stop is a failure naming the subtype", async t => {
  const result = await claude(t, "budget-exceeded");
  assert.notEqual(result.exitCode, 0);
  assert.match(result.errorTail, /error_max_budget_usd/);
  assert.equal(result.costUsd, 5.01);
});

test("claude run: model-call, time and token limits kill the process", async t => {
  assert.match((await claude(t, "loop", { limits: { maxModelCalls: 5, timeoutSec: 20 } })).killedReason, /model-call limit 5 exceeded/);
  const started = Date.now();
  assert.match((await claude(t, "sleep", { limits: { timeoutSec: 1 } })).killedReason, /time limit 1s exceeded/);
  assert.ok(Date.now() - started < 8000);
  assert.match((await claude(t, "tokens", { limits: { maxTokens: 100000, timeoutSec: 20 } })).killedReason, /token limit 100000 exceeded/);
});

test("claude run: crash and login failures keep the exit code and tail the stage uses to choose recovery", async t => {
  const crash = await claude(t, "crash");
  assert.equal(crash.exitCode, 2);
  assert.match(crash.errorTail, /upstream 503/);
  const login = await claude(t, "unauthenticated");
  assert.equal(login.exitCode, 1);
  assert.match(login.errorTail, /Not logged in/);
});

test("claude run: a missing binary is reported as a spawn error", async t => {
  const cwd = workspace(t);
  const result = await runAgent({ host: "claude", bin: join(cwd, "does-not-exist"), cwd, stageDir: scratch(t), attempt: 1, agent: "review-agent", prompt: "p", tools: ["view"] });
  assert.equal(result.spawnError, true);
});

test("role resolution: native agent file is used; the .github agent is a flagged plain-markdown fallback", async t => {
  const native = resolveRole({ cwd: workspace(t), agent: "review-agent" });
  assert.deepEqual(native, { native: true, agent: "review-agent" });
  const fallbackDir = workspace(t, { native: false });
  const fallback = resolveRole({ cwd: fallbackDir, agent: "review-agent" });
  assert.equal(fallback.native, false);
  assert.match(fallback.appendPrompt, /Copilot agent definition[\s\S]*plain markdown/);
  assert.match(fallback.appendPrompt, /You are read-only\./);
  assert.ok(!fallback.appendPrompt.includes("tools: ['read']"), "frontmatter is stripped");
  const result = await claude(t, "ok", { workspaceOptions: { native: false } });
  assert.equal(result.nonNativeRole, true);
  assert.throws(() => resolveRole({ cwd: workspace(t, { native: false, github: false }), agent: "review-agent" }),
    error => error.kind === "fatal" && /\.claude\/agents\/review-agent\.md.*\.github\/agents\/review-agent\.agent\.md/.test(error.message));
});

test("every claude detail that is not verified against the local CLI is listed in one place", () => {
  assert.ok(CLAUDE_UNVERIFIED.length >= 5);
  assert.ok(CLAUDE_UNVERIFIED.every(item => typeof item === "string" && item.length > 20));
});

test("copilot host: argv for the same inputs is unchanged and the MCP/read-dir inputs map to the old flags", async t => {
  const args = agentArgs({ agent: "review-agent", prompt: "p", tools: ["view", "serviceforge-get_part_stock"], allow: ["serviceforge(get_part_stock)"],
    deny: ["serviceforge(reserve_part_for_job)"], usageFile: "u", transcriptFile: "t", maxAiCredits: 30 });
  assert.deepEqual(args.slice(0, 4), ["-p", "p", "--agent", "review-agent"]);
  for (const flag of ["--no-ask-user", "--trust-folder", "--disable-builtin-mcps"]) assert.ok(args.includes(flag), flag);
  assert.deepEqual(flagValues(args, "--max-ai-credits"), ["30"]);
  const log = join(scratch(t), "args.jsonl");
  Object.assign(process.env, { FAKE_ARGS_LOG: log });
  t.after(() => delete process.env.FAKE_ARGS_LOG);
  const fakeCopilot = fileURLToPath(new URL("./fake-copilot.mjs", import.meta.url));
  chmodSync(fakeCopilot, 0o755);
  const dir = scratch(t);
  const result = await runAgent({ bin: fakeCopilot, cwd: dir, stageDir: dir, attempt: 1, agent: "review-agent", prompt: "hello", tools: ["view"],
    mcp: { configPath: "/cfg.json", readTools: ["get_part_stock"], denyTools: ["reserve_part_for_job"] }, readDirs: ["/runs/r1"] });
  assert.equal(result.host, "copilot");
  assert.equal(result.costReported, false);
  assert.equal(result.nonNativeRole, false);
  const logged = JSON.parse(readFileSync(log, "utf8").trim().split("\n").at(-1));
  assert.deepEqual(flagValues(logged, "--available-tools"), ["view", "serviceforge-get_part_stock"]);
  assert.deepEqual(flagValues(logged, "--additional-mcp-config"), ["@/cfg.json"]);
  assert.deepEqual(flagValues(logged, "--add-dir"), ["/runs/r1"]);
  const allows = logged.flatMap((arg, index) => (arg === "--allow-tool" ? [logged[index + 1]] : []));
  const denies = logged.flatMap((arg, index) => (arg === "--deny-tool" ? [logged[index + 1]] : []));
  assert.ok(allows.includes("serviceforge(get_part_stock)"));
  assert.ok(denies.includes("serviceforge(reserve_part_for_job)") && denies.includes("shell(git push)"));
});

test("unknown hosts are rejected", async t => {
  await assert.rejects(runAgent({ host: "gemini", cwd: scratch(t) }), /unknown agent host/);
});
