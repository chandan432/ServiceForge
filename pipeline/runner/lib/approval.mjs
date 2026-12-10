// Human approval records. An approval binds a named person, a time and the exact
// content that was approved. For the spec, the sections the reviewer and QA rely
// on (intent, scope, assumptions, Definition of Done, review profile) are hashed
// separately so later stages may update the artifact list but not the contract.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expand } from "./re-stages.mjs";

const sha = text => createHash("sha256").update(text).digest("hex");

export function specContract(specText) {
  const table = specText.split(/^## /m)[0].split("\n").filter(line => !/^\| \*\*Status\*\*/.test(line)).join("\n");
  const section = name => specText.split(new RegExp(`^## ${name}\\s*$`, "m"))[1]?.split(/^## /m)[0] ?? "";
  return [table, section("Assumptions and open questions[^\\n]*"), section("Definition of Done"), section("Review profile")].join("\n---\n").trim();
}

export function specContractHash(specText) { return sha(specContract(specText)); }

export function approvalRecord({ stageId, approver, note, context, repoRoot, stage, now = new Date() }) {
  const record = { stage: stageId, approvedBy: approver, approvedAt: now.toISOString(), note, artifact: null };
  if (stageId === "spec-approval" && context.specPath && context.workdir) {
    const file = join(context.workdir, context.specPath);
    if (!existsSync(file)) throw new Error(`cannot approve: ${context.specPath} does not exist in the run workspace`);
    const text = readFileSync(file, "utf8");
    record.artifact = { path: context.specPath, sha256: sha(text), contractSha256: specContractHash(text),
      covers: "intent, scope, assumptions/open questions, Definition of Done, review profile" };
  }
  if (stageId === "design-approval" && context.designPath && context.workdir) {
    const file = join(context.workdir, context.designPath);
    if (!existsSync(file)) throw new Error(`cannot approve: ${context.designPath} does not exist in the run workspace`);
    record.artifact = { path: context.designPath, sha256: sha(readFileSync(file, "utf8")), covers: "the ADR and the ordered task plan" };
  }
  if (stage?.approves && context.workdir) {
    const fill = template => template.replace(/\{(\w+)\}/g, (_, key) => context[key] ?? `{${key}}`);
    const files = stage.approves.flatMap(pattern => expand(context.workdir, fill(pattern)))
      .map(path => ({ path, sha256: sha(readFileSync(join(context.workdir, path), "utf8")) }));
    if (!files.length) throw new Error(`cannot approve: none of ${stage.approves.join(", ")} exist in the run workspace`);
    record.artifact = { path: files[0].path, sha256: sha(files.map(file => `${file.path}:${file.sha256}`).join("\n")), files, covers: stage.covers ?? "the listed artifacts" };
  }
  return record;
}

// Did the approved contract survive the build stages unchanged?
export function contractUnchanged({ runDir, workdir, specPath }) {
  const file = join(runDir, "spec-approval", "approval.json");
  if (!existsSync(file) || !specPath) return { approved: false };
  const record = JSON.parse(readFileSync(file, "utf8"));
  if (!record.artifact?.contractSha256) return { approved: false };
  const current = specContractHash(readFileSync(join(workdir, specPath), "utf8"));
  return { approved: true, approvedBy: record.approvedBy, approvedAt: record.approvedAt, unchanged: current === record.artifact.contractSha256,
    approvedSha256: record.artifact.contractSha256, currentSha256: current };
}
