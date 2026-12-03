#!/usr/bin/env node
// Copies an allowlisted, sanitized subset of one pipeline runner run into a
// committable folder (default docs/evidence/<run-id>/). Usage:
//   node scripts/curate-evidence.mjs <run-id> [--runs-dir .pipeline-runs] [--out docs/evidence] [--dry-run]
// Exit codes: 0 ok, 1 error, 2 refused by a guard (secret finding, size limit, invalid JSON).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { inspect } from "../.github/hooks/secrets-scan.mjs";

export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_TOTAL_BYTES = 3 * 1024 * 1024;

export class GuardError extends Error {}

// Run-relative paths (posix separators) that may be copied. Nothing else is ever read.
const ALLOW = [
  /^report\.md$/, /^report\.json$/, /^escalation\.md$/, /^args\.json$/, /^approvals\.jsonl$/,
  /^[^/]+\/qa-summary\.(md|json)$/,
  /^mcp-acceptance\/mcp-acceptance\.json$/,
  /^dependency-audit\/audit-summary\.md$/,
  /^review\/(review\.md|hook-evidence\.md|hook-attestation\.json|approval-evidence\.md|hook-canary\.json|hook-attestation-posthoc\.md|application\.diff)$/,
  /^(ba|developer|tester)\/hook-canary\.json$/,
  /^[^/]+\/receipt\.json$/,
  /^memory-read-[^/]+\/memory\.json$/,
  /^implement-exercise\/produced\/[^/]+\.java$/,
  /^spec-approval\/approval\.json$/
];
const NEVER = /(^|\/)(workspace|worktree|node_modules)(\/|$)|-transcript\.md$|-events\.jsonl$|-prompt\.md$|-usage\.json$|\.log$|(^|\/)mcp-config\.json$|^state\.json$/;

const posix = path => path.split(sep).join("/");

function walk(dir, base = dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = posix(relative(base, full));
    if (NEVER.test(rel)) continue;
    if (entry.isDirectory()) walk(full, base, found);
    else if (entry.isFile() && ALLOW.some(pattern => pattern.test(rel))) found.push(rel);
  }
  return found.sort();
}

export const SANITIZATION_RULES = [
  "absolute paths containing `/.pipeline-runs/<run>/` become the run-relative path",
  "the repository root becomes `<repo>`",
  "the home directory becomes `~`"
];

export function sanitize(text, { repoRoot, home }) {
  let out = text.replace(/\/[^\s"'`<>()|]*\/\.pipeline-runs\/[^/\s"'`<>()|]+\/([^\s"'`<>()|]*)/g, (_, rest) => rest || ".");
  // Longest prefix first: the repository usually lives under the home directory.
  for (const [prefix, token] of [[repoRoot, "<repo>"], [home, "~"]].sort((a, b) => b[0].length - a[0].length)) {
    if (prefix && prefix !== sep) out = out.split(prefix).join(token);
  }
  return out;
}

export function curate({ runId, runsDir, outDir, dryRun = false, repoRoot = process.cwd(), home = homedir() }) {
  if (!runId || /[\\/]|^\.+$/.test(runId)) throw new Error(`invalid run id: ${runId}`);
  const runPath = resolve(runsDir, runId);
  if (!existsSync(runPath) || !statSync(runPath).isDirectory()) throw new Error(`no run ${runId} in ${runsDir}`);

  const candidates = walk(runPath);
  if (!candidates.length) throw new Error(`nothing to curate: no allowlisted files in ${runPath}`);

  const files = [];
  let total = 0;
  for (const rel of candidates) {
    const raw = readFileSync(join(runPath, rel));
    if (raw.length > MAX_FILE_BYTES) throw new GuardError(`${rel} is ${raw.length} bytes; limit is ${MAX_FILE_BYTES} per file`);
    const text = sanitize(raw.toString("utf8"), { repoRoot: resolve(repoRoot), home });
    const finding = inspect({ toolName: "create", toolArgs: { content: text } }).findings;
    if (finding.length) throw new GuardError(`${rel}: secrets scan finding (${finding.join(", ")}); nothing was written`);
    if (rel.endsWith(".json")) {
      try { JSON.parse(text); } catch { throw new GuardError(`${rel}: not valid JSON after sanitization; nothing was written`); }
    }
    const bytes = Buffer.byteLength(text);
    total += bytes;
    if (total > MAX_TOTAL_BYTES) throw new GuardError(`total ${total} bytes exceeds limit ${MAX_TOTAL_BYTES}`);
    files.push({ path: rel, bytes, sha256: createHash("sha256").update(text).digest("hex"), text });
  }

  let status = "unknown";
  const report = files.find(file => file.path === "report.json");
  if (report) status = JSON.parse(report.text).status ?? "unknown";
  const manifest = [
    `# Curated evidence for run ${runId}`, "",
    `- **Run id:** ${runId}`, `- **Run status:** ${status}`, `- **Files:** ${files.length}`, "",
    "Curated from an ignored local run folder; the original is not reproduced here. Transcripts, event streams,",
    "prompts, usage files, logs, worktrees and run state are deliberately not copied.", "",
    "| File | Bytes | SHA-256 |", "|---|---|---|",
    ...files.map(file => `| \`${file.path}\` | ${file.bytes} | \`${file.sha256}\` |`), "",
    "## Sanitization applied", "", ...SANITIZATION_RULES.map(rule => `- ${rule}`),
    "- every file passed the repository secrets scan and JSON files re-parse after sanitization", ""
  ].join("\n");

  if (!dryRun) {
    const target = resolve(outDir, runId);
    rmSync(target, { recursive: true, force: true });
    for (const file of files) {
      mkdirSync(dirname(join(target, file.path)), { recursive: true });
      writeFileSync(join(target, file.path), file.text);
    }
    writeFileSync(join(target, "MANIFEST.md"), manifest);
  }
  return { files: files.map(({ text, ...meta }) => meta), manifest };
}

function main() {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    "runs-dir": { type: "string", default: join(repoRoot, ".pipeline-runs") },
    out: { type: "string", default: join(repoRoot, "docs/evidence") },
    "dry-run": { type: "boolean", default: false }
  } });
  try {
    const result = curate({ runId: positionals[0], runsDir: values["runs-dir"], outDir: values.out, dryRun: values["dry-run"], repoRoot });
    console.log(`${values["dry-run"] ? "Would copy" : "Copied"} ${result.files.length} files for ${positionals[0]}:`);
    for (const file of result.files) console.log(`  ${file.path} (${file.bytes} bytes)`);
  } catch (error) {
    console.error(`curate-evidence: ${error.message}`);
    process.exitCode = error instanceof GuardError ? 2 : 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
