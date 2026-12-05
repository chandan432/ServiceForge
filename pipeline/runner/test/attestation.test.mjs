// Exact-diff hook attestation: replay must equal the final file, and anything the hook did not see is reported.
//   node --test pipeline/runner/test/attestation.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { attest, hashArgs, normalizeWrite, pairWithHook, renderAttestation } from "../lib/attestation.mjs";

const workdir = "/w";
const create = (path, text, extra = {}) => ({ stage: "developer", tool: "create", args: { path: `${workdir}/${path}`, file_text: text }, succeeded: true, hook: "no-objection", ...extra });
const edit = (path, oldText, newText, extra = {}) => ({ stage: "developer", tool: "edit", args: { path: `${workdir}/${path}`, old_str: oldText, new_str: newText }, succeeded: true, hook: "no-objection", ...extra });
const run = (writes, base, final, finalFiles) => attest({ writes, workdir, finalFiles, readBase: path => base[path] ?? null, readFinal: path => final[path] ?? null });

test("create then edit replays to exactly the final file", () => {
  const result = run([create("a.txt", "one two"), edit("a.txt", "two", "three")], {}, { "a.txt": "one three" }, ["a.txt"]);
  assert.equal(result.status, "complete");
  assert.equal(result.files[0].replay, "exact");
});

test("an edit nobody scanned or a later change outside the agent's writes is not attested", () => {
  const unscanned = run([create("a.txt", "x", { hook: "no-record" })], {}, { "a.txt": "x" }, ["a.txt"]);
  assert.equal(unscanned.files[0].exact, false);
  const drift = run([create("a.txt", "x")], {}, { "a.txt": "x plus a manual change" }, ["a.txt"]);
  assert.equal(drift.files[0].replay, "mismatch");
  assert.equal(drift.status, "none");
  const unwritten = run([], { "b.txt": "base" }, { "b.txt": "changed by hand" }, ["b.txt"]);
  assert.equal(unwritten.files[0].replay, "no-agent-write");
});

test("edits start from the base revision and a failed attempt's earlier writes are still replayed", () => {
  const writes = [edit("s.java", "int a", "int b", { stage: "developer" }), edit("s.java", "int b", "int c", { stage: "developer" })];
  const result = run(writes, { "s.java": "int a;" }, { "s.java": "int c;" }, ["s.java"]);
  assert.equal(result.files[0].replay, "exact");
  const missingFirst = run([writes[1]], { "s.java": "int a;" }, { "s.java": "int c;" }, ["s.java"]);
  assert.equal(missingFirst.files[0].replay, "unreplayable", "dropping an earlier attempt's write breaks the replay instead of passing silently");
});

test("a write the hook denied is counted as blocked and does not reach the replay", () => {
  const result = run([create("a.txt", "ghp_secret", { succeeded: false, hook: "deny" }), create("a.txt", "clean")], {}, { "a.txt": "clean" }, ["a.txt"]);
  assert.equal(result.blockedCalls, 1);
  assert.equal(result.files[0].exact, true);
});

test("ambiguous edits cannot be replayed", () => {
  const result = run([edit("a.txt", "x", "y")], { "a.txt": "x x" }, { "a.txt": "y x" }, ["a.txt"]);
  assert.match(result.files[0].problems.join(), /matched 2 times/);
  assert.equal(result.files[0].exact, false);
});

test("hook decisions are paired by argument hash, each event once, and unknown writes get no-record", () => {
  const first = create("a.txt", "one");
  const second = create("b.txt", "two");
  const events = [{ scanned: true, argsSha256: hashArgs(second.args), decision: "no-objection" }, { scanned: true, argsSha256: hashArgs(first.args), decision: "deny" }];
  const paired = pairWithHook([first, second, create("c.txt", "three")], events);
  assert.deepEqual(paired.map(write => write.hook), ["deny", "no-objection", "no-record"]);
  const repeated = pairWithHook([first, first], [{ scanned: true, argsSha256: hashArgs(first.args), decision: "no-objection" }]);
  assert.deepEqual(repeated.map(write => write.hook), ["no-objection", "no-record"], "one hook event cannot vouch for two writes");
});

test("Claude Code tool shapes normalise to the same replay model", () => {
  assert.deepEqual(normalizeWrite({ tool: "Write", args: { file_path: "/w/x", content: "c" } }, "/w"), { path: "x", kind: "create", content: "c" });
  const multi = normalizeWrite({ tool: "MultiEdit", args: { file_path: "/w/x", edits: [{ old_string: "a", new_string: "b" }] } }, "/w");
  assert.equal(multi.edits.length, 1);
  const result = attest({ workdir, finalFiles: ["x"], readBase: () => "a a", readFinal: () => "b b",
    writes: [{ stage: "dev", tool: "Edit", args: { file_path: "/w/x", old_string: "a", new_string: "b", replace_all: true }, succeeded: true, hook: "no-objection" }] });
  assert.equal(result.files[0].exact, true);
});

test("the rendered evidence states what it does not prove", () => {
  const text = renderAttestation(run([create("a.txt", "x")], {}, { "a.txt": "x" }, ["a.txt"]), { transcripts: ["developer/attempt-1-transcript.md"] });
  assert.match(text, /Status: \*\*complete\*\*/);
  assert.match(text, /not tamper-proof/);
  assert.match(text, /developer\/attempt-1-transcript\.md/);
});
