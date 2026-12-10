// Publish stage: after the review, commit the worktree's output on its own pipeline/<run-id> branch, push ONLY that
// branch, and open a DRAFT pull request whose description is built from the run's evidence. There is deliberately no
// merge code anywhere in this file: merging stays a human decision. Opt-in per run with --publish.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StageError } from "./engine.mjs";
import { runCommand } from "./process.mjs";

// Only these folders are committed; anything else a stage left behind is reported, never added.
export const PUBLISH_PATHS = ["modernization", "backend/src", "frontend/src", "frontend/test", "dispatcher-mcp/src", "dispatcher-mcp/test",
  "pipeline/features", "pipeline/design", "pipeline/decisions", "pipeline/qa", "docs/reviews"];

// The token comes from the environment or the macOS Keychain item "github-mcp-pat". It is only ever used as a header
// value inside this process, and is never logged, written to a file or placed on a command line.
export function readToken(env = process.env, platform = process.platform) {
  if (env.GITHUB_PERSONAL_ACCESS_TOKEN) return env.GITHUB_PERSONAL_ACCESS_TOKEN;
  if (platform !== "darwin") return "";
  try {
    return execFileSync("security", ["find-generic-password", "-a", env.USER ?? "", "-s", "github-mcp-pat", "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { return ""; }
}

export const repoSlug = url => url.trim().replace(/^(https:\/\/github\.com\/|git@github\.com:)/, "").replace(/\.git$/, "");

const tryJson = path => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };
const tryText = path => { try { return readFileSync(path, "utf8"); } catch { return ""; } };

async function git(cwd, ...args) {
  const result = await runCommand("git", args, { cwd, env: { GIT_TERMINAL_PROMPT: "0" }, timeoutMs: 120000 });
  if (result.code !== 0) throw new StageError("fatal", `git ${args.join(" ")} failed: ${result.tail.trim().split("\n").slice(-3).join(" ")}`);
  return result.tail.trim();
}

async function api(context, token, method, path, body) {
  const base = context.githubApiBase ?? "https://api.github.com";
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method, signal: AbortSignal.timeout(30000), body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json", "User-Agent": "serviceforge-pipeline" }
    });
  } catch (error) { throw new StageError("transient", `GitHub API unreachable: ${error.message}`); }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (response.status >= 500) throw new StageError("transient", `GitHub API returned ${response.status}`);
  if (!response.ok) {
    const hint = [401, 403, 404].includes(response.status) ? " (check the token: Pull requests read and write on this repository)" : "";
    throw new StageError("fatal", `GitHub API ${method} ${path.split("?")[0]} returned ${response.status}: ${data?.message ?? text.slice(0, 160)}${hint}`);
  }
  return data;
}

