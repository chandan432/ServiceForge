// Structural check that every pipeline stage is wired: agents, prompts,
// checklist, hook, specs, reports and referenced files. Run from any directory:
//   node --test scripts/pipeline-wiring.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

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
  const stages = ["### Memory read", "### 1 — BA", "### 2 — Developer", "### 3 — Tester",
    "### 4 — Independent review", "### 5 — Memory write", "### 6 — PR"];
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
  for (const stage of ["ba-agent", "developer-agent", "tester-agent", "review-agent"]) {
    assert.ok(names.has(stage), `missing agent ${stage}`);
  }
  const review = read(names.get("review-agent"));
  assert.equal(frontmatter(names.get("review-agent")).tools.replace(/\s/g, ""), "['read','search']");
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

const checklistIds = ["AC-1", "AC-2", "AC-3", "Q-1", "Q-2", "Q-3", "S-1", "S-2", "S-3", "S-4",
  "C-1", "C-2", "C-3", "D-1", "D-2", "D-3"];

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

test("saved review reports resolve every checklist item and end with a verdict", () => {
  for (const report of list("docs/reviews", ".md")) {
    const text = read(report);
    for (const id of checklistIds) {
      assert.match(text, new RegExp(`\\*\\*${id} — (Pass|Fail|Needs Human Decision)`), `${report} ${id}`);
    }
    assert.match(text.trim().split("\n").at(-1), /Verdict: (Ship|No-Ship)/, report);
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

test("every feature spec follows the spec template", () => {
  for (const spec of list("pipeline/features", ".md")) {
    const text = read(spec);
    for (const field of ["Status", "One-line intent", "Depends on", "In scope", "Out of scope"]) {
      assert.match(text, new RegExp(`\\*\\*${field}\\*\\*`), `${spec} ${field}`);
    }
    assert.match(text, /Definition of Done/, `${spec} Definition of Done`);
    assert.match(text, /^## Artifacts this feature touches/m, `${spec} artifacts`);
  }
});

test("CI runs the pipeline controls and every test suite", () => {
  const workflow = read(".github/workflows/feature2-validation.yml");
  for (const command of ["scripts/pipeline-wiring.test.mjs", ".github/hooks/secrets-scan.test.mjs",
    "memory_pipeline.test_pipeline", "mvn -f backend/pom.xml test", "dispatcher-mcp/test/feature-4.test.mjs"]) {
    assert.ok(workflow.includes(command), `workflow does not run ${command}`);
  }
});
