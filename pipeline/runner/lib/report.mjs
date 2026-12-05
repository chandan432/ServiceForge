// Run report: one JSON file for machines and one Markdown file for people,
// written for every run whether it succeeded, escalated or failed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const fmt = value => (typeof value === "number" ? value.toLocaleString("en-US") : value ?? "");

export function writeReport({ runDir, state, pipeline, stages, config }) {
  const rows = pipeline.stages.map(id => {
    const record = state.stages[id] ?? { status: "not reached", attempts: [] };
    const usage = record.attempts.reduce((sum, attempt) => {
      for (const key of ["total", "uncachedInput", "cacheRead", "output", "aiCredits", "costUsd"]) sum[key] = (sum[key] ?? 0) + (attempt.usage?.[key] ?? 0);
      return sum;
    }, {});
    const durationMs = record.attempts.reduce((sum, attempt) => sum + (attempt.durationMs ?? 0), 0);
    const limits = { ...config.stageDefaults, ...stages[id].limits };
    return { id, type: stages[id].type, status: record.status, attempts: record.attempts.length, maxAttempts: limits.maxAttempts,
      durationSec: Math.round(durationMs / 1000), timeoutSec: limits.timeoutSec, tokens: usage.total ?? 0,
      tokenLimit: limits.maxTokens ?? null, uncachedInput: usage.uncachedInput ?? 0, cacheRead: usage.cacheRead ?? 0,
      output: usage.output ?? 0, aiCredits: Number((usage.aiCredits ?? 0).toFixed(2)), costUsd: Number((usage.costUsd ?? 0).toFixed(4)), summary: record.summary ?? "",
      outputs: record.outputs ?? {}, attemptOutcomes: record.attempts.map(attempt => attempt.outcome) };
  });
  const report = { runId: state.runId, pipeline: state.pipeline, status: state.status, startedAt: state.startedAt,
    finishedAt: state.finishedAt, elapsedSec: Math.round(state.elapsedMs / 1000), usage: state.usage,
    runLimits: config.runLimits, escalation: state.escalation, stages: rows };
  writeFileSync(join(runDir, "report.json"), JSON.stringify(report, null, 2) + "\n");

  const cacheShare = state.usage.total ? Math.round((state.usage.cacheRead / Math.max(1, state.usage.input)) * 100) : 0;
  const lines = [
    `# Pipeline run ${state.runId}`, "",
    `- **Pipeline:** ${state.pipeline} — ${pipeline.description}`,
    `- **Status:** ${state.status}`,
    `- **Elapsed:** ${report.elapsedSec}s of ${config.runLimits.maxWallClockSec}s`,
    `- **Tokens:** ${fmt(state.usage.total)} of ${fmt(config.runLimits.maxTotalTokens)} (uncached input ${fmt(state.usage.uncachedInput)}, cache read ${fmt(state.usage.cacheRead)} = ${cacheShare}% of input, output ${fmt(state.usage.output)})`,
    state.host === "claude" || state.usage.costUsd
      ? `- **Cost:** $${state.usage.costUsd} of $${config.runLimits.maxCostUsd ?? "n/a"} (host-reported USD; AI credits are a Copilot unit); model requests ${state.usage.requests}`
      : `- **AI credits:** ${state.usage.aiCredits} of ${config.runLimits.maxAiCredits}; model requests ${state.usage.requests}`,
    `- **Host:** ${state.host ?? "copilot"}`, "",
    "| Stage | Status | Attempts | Time (s) | Tokens | AI credits / USD | Result |", "|---|---|---|---|---|---|---|",
    ...rows.map(row => `| ${row.id} | ${row.status} | ${row.attempts}/${row.maxAttempts} | ${row.durationSec}/${row.timeoutSec ?? "-"} | ${row.tokens ? `${fmt(row.tokens)}${row.tokenLimit ? ` / ${fmt(row.tokenLimit)}` : ""}` : "0"} | ${row.costUsd ? `$${row.costUsd}` : row.aiCredits || 0} | ${String(row.summary).replace(/\|/g, "\\|")} |`),
    ""
  ];
  const retried = rows.filter(row => row.attempts > 1);
  if (retried.length) {
    lines.push("## Recovery actions", "");
    for (const row of retried) lines.push(`- **${row.id}:** ${row.attemptOutcomes.map((outcome, index) => `attempt ${index + 1}: ${outcome}`).join("; ")}`);
    lines.push("");
  }
  if (state.escalation) {
    const e = state.escalation;
    lines.push("## Escalation", "", `- **Stage:** ${e.stage}`, `- **Kind:** ${e.kind}`, `- **Reason:** ${e.reason}`, `- **Next step:** ${e.nextStep}`, "");
  }
  writeFileSync(join(runDir, "report.md"), lines.join("\n"));
  return report;
}