export function collectFacts({ context, runDir, cwd, base, branch, files, verdict }) {
  const state = tryJson(join(runDir, "state.json")) ?? { stages: {}, usage: {}, elapsedMs: 0 };
  const stage = id => state.stages?.[id]?.summary ?? "not run";
  const spec = tryText(join(cwd, context.specPath ?? ""));
  const review = tryText(join(runDir, "review", "review.md"));
  const blocking = (context.reviewBlocking ?? []).map(id => {
    const line = review.split("\n").find(item => item.startsWith(`- **${id} — `)) ?? "";
    return `- **${id}** ${line.replace(/^- \*\*[A-Z]-\d — ([^*]+?)\.?\*\*\s*/, "$1: ").replace(/^(.{229}).+$/s, "$1…")}`;
  });
  const approval = id => { const record = tryJson(join(runDir, id, "approval.json")); return record ? `approved by ${record.approvedBy} on ${record.approvedAt.slice(0, 10)}` : "no runner approval record"; };
  const attestation = tryJson(join(runDir, "review", "hook-attestation.json"));
  const recoveries = Object.entries(state.stages ?? {}).filter(([, record]) => (record.attempts ?? []).length > 1)
    .map(([id, record]) => `${id}: ${record.attempts.map(attempt => String(attempt.outcome).split(":")[0]).join(" then ")}`);
  return { context, runId: context.runId, host: state.host ?? "copilot", base, branch, files, verdict, blocking, recoveries,
    specTitle: (spec.match(/^# (.+)$/m) ?? [])[1] ?? context.feature, dodCount: (state.stages?.tester?.summary ?? "").match(/(\d+)\/\d+ DoD/)?.[1] ?? "",
    qa: stage("qa"), mcp: stage("mcp-acceptance"), audit: stage("dependency-audit"),
    attestation: attestation ? `${attestation.status}: ${attestation.writeCalls} agent write calls, ${attestation.blockedCalls} blocked` : "not available",
    specApproval: approval("spec-approval"), designApproval: approval("design-approval"),
    usage: state.usage ?? {}, elapsedSec: Math.round((state.elapsedMs ?? 0) / 1000) };
}

const group = (files, test) => files.filter(file => test(file)).map(file => `\`${file}\``).join(", ") || "none";

export function renderPr(facts) {
  const { context, verdict } = facts;
  const ship = verdict === "Ship";
  const cost = facts.usage.costUsd ? `$${Number(facts.usage.costUsd).toFixed(2)}` : `${facts.usage.aiCredits ?? 0} AI credits`;
  const lines = [
    "## Summary", "",
    context.intent || facts.specTitle, "",
    `Built by automated pipeline run \`${facts.runId}\` (host: ${facts.host}) as **${facts.specTitle}**. Base \`${facts.base}\`, head \`${facts.branch}\`, ${facts.files.length} files changed. This is a **draft**: a human reviews it and decides on the merge.`, "",
    "## What this adds", "",
    `- **Spec:** \`${context.specPath}\` (${facts.specApproval}).`,
    `- **Design:** ${context.designPath ? `\`${context.designPath}\` (${facts.designApproval})` : "none (this run has no design stage)"}`,
    `- **Application code:** ${group(facts.files, f => /^(backend\/src\/main|frontend\/src|dispatcher-mcp\/src)\//.test(f))}`,
    `- **Tests:** ${group(facts.files, f => /(\/test\/|^pipeline\/qa\/)/.test(f))}`,
    `- **Decisions, spec and review report:** ${group(facts.files, f => /^(pipeline\/(features|design|decisions)|docs\/reviews)\//.test(f))}`, "",
    "## Evidence", "",
    "| Check | Result |", "|---|---|",
    `| QA (the runner ran the tests itself) | ${facts.qa} |`,
    `| Live MCP check | ${facts.mcp} |`,
    `| Dependency audit | ${facts.audit} |`,
    `| Secrets-hook attestation | ${facts.attestation} |`,
    `| Independent review | **${verdict}**${facts.blocking.length ? ` (not passing: ${(context.reviewBlocking ?? []).join(", ")})` : ""} |`,
    `| Run totals | ${Number(facts.usage.total ?? 0).toLocaleString("en-US")} tokens (${Number(facts.usage.cacheRead ?? 0).toLocaleString("en-US")} from cache), ${cost}, ${facts.elapsedSec} s |`,
    `| Recoveries | ${facts.recoveries.join("; ") || "none"} |`,
    "| CI | runs on this pull request; merge only when it is green |", "",
    `## Review verdict: ${verdict}`, ""
  ];
  lines.push(...(ship ? ["Every checklist item is Pass.", ""] : [...facts.blocking, ""]));
  lines.push("## Known limits (stated, not hidden)", "");
  lines.push(ship ? "- The pipeline's checks passed. The merge is still a human decision." :
    `- **The review verdict is ${verdict}.** This draft was opened only because the run was started with \`--publish-no-ship\`, so a person can read the evidence; it is not ready to merge until the items above are resolved.`);
  lines.push("- Nothing in this pipeline deploys or merges. The runner pushed only this `pipeline/` branch and opened this draft.",
    "- Agents run without a shell; the secrets hook and the deny list apply to every write. The hook does not cover shell-written files or encoded secrets.", "",
    "## AI-use disclosure", "",
    `The spec, design, code and tests were generated by AI agents (BA, Design, Developer, Tester) and reviewed by a read-only review agent, driven by the pipeline runner. Human gates: spec (${facts.specApproval}); design (${context.designPath ? facts.designApproval : "no design stage in this run"}). Validators and tests, not the agents, decided whether each stage passed.`, "",
    "## How to review", "",
    "1. Read the spec and the design named above, then the diff.",
    "2. Run `PYTHON=.venv/bin/python scripts/verify-pipeline.sh` on this branch.",
    `3. The full evidence (reports, QA, MCP, audit, review, hook attestation) is in the run folder \`.pipeline-runs/${facts.runId}/\` on the machine that ran the pipeline.`, "");
  return lines.join("\n");
}

// Modernization pipelines (E1 reverse engineering, E2 target design) have no ship verdict: the human gate records are the authority.
const MODERNIZATION = {
  "reverse-engineering": { title: "Module E1: reverse engineering of the frozen legacy checkpoint", gates: ["modernization/gates/scope-gate.md", "modernization/gates/architecture-gate.md"],
    stages: ["scan-docs", "analyse", "specify", "c4-as-is", "test-baseline", "lock", "citations"], approvals: ["scope-approval", "architecture-approval"],
    adds: ["`modernization/scan/`: inventory, dependencies, CVE/SAST/secrets, NFR baseline and compliance map (the last two locked)", "`modernization/analyse/`: domain model, bounded contexts, rules, glossary, code graph, dead-code exclusions",
      "`modernization/specify/`: the signed scope decision and the feature catalog with six-axis acceptance criteria", "`modernization/document/`: the nine as-is C4 sections and the locked regression baseline"] },
  "target-design": { title: "Module E2: target architecture, plan and backlog", gates: ["modernization/gates/target-gate.md"],
    stages: ["prerequisites", "architecture", "plan", "stories", "target-citations"], approvals: ["target-approval"],
    adds: ["`modernization/target/`: the nine-section target architecture, C4 target views and the append-only ADR log", "the complexity routing table, modernization plan, task backlog, risk register and token-spend forecast",
      "feature stories, one low-level design per routed module, behavioural scenarios and the target test strategy"] }
};

function renderModernizationPr(facts, mod) {
  const rows = mod.stages.map(id => `| ${id} | ${facts.stageSummaries[id] ?? "not run"} |`);
  const usage = facts.usage;
  const cost = usage.costUsd ? `$${Number(usage.costUsd).toFixed(2)}` : `${usage.aiCredits ?? 0} AI credits`;
  return ["## Summary", "", facts.context.intent || mod.title, "",
    `Built by automated pipeline run \`${facts.runId}\` (host: ${facts.host}) as **${mod.title}**. Base \`${facts.base}\`, head \`${facts.branch}\`, ${facts.files.length} files changed. This is a **draft**: a human reviews it and decides on the merge.`, "",
    "## What this adds", "", ...mod.adds.map(line => `- ${line}`), "",
    "## Evidence", "", "| Stage | Result |", "|---|---|", ...rows,
    `| Run totals | ${Number(usage.total ?? 0).toLocaleString("en-US")} tokens (${Number(usage.cacheRead ?? 0).toLocaleString("en-US")} from cache), ${cost}, ${facts.elapsedSec} s |`,
    `| Recoveries | ${facts.recoveries.join("; ") || "none"} |`, "| CI | runs on this pull request; merge only when it is green |", "",
    "## Human gates", "", ...mod.approvals.map(id => `- \`${id}\`: ${facts.approvals[id]}`), "",
    "## Known limits (stated, not hidden)", "",
    "- The subject is the small, AI-built ServiceForge application, not an archaic legacy system; findings about spec drift are real, findings about age are not.",
    "- Coverage and call edges come from tree-sitter and name matching: lambda calls with no declared type are listed as AMBIGUOUS, not guessed, and test coverage is a name-match approximation, not a coverage run.",
    "- Maven dependency CVEs were not scanned (no offline scanner); npm CVEs come from `npm audit`.",
    "- The score-gated loops used a lower round cap than the reference (4 or 5, not 10 or 6), and the nine as-is C4 sections share one review loop instead of one loop each.",
    "- Nothing in this pipeline deploys or merges. The runner pushed only this `pipeline/` branch and opened this draft.", "",
    "## AI-use disclosure", "",
    "The documents were generated by AI agents and checked by separate read-only validator agents plus deterministic tools (census, dependency, scanner, tree-sitter code graph, citation checker, baseline runner). The validator's score is recomputed by the runner and never trusted. Humans signed the gates above; no agent can write an APPROVED status. Counts, hashes and citations come from tools, not from the agents.", "",
    "## How to review", "",
    "1. Read the gate records in `modernization/gates/` and the artifacts each one approved.",
    "2. Run `node scripts/re/cite-check.mjs modernization --sample 10` and open ten cited lines yourself; reject the PR if one claim is not in the source.",
    "3. Run `PYTHON=.venv/bin/python scripts/verify-pipeline.sh` on this branch.",
    `4. The full evidence (reports, transcripts, loop histories) is in the run folder \`.pipeline-runs/${facts.runId}/\` on the machine that ran the pipeline.`, ""].join("\n");
}

export async function runPublish({ stage, context, stageDir }) {
  const mod = MODERNIZATION[stage?.kind];
  if (!context.publish) return { status: "skipped", summary: "publishing not requested (add --publish to open a draft pull request)" };
  const verdict = mod ? "Approved by human gates" : context.reviewVerdict;
  if (!verdict) throw new StageError("fatal", "no review verdict to publish; the review stage must run first");
  const noShip = !mod && verdict !== "Ship";
  if (noShip && !context.publishNoShip) {
    return { status: "skipped", summary: `review verdict ${verdict}: nothing published (add --publish-no-ship to open a labelled draft PR so a person can read the evidence)` };
  }
  const cwd = context.workdir;
  const branch = context.branch ?? "";
  const base = context.baseBranch ?? "";
  if (!cwd) throw new StageError("fatal", "no worktree to publish");
  if (!/^pipeline\/[\w.-]+$/.test(branch)) throw new StageError("fatal", `refusing to push '${branch}': only pipeline/<run-id> branches are published`);
  if (!base || base === "HEAD") throw new StageError("fatal", "the base branch is unknown (this run started before publishing existed, or from a detached HEAD); start a new run from a named branch");
  if ((await git(cwd, "rev-parse", "--abbrev-ref", "HEAD")) !== branch) throw new StageError("fatal", `the worktree is not on ${branch}`);
  const token = context.githubToken ?? readToken();
  if (!token) throw new StageError("fatal", "no GitHub token: store it with: security add-generic-password -a \"$USER\" -s github-mcp-pat -w");
  const slug = context.githubRepo ?? repoSlug(await git(context.repoRoot, "remote", "get-url", "origin"));
  const owner = slug.split("/")[0];

  // The pull request base must already be on the remote and contain the commit this run started from.
  await git(cwd, "fetch", "-q", "origin", base);
  const contains = await runCommand("git", ["merge-base", "--is-ancestor", context.baseRevision, "FETCH_HEAD"], { cwd });
  if (contains.code !== 0) throw new StageError("fatal", `${base} on the remote does not contain ${context.baseRevision}, where this run started; push ${base} first`);

  if (mod) for (const gate of mod.gates) if (!/Status:\s*APPROVED/.test(tryText(join(cwd, gate)))) throw new StageError("fatal", `${gate} is not APPROVED; a modernization PR is opened only after its human gates`);
  const paths = (mod ? ["modernization"] : PUBLISH_PATHS).filter(path => existsSync(join(cwd, path)));
  await git(cwd, "add", "-A", "--", ...paths);
  const staged = (await git(cwd, "diff", "--cached", "--name-only")).split("\n").filter(Boolean);
  const ahead = Number(await git(cwd, "rev-list", "--count", `${context.baseRevision}..HEAD`));
  if (!staged.length && !ahead) throw new StageError("fatal", "nothing to publish: the worktree has no changes in the publishable folders");

  const specTitle = mod ? mod.title : (tryText(join(cwd, context.specPath ?? "")).match(/^# (.+)$/m) ?? [])[1] ?? context.feature ?? context.runId;
  const title = `${noShip ? "[No-Ship] " : ""}${specTitle}`.slice(0, 120);
  if (staged.length) {
    await git(cwd, "commit", "-q", "-m", `${title}\n\nAutomated pipeline run ${context.runId}: ${context.intent ?? ""}\n\nPipeline-Run: ${context.runId}\nReview-Verdict: ${verdict}\n`);
  }
  const push = await runCommand("git", ["push", "-u", "origin", branch], { cwd, env: { GIT_TERMINAL_PROMPT: "0" }, timeoutMs: 120000, logFile: join(stageDir, "push.log") });
  if (push.code !== 0) {
    const transient = /resolve host|timed out|connection (reset|refused)|unable to access/i.test(push.tail);
    throw new StageError(transient ? "transient" : "fatal", `git push failed: ${push.tail.trim().split("\n").slice(-2).join(" ")}`);
  }

  const files = (await git(cwd, "diff", "--name-only", `${context.baseRevision}..HEAD`)).split("\n").filter(Boolean);
  const existing = await api(context, token, "GET", `/repos/${slug}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}&base=${encodeURIComponent(base)}`);
  if (Array.isArray(existing) && existing.length) {
    return { summary: `draft PR already open: #${existing[0].number} ${existing[0].html_url}`, outputs: { prNumber: existing[0].number, url: existing[0].html_url, created: false },
      context: { prUrl: existing[0].html_url, prNumber: existing[0].number } };
  }
  const facts = collectFacts({ context, runDir: context.runDir, cwd, base, branch, files, verdict });
  const state = tryJson(join(context.runDir, "state.json")) ?? { stages: {} };
  const approvalOf = id => { const record = tryJson(join(context.runDir, id, "approval.json")); return record ? `approved by ${record.approvedBy} on ${record.approvedAt.slice(0, 10)}` : "no runner approval record"; };
  const body = mod ? renderModernizationPr({ ...facts, stageSummaries: Object.fromEntries(Object.entries(state.stages).map(([id, record]) => [id, record.summary ?? ""])),
    approvals: Object.fromEntries(mod.approvals.map(id => [id, approvalOf(id)])) }, mod) : renderPr(facts);
  writeFileSync(join(stageDir, "pr-body.md"), body);
  const created = await api(context, token, "POST", `/repos/${slug}/pulls`, { title, head: branch, base, body, draft: true });
  if (created?.draft !== true) throw new StageError("fatal", `the pull request #${created?.number} was not created as a draft; close it on GitHub and report this`);
  writeFileSync(join(stageDir, "result.json"), JSON.stringify({ number: created.number, url: created.html_url, head: branch, base, draft: true, verdict, files: files.length }, null, 2) + "\n");
  return { summary: `draft PR #${created.number} opened: ${created.html_url} (${files.length} files, verdict ${verdict}); merge is a human decision`,
    outputs: { prNumber: created.number, url: created.html_url, created: true, verdict }, context: { prUrl: created.html_url, prNumber: created.number } };
}
