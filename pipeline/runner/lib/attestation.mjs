// Exact-diff secrets-hook attestation. Every write-tool call an agent made is
// paired with the hook's own decision by argument hash, then replayed in order
// over the base revision. A file is "exact" only if the replay is byte-identical
// to the file in the worktree, so later edits cannot hide behind earlier scans.
// The hook log is a local, user-writable diagnostic: this is evidence, not a
// tamper-proof certificate (see renderAttestation for the stated limits).
import { createHash } from "node:crypto";
import { isAbsolute, relative } from "node:path";
import { hashArgs } from "../../../.github/hooks/secrets-scan.mjs";

export { hashArgs };
export const sha256 = value => createHash("sha256").update(value).digest("hex");

// Copilot: create{path,file_text} edit{path,old_str,new_str}.
// Claude Code: Write{file_path,content} Edit{file_path,old_string,new_string,replace_all} MultiEdit{file_path,edits[]}.
export function normalizeWrite(write, workdir) {
  const args = write.args ?? {};
  const raw = args.path ?? args.file_path ?? write.path ?? "";
  const path = isAbsolute(raw) ? relative(workdir, raw) : raw;
  const tool = String(write.tool ?? "").toLowerCase();
  if (tool === "create" || tool === "write") return { path, kind: "create", content: args.file_text ?? args.content };
  if (tool === "edit") return { path, kind: "edit", edits: [{ oldText: args.old_str ?? args.old_string, newText: args.new_str ?? args.new_string, all: args.replace_all === true }] };
  if (tool === "multiedit") return { path, kind: "edit", edits: (args.edits ?? []).map(edit => ({ oldText: edit.old_string, newText: edit.new_string, all: edit.replace_all === true })) };
  return { path, kind: "unsupported", tool: write.tool };
}

function applyEdit(text, { oldText, newText, all }) {
  if (typeof oldText !== "string" || typeof newText !== "string" || oldText === "") return { problem: "edit has no usable old/new text" };
  const count = text.split(oldText).length - 1;
  if (count === 0) return { problem: "edit target text not found during replay" };
  if (count > 1 && !all) return { problem: `edit target matched ${count} times during replay` };
  return { text: all ? text.split(oldText).join(newText) : text.replace(oldText, () => newText) };
}

// writes: ordered across every attempt of every agent stage; each has
// { stage, tool, path|args, succeeded, hook, argsSha256, args }.
// readBase(path) -> base-revision text or null; readFinal(path) -> worktree text or null.
export function attest({ writes, workdir, finalFiles, readBase, readFinal }) {
  const files = new Map();
  const entry = path => {
    if (!files.has(path)) files.set(path, { path, writes: 0, applied: 0, blocked: 0, hookless: 0, problems: [], text: undefined });
    return files.get(path);
  };
  for (const write of writes) {
    const normalized = normalizeWrite(write, workdir);
    const file = entry(normalized.path);
    file.writes += 1;
    if (write.hook === "deny" && !write.succeeded) { file.blocked += 1; continue; }
    if (write.hook !== "no-objection") { file.hookless += 1; file.problems.push(`${write.stage}: ${write.tool} has no matching hook decision (${write.hook || "none"})`); }
    if (!write.succeeded) continue;
    if (normalized.kind === "unsupported") { file.problems.push(`${write.tool} cannot be replayed`); continue; }
    if (normalized.kind === "create") {
      if (typeof normalized.content !== "string") { file.problems.push("create without content"); continue; }
      file.text = normalized.content;
      file.applied += 1;
      continue;
    }
    if (file.text === undefined) file.text = readBase(normalized.path) ?? undefined;
    if (file.text === undefined) { file.problems.push("edit of a file that has no base content"); continue; }
    let current = file.text;
    let failed = "";
    for (const edit of normalized.edits) {
      const result = applyEdit(current, edit);
      if (result.problem) { failed = result.problem; break; }
      current = result.text;
    }
    if (failed) file.problems.push(failed);
    else { file.text = current; file.applied += 1; }
  }
  const rows = [];
  for (const path of finalFiles) {
    const file = files.get(path);
    if (!file) { rows.push({ path, writes: 0, replay: "no-agent-write", exact: false, decisions: "none", problems: [] }); continue; }
    const finalText = readFinal(path);
    let replay = "unreplayable";
    if (!file.problems.length && file.text !== undefined) replay = finalText === file.text ? "exact" : "mismatch";
    rows.push({ path, writes: file.writes, applied: file.applied, blocked: file.blocked, replay, exact: replay === "exact",
      decisions: [...new Set(writes.filter(write => normalizeWrite(write, workdir).path === path).map(write => write.hook || "none"))].join(", "),
      finalSha256: finalText === null || finalText === undefined ? "" : sha256(finalText), problems: file.problems });
  }
  const extra = [...files.keys()].filter(path => !finalFiles.includes(path));
  const exact = rows.filter(row => row.exact).length;
  const status = rows.length === 0 ? "no-files" : exact === rows.length ? "complete" : exact === 0 ? "none" : "partial";
  return { status, files: rows, writtenButNotInDiff: extra, writeCalls: writes.length,
    blockedCalls: writes.filter(write => write.hook === "deny" && !write.succeeded).length };
}

// Pair each write with a hook decision by argument hash; each hook event is used once.
// Hooks written before the canonical hash used plain JSON.stringify, so both forms are accepted.
export function pairWithHook(writes, hookEvents) {
  const pool = hookEvents.filter(event => event.scanned).map(event => ({ ...event, used: false }));
  return writes.map(write => {
    const hashes = write.args ? [hashArgs(write.args), sha256(JSON.stringify(write.args))] : [];
    const match = hashes.length && pool.find(event => !event.used && hashes.includes(event.argsSha256));
    if (match) match.used = true;
    return { ...write, argsSha256: hashes[0] ?? "", hook: match ? match.decision : "no-record" };
  });
}

export function renderAttestation(result, { transcripts = [], host = "copilot" } = {}) {
  const rows = result.files.map(row => `| \`${row.path}\` | ${row.writes} | ${row.decisions} | ${row.replay} | ${row.exact ? "yes" : "NO"} |`);
  return [
    "# Secrets-hook attestation for the reviewed diff", "",
    `Host: ${host}. Status: **${result.status}**. Agent write calls: ${result.writeCalls}; blocked by the hook: ${result.blockedCalls}.`, "",
    "Method: each write-tool call is paired with the hook's own decision by SHA-256 of its arguments, then all calls are replayed in order over the base revision. A file counts only if the replay is byte-identical to the file in the worktree, so later edits are covered. Writes from failed attempts are included.", "",
    "| File in final diff | Agent writes | Hook decisions | Replay vs final file | Attested |", "|---|---|---|---|---|", ...rows, "",
    result.files.some(row => !row.exact)
      ? `Not attested: ${result.files.filter(row => !row.exact).map(row => `${row.path} (${row.replay}${row.problems.length ? `: ${row.problems.join("; ")}` : ""})`).join(", ")}.`
      : "Every file in the final diff is attested.",
    result.writtenButNotInDiff.length ? `Written by agents but absent from the final diff: ${result.writtenButNotInDiff.join(", ")}.` : "", "",
    `Native host transcripts (read them; they show the host invoking the hook): ${transcripts.length ? transcripts.join(", ") : "none"}.`, "",
    "Limits: the hook log is a local file that the runner snapshots per stage; it is not tamper-proof. Shell-generated writes, unknown tools and encoded secrets are outside the hook's scope. This is evidence for the checklist item S-1 and does not replace the reviewer's decision.", ""
  ].join("\n");
}
