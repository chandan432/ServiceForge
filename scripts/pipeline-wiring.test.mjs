// Structural check that every pipeline stage is wired: agents, prompts,
// checklist, hook, specs, reports and referenced files. Run from any directory:
//   node --test scripts/pipeline-wiring.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { CHECKLIST_IDS, validateReviewReport, validateSpec } from "../pipeline/runner/lib/validators.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = path => readFileSync(join(root, path), "utf8");
const list = (dir, suffix) => readdirSync(join(root, dir)).filter(name => name.endsWith(suffix)).map(name => `${dir}/${name}`);

function frontmatter(path) {
  const match = read(path).match(/^---\n([\s\S]*?)\n---/);
  assert.ok(match, `${path} has YAML frontmatter`);
  return Object.fromEntries(match[1].split("\n")
    .map(line => line.match(/^([\w-]+):\s*(.*)$/)).filter(Boolean)
    .map(([, key, value]) => [key, value.trim().replace(/^["']|["']$/g, "")]));
}

const pipelineDocs = [
  "AGENTS.md", "CLAUDE.md", "README.md", "pipeline/orchestration.md",
  ".github/copilot-instructions.md", ".github/instructions/review-checklist.instructions.md",
  "docs/README.md", "docs/demo-runbook.md",
  ...list(".github/agents", ".agent.md"), ...list(".github/prompts", ".prompt.md")
];

test("every repository path referenced by the pipeline documents exists", () => {
  const missing = [];
  for (const doc of pipelineDocs) {
    for (const [, token] of read(doc).matchAll(/`([^`\s]+)`/g)) {
      const path = token.replace(/[),.:;]+$/, "");
      const looksLikePath = /^(\.github|\.claude|\.vscode|pipeline|docs|memory_pipeline|dispatcher-mcp|backend|frontend|scripts)\//.test(path)
        || /^(AGENTS|CLAUDE|README)\.md$/.test(path);
      if (!looksLikePath || /[<>*]|feature-N|\.\.\./.test(path)) continue;
      if (!existsSync(join(root, path))) missing.push(`${doc}: ${path}`);
    }
    for (const [, target] of read(doc).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|#|file:)/.test(target)) continue;
      const path = decodeURIComponent(target.split("#")[0]);
      if (path.includes("training/")) continue;
      if (path && !existsSync(resolve(join(root, dirname(doc)), path))) missing.push(`${doc}: link ${target}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("orchestration defines every stage in order", () => {
  const text = read("pipeline/orchestration.md");
  const stages = ["### Memory read", "### 1 — BA", "### 2 — Design", "### 3 — Developer", "### 4 — Tester",
    "### 5 — Independent review", "### 6 — Memory write", "### 7 — PR"];
  const positions = stages.map(stage => text.indexOf(stage));
  positions.forEach((position, index) => assert.ok(position >= 0, `missing ${stages[index]}`));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test("Copilot agents have valid frontmatter and the reviewer is read-only", () => {
  const names = new Map();
  for (const path of list(".github/agents", ".agent.md")) {
    const meta = frontmatter(path);
    for (const key of ["name", "description", "tools"]) assert.ok(meta[key], `${path} ${key}`);
    names.set(meta.name, path);
  }
  for (const stage of ["orchestrator", "ba-agent", "design-agent", "developer-agent", "tester-agent", "review-agent"]) {
    assert.ok(names.has(stage), `missing agent ${stage}`);
  }
  const review = read(names.get("review-agent"));
  const reviewTools = frontmatter(names.get("review-agent")).tools.replace(/[\s\[\]']/g, "").split(",");
  assert.deepEqual(reviewTools.filter(tool => !["read", "search"].includes(tool)),
    ["serviceforge/get_part_stock", "serviceforge/get_technician_availability"], "reviewer may only add read-only MCP tools");
  assert.match(review, /explicitly read\s+`\.github\/instructions\/review-checklist\.instructions\.md`/);
  for (const stage of ["ba-agent", "developer-agent"]) {
    assert.match(read(names.get(stage)), /memory_pipeline\.pipeline_step retrieve --role/);
  }
});

test("each prompt targets an existing custom agent with the current frontmatter key", () => {
  const agentNames = new Set(list(".github/agents", ".agent.md").map(path => frontmatter(path).name));
  for (const path of list(".github/prompts", ".prompt.md")) {
    const meta = frontmatter(path);
    assert.equal(meta.mode, undefined, `${path} uses deprecated mode:`);
    assert.ok(agentNames.has(meta.agent), `${path} agent ${meta.agent} not found`);
  }
});

const checklistIds = CHECKLIST_IDS;

test("review checklist has five areas, sixteen items and a profile for every reviewed feature", () => {
  const path = ".github/instructions/review-checklist.instructions.md";
  const text = read(path);
  assert.ok(frontmatter(path).applyTo.includes(".github/agents/review-agent.agent.md"));
  assert.equal((text.match(/^## [1-5]\. /gm) ?? []).length, 5);
  const generic = text.split("## Feature profiles")[0];
  assert.deepEqual([...generic.matchAll(/^- ([A-Z]+-\d):/gm)].map(match => match[1]), checklistIds);
  assert.match(text, /S-1: Secrets-scan hook reported clean for this diff/);
  for (const report of list("docs/reviews", ".md")) {
    const feature = report.match(/feature-(\d+)-/)[1];
    assert.match(text, new RegExp(`### Feature ${feature} — `), `no checklist profile for ${report}`);
  }
});

test("saved review reports meet the review output contract", () => {
  for (const report of list("docs/reviews", ".md")) {
    const result = validateReviewReport(read(report));
    assert.deepEqual(result.errors, [], report);
  }
});

test("secrets hook is registered before tool use with an existing script", () => {
  const config = JSON.parse(read(".github/hooks/secrets-scan.json"));
  assert.equal(config.version, 1);
  const [hook] = config.hooks.preToolUse;
  assert.equal(hook.type, "command");
  for (const shell of ["bash", "powershell"]) {
    const script = hook[shell].match(/node (\S+)/)[1];
    assert.ok(existsSync(join(root, script)), `${shell} script ${script}`);
  }
});

test("every feature spec meets the spec contract", () => {
  for (const spec of list("pipeline/features", ".md")) assert.deepEqual(validateSpec(read(spec)).errors, [], spec);
});

test("runner config: every pipeline stage exists, has limits, and agent stages name real agents", () => {
  const config = JSON.parse(read("pipeline/runner/pipeline.config.json"));
  const agentNames = new Set(list(".github/agents", ".agent.md").map(path => frontmatter(path).name));
  for (const [name, pipeline] of Object.entries(config.pipelines)) {
    for (const id of pipeline.stages) {
      const stage = config.stages[id];
      assert.ok(stage, `${name}: unknown stage ${id}`);
      assert.ok(stage.limits?.maxAttempts >= 1, `${id} needs maxAttempts`);
      if (stage.type === "agent") {
        assert.ok(agentNames.has(stage.agent), `${id}: agent ${stage.agent} not found`);
        for (const key of ["timeoutSec", "maxTokens", "maxAiCredits", "maxCostUsd", "maxModelCalls"]) assert.ok(stage.limits[key] > 0, `${id} needs ${key}`);
        assert.ok(stage.tools.length && !stage.tools.includes("bash"), `${id} must scope tools and never get bash`);
        if (stage.readRunDir) assert.ok(!stage.tools.some(tool => ["create", "edit"].includes(tool)), `${id}: run-folder access is for read-only agents`);
      }
    }
  }
});

test("CI runs the pipeline controls and every test suite", () => {
  const workflow = read(".github/workflows/feature2-validation.yml");
  for (const command of ["scripts/pipeline-wiring.test.mjs", ".github/hooks/secrets-scan.test.mjs", "pipeline/runner/test/runner.test.mjs", "pipeline/runner/test/hosts.test.mjs", "pipeline/runner/test/stages.test.mjs",
    "pipeline/runner/test/attestation.test.mjs", "pipeline/runner/test/evidence.test.mjs", "pipeline/runner/test/publish.test.mjs", "pipeline/runner/test/re-stages.test.mjs", "pipeline/runner/test/re-cli.test.mjs",
    "memory_pipeline.test_pipeline", "./mvnw -B test", "dispatcher-mcp/test/feature-4.test.mjs"]) {
    assert.ok(workflow.includes(command), `workflow does not run ${command}`);
  }
});

test("every committed memory record cites a source and evidence that exist in the repository", () => {
  const store = JSON.parse(read("memory_pipeline/memory_store.json"));
  assert.ok(store.records.length > 0);
  const problems = [];
  for (const record of store.records) {
    for (const field of ["source_path", "evidence_ref"]) {
      const path = record[field];
      if (!path) continue;
      if (path.startsWith(".pipeline-runs/")) problems.push(`${record.id}: ${field} cites an ignored run folder (${path})`);
      else if (!existsSync(join(root, path))) problems.push(`${record.id}: ${field} ${path} does not exist`);
    }
    if (record.status === "active" && record.type_tag === "lesson" && !record.evidence_ref && !record.approval_ref) {
      problems.push(`${record.id}: an active lesson needs evidence or an approval reference`);
    }
  }
  assert.deepEqual(problems, []);
});

test("Claude Code has every SDLC role, a read-only reviewer and a blocking secrets hook", () => {
  for (const role of ["orchestrator", "ba-agent", "design-agent", "developer-agent", "tester-agent", "review-agent"]) {
    assert.equal(frontmatter(`.claude/agents/${role}.md`).name, role, role);
  }
  assert.deepEqual(frontmatter(".claude/agents/review-agent.md").tools.split(/,\s*/),
    ["Read", "Grep", "Glob", "mcp__serviceforge__get_part_stock", "mcp__serviceforge__get_technician_availability"]);
  assert.ok(!read(".claude/agents/review-agent.md").split("\n")[3].includes("reserve_part_for_job"), "the reviewer must never get the write tool");
  const claudeServer = JSON.parse(read(".mcp.json")).mcpServers.serviceforge;
  const vscodeServer = JSON.parse(read(".vscode/mcp.json")).servers.serviceforge;
  assert.equal(claudeServer.command, vscodeServer.command);
  assert.equal(claudeServer.env.SERVICEFORGE_BASE_URL, vscodeServer.env.SERVICEFORGE_BASE_URL);
  assert.ok(vscodeServer.args[0].endsWith(claudeServer.args[0]), "both hosts must start the same dispatcher server entry point");
  assert.match(read(".claude/rules/review-checklist-rule.md"), /\.github\/instructions\/review-checklist\.instructions\.md/);
  assert.match(read("CLAUDE.md"), /review-checklist-rule\.md/);
  assert.match(read(".claude/agents/review-agent.md"), /read `\.github\/instructions\/review-checklist\.instructions\.md`/);
  const [entry] = JSON.parse(read(".claude/settings.json")).hooks.PreToolUse;
  assert.match(entry.matcher, /Write/);
  assert.match(entry.matcher, /Edit/);
  const command = entry.hooks[0].command;
  assert.match(command, /secrets-scan\.mjs" --host claude$/);
  const run = spawnSync("sh", ["-c", command], { env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: "utf8",
    input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: "x.txt", content: "ghp_" + "X".repeat(36) } }) });
  assert.equal(run.status, 2, "exit 2 blocks the write in Claude Code");
});

const pluginDirs = ["plugins/review-tools-claude", "plugins/review-tools-copilot"];
const walk = dir => readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]);

test("C3 plugins have manifests, versions, README and an inventory that lists every file", () => {
  const claude = JSON.parse(read("plugins/review-tools-claude/.claude-plugin/plugin.json"));
  const copilot = JSON.parse(read("plugins/review-tools-copilot/plugin.json"));
  for (const manifest of [claude, copilot]) {
    for (const key of ["name", "description", "version"]) assert.ok(manifest[key], key);
  }
  assert.ok(claude.author?.name, "Claude manifest needs an author");
  assert.equal(claude.version, copilot.version, "both plugins ship the same version");
  assert.ok(!existsSync(join(root, "plugins/review-tools-copilot/.claude-plugin")), "only Claude's manifest lives in .claude-plugin");
  for (const dir of pluginDirs) {
    const inventory = read(`${dir}/PLUGIN_INVENTORY.md`);
    assert.match(read(`${dir}/README.md`), /Install and test/);
    for (const file of walk(dir).map(path => path.slice(dir.length + 1))) {
      assert.ok(inventory.includes(`\`${file}\``), `${dir} inventory is missing ${file}`);
    }
  }
});

test("C3 plugins stay portable, share one skill text and one set of secret patterns, and ship no application code or secrets", () => {
  for (const skill of ["create-pr", "review-pr"]) {
    assert.equal(read(`plugins/review-tools-claude/skills/${skill}/SKILL.md`), read(`plugins/review-tools-copilot/skills/${skill}/SKILL.md`), `${skill} skill drifted between plugins`);
  }
  const patterns = text => text.match(/const patterns = \[[\s\S]*?\n\];/)[0];
  for (const dir of pluginDirs) {
    assert.equal(patterns(read(`${dir}/scripts/secrets-scan.mjs`)), patterns(read(".github/hooks/secrets-scan.mjs")), `${dir} secret patterns differ from the repository hook`);
    for (const file of walk(dir)) {
      assert.ok(!/^plugins\/[^/]+\/(backend|frontend|dispatcher-mcp|docs|training|pipeline)\//.test(file), `application or evidence file in plugin: ${file}`);
      const text = read(file);
      if (!file.endsWith("scripts/secrets-scan.mjs")) { // the scanner legitimately contains the patterns it searches for
        assert.ok(!/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|PRIVATE KEY-----/.test(text), `credential-like text in ${file}`);
      }
      assert.ok(!/\/Users\/|C:\\\\Users/.test(text), `absolute local path in ${file}`);
    }
  }
  for (const file of [".mcp.json", "plugins/review-tools-claude/.mcp.json", "plugins/review-tools-copilot/.mcp.json", ".vscode/mcp.json"]) {
    const github = (JSON.parse(read(file)).mcpServers ?? JSON.parse(read(file)).servers).github;
    assert.equal(github.url, "https://api.githubcopilot.com/mcp/", file);
    assert.match(github.headers.Authorization, /^Bearer \$\{(env:|input:)?[A-Za-z_]+\}$/, `${file} must use a token placeholder`);
  }
});

test("C3 PR reviewer is read-only apart from the pending review and loads the C2 checklist by path", () => {
  const forbidden = /merge_pull_request|create_pull_request|update_pull_request|push_files|create_or_update_file|create_branch/;
  for (const file of ["plugins/review-tools-claude/agents/pr-reviewer.md", "plugins/review-tools-copilot/agents/pr-reviewer.agent.md"]) {
    const tools = frontmatter(file).tools;
    assert.ok(!forbidden.test(tools), `${file} grants a write tool`);
    for (const tool of ["pull_request_read", "pull_request_review_write", "add_comment_to_pending_review"]) assert.ok(tools.includes(tool), `${file} lacks ${tool}`);
    assert.ok(!/Write|Edit|Bash|execute|edit/.test(tools.replace(/pull_request_review_write/g, "")), `${file} has an edit or shell tool`);
    assert.match(read(file), /\.github\/instructions\/review-checklist\.instructions\.md/);
  }
  const review = read("plugins/review-tools-claude/skills/review-pr/SKILL.md");
  for (const step of ['method: "create"', "add_comment_to_pending_review", 'method: "submit_pending"']) assert.ok(review.includes(step), step);
  assert.match(read("plugins/review-tools-claude/skills/create-pr/SKILL.md"), /draft: true/);
  assert.match(read("plugins/review-tools-claude/skills/create-pr/SKILL.md"), /disable-model-invocation: true/);
});

test("the C3 run script is deliberate, keeps the token out of files and process lists, and never merges", () => {
  const script = read("scripts/c3-run.sh");
  const check = spawnSync("bash", ["-n", join(root, "scripts/c3-run.sh")], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.match(script, /read -r answer/);
  assert.match(script, /"\$answer" = "yes"/, "a typed yes is required before any remote step");
  assert.match(script, /--max-budget-usd/);
  assert.match(script, /--permission-mode dontAsk/);
  assert.match(script, /curl -sS -K -/, "the token goes through curl's stdin config, not argv");
  assert.match(script, /mcp__github__merge_pull_request/, "merge is explicitly denied");
  assert.ok(!/\bset -x\b/.test(script), "never trace commands that carry the token");
  assert.ok(!/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}/.test(script), "no token literal");
  const dry = spawnSync("bash", [join(root, "scripts/c3-run.sh"), "--dry-run", "--head", "test-head", "--base", "test-base"], { cwd: root, encoding: "utf8" });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /DRY RUN: no token read, no network, no model call/);
  assert.match(dry.stdout, /test-head -> test-base\s+\(draft: true\)/);
  assert.match(dry.stdout, /confirm=yes/);
});

test("the new-feature pipeline publishes a draft PR after the review and before the gate, and has no merge stage", () => {
  const config = JSON.parse(read("pipeline/runner/pipeline.config.json"));
  const order = config.pipelines["new-feature"].stages ?? config.pipelines["new-feature"];
  const ids = order.map(stage => (typeof stage === "string" ? stage : stage.id));
  assert.ok(ids.indexOf("review") < ids.indexOf("memory-write") && ids.indexOf("memory-write") < ids.indexOf("publish") && ids.indexOf("publish") < ids.indexOf("ship-gate"), ids.join(" > "));
  assert.equal(config.stages.publish.type, "publish");
  assert.ok(!ids.some(id => /merge/i.test(id)), "no merge stage");
});

test("the reverse-engineering and target-design pipelines keep their gates in order and never skip a human sign-off", () => {
  const config = JSON.parse(read("pipeline/runner/pipeline.config.json"));
  const idx = (list, id) => { const i = list.indexOf(id); assert.ok(i >= 0, `${id} is missing from ${list.join(" > ")}`); return i; };
  const e1 = config.pipelines["reverse-engineer"].stages;
  for (const [before, after] of [["scan-docs", "analyse"], ["analyse", "specify"], ["specify", "scope-approval"], ["scope-approval", "scope-record"], ["scope-record", "c4-as-is"], ["test-baseline", "lock"],
    ["lock", "architecture-approval"], ["citations", "architecture-approval"], ["architecture-approval", "architecture-record"], ["architecture-record", "lock-verify"], ["lock-verify", "publish-re"]]) {
    assert.ok(idx(e1, before) < idx(e1, after), `${before} must come before ${after}`);
  }
  const e2 = config.pipelines["target-design"].stages;
  assert.equal(e2[idx(e2, "worktree") + 1], "prerequisites", "the prerequisite gate runs before any design work");
  for (const [before, after] of [["prerequisites", "architecture"], ["architecture", "target-approval"], ["target-approval", "target-record"], ["target-record", "plan"], ["plan", "stories"], ["stories", "publish-e2"]]) {
    assert.ok(idx(e2, before) < idx(e2, after), `${before} must come before ${after}`);
  }
  assert.equal(config.stages["publish-re"].kind, "reverse-engineering");
  assert.equal(config.stages["publish-e2"].kind, "target-design");
  assert.deepEqual(config.stages.prerequisites.approvedGates, ["modernization/gates/scope-gate.md", "modernization/gates/architecture-gate.md"]);
  assert.equal(config.stages.prerequisites.verifyLocks, true);
});

test("every agent the modernization stages use exists on both surfaces, validators are read-only, and every skill they load exists", () => {
  const config = JSON.parse(read("pipeline/runner/pipeline.config.json"));
  const used = [];
  for (const stage of Object.values(config.stages)) {
    if (stage.type === "agent" && stage.phase) used.push({ agent: stage.agent, writes: true, skills: stage.skills });
    if (stage.type === "scored-loop") { used.push({ agent: stage.producer.agent, writes: true, skills: stage.skills }); used.push({ agent: stage.validator.agent, writes: false, skills: [] }); }
  }
  assert.ok(used.length >= 12, "the modernization stages use their agents");
  for (const { agent, writes, skills } of used) {
    const claude = read(`.claude/agents/${agent}.md`);
    assert.ok(read(`.github/agents/${agent}.agent.md`), `${agent} has no Copilot surface`);
    const tools = (claude.match(/^tools:\s*(.+)$/m) ?? [])[1] ?? "";
    if (!writes) assert.ok(!/\b(Write|Edit|Bash|MultiEdit)\b/.test(tools), `validator ${agent} must be read-only, has: ${tools}`);
    for (const skill of skills ?? []) assert.ok(read(`.claude/skills/${skill}/SKILL.md`), `skill ${skill} is missing`);
  }
});

test("the frozen checkpoint tag exists and the deterministic tools read from it, never from the working tree", () => {
  const tag = spawnSync("git", ["rev-parse", "--verify", "legacy-frozen-v1^{commit}"], { cwd: root, encoding: "utf8" });
  assert.equal(tag.status, 0, "git tag legacy-frozen-v1 is missing");
  assert.match(tag.stdout.trim(), /^[0-9a-f]{40}$/);
  const snapshot = read("scripts/re/lib/snapshot.mjs");
  assert.match(snapshot, /git\("show", `\$\{REF\}:\$\{file\}`\)/, "files are read with git show at the tag");
  for (const tool of ["census", "deps", "security", "graph", "dead-code", "coverage-map", "cite-check"]) {
    assert.ok(!/readFileSync\([^)]*(backend|frontend|dispatcher-mcp)\//.test(read(`scripts/re/${tool}.mjs`)), `${tool}.mjs must not read subject files from the working tree`);
  }
});

test("every modernization stage's file requirements can actually be met, so a pipeline never loops on an unsatisfiable contract", () => {
  const config = JSON.parse(read("pipeline/runner/pipeline.config.json"));
  for (const [id, stage] of Object.entries(config.stages)) {
    if (!stage.artifacts) continue;
    const literal = stage.artifacts.filter(path => !path.includes("*")).length + (stage.extras ?? []).length;
    const hasGlob = stage.artifacts.some(path => path.includes("*"));
    if (stage.minFiles && !hasGlob) assert.ok(literal >= stage.minFiles, `${id}: minFiles ${stage.minFiles} exceeds the ${literal} files its contract names`);
    // Every main artifact needs a 'Required headings' block in a listed skill, unless it is declared an extra.
    for (const path of stage.artifacts) {
      const doc = path.slice((stage.docRoot ?? "").length);
      const found = (stage.skills ?? []).some(skill => {
        const text = read(`.claude/skills/${skill}/SKILL.md`);
        return [...text.matchAll(/```\s*\nRequired headings \(([^)]*)\)/g)].some(m => {
          const name = m[1].split(",")[0].trim();
          return /^(every section|each scenario file|each lld-spec)/.test(name) ? /(0[0-9]-|\*)/.test(doc) || doc.includes("lld-specs") || doc.includes("scenarios")
            : new RegExp(`^${name.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/<[^>]+>/g, "[^/]+").replace(/\*/g, ".*")}$`).test(doc) || name === doc.split("/").at(-1);
        });
      });
      if (stage.skills?.length) assert.ok(found, `${id}: no 'Required headings' block covers ${path}; declare it in 'extras' or add the block to a skill`);
    }
  }
});
