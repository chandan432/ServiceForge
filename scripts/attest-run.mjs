#!/usr/bin/env node
// Rebuild the exact-diff secrets-hook attestation for a past Copilot runner run from its raw
// event logs and the worktree's hook log. Offline: no model, no network.
//   node scripts/attest-run.mjs <run-id> [--runs-dir .pipeline-runs]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { attest, pairWithHook, renderAttestation } from "../pipeline/runner/lib/attestation.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { "runs-dir": { type: "string" } } });
const runId = positionals[0];
if (!runId) { console.error("usage: node scripts/attest-run.mjs <run-id> [--runs-dir dir]"); process.exit(1); }
const runDir = resolve(values["runs-dir"] ?? ".pipeline-runs", runId);
const workdir = join(runDir, "workspace");
const args = JSON.parse(readFileSync(join(runDir, "state.json"), "utf8")).context ?? {};
if (!existsSync(workdir) || !args.baseRevision) { console.error("run has no worktree/baseRevision"); process.exit(1); }

const writes = [];
for (const stage of ["ba", "developer", "tester"]) {
  const dir = join(runDir, stage);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter(name => /^attempt-\d+-events\.jsonl$/.test(name)).sort()) {
    const open = new Map();
    for (const line of readFileSync(join(dir, file), "utf8").split("\n").filter(Boolean)) {
      let event; try { event = JSON.parse(line); } catch { continue; }
      const data = event.data ?? {};
      if (event.type === "tool.execution_start" && ["create", "edit"].includes(data.toolName)) {
        const write = { stage, tool: data.toolName, args: data.arguments ?? {}, path: data.arguments?.path ?? "", succeeded: false };
        open.set(data.toolCallId, write); writes.push(write);
      }
      if (event.type === "tool.execution_complete" && open.has(data.toolCallId)) open.get(data.toolCallId).succeeded = data.success === true;
    }
  }
}
const hookLog = join(workdir, ".c2-hook-evidence", "events.jsonl");
const hookEvents = existsSync(hookLog) ? readFileSync(hookLog, "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
const paired = pairWithHook(writes, hookEvents).map(write => ({ ...write, path: relative(workdir, write.path) }));
const NOT_OUTPUT = [":(exclude)frontend/node_modules", ":(exclude)dispatcher-mcp/node_modules", ":(exclude).c2-hook-evidence"];
spawnSync("git", ["add", "-N", "--", ".", ...NOT_OUTPUT], { cwd: workdir });
const finalFiles = spawnSync("git", ["diff", "--name-only", args.baseRevision, "--", ".", ...NOT_OUTPUT, ":(exclude)docs/reviews"], { cwd: workdir, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
const baseText = path => { const run = spawnSync("git", ["show", `${args.baseRevision}:${path}`], { cwd: workdir, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }); return run.status === 0 ? run.stdout : null; };
const readText = path => { try { return readFileSync(join(workdir, path), "utf8"); } catch { return null; } };
const result = attest({ writes: paired, workdir, finalFiles, readBase: baseText, readFinal: readText });
process.stdout.write(renderAttestation(result, { host: "copilot", transcripts: [`${runId}/<stage>/attempt-*-transcript.md (run folder, not committed)`] }));
process.exit(result.status === "complete" ? 0 : 2);
