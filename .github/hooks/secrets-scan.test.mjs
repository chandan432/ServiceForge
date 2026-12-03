import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { inspect } from "./secrets-scan.mjs";

const fake = "ghp_" + "X".repeat(36);

test("scans create, edit, nested edits, and raw patches without exposing values", () => {
  for (const [tool, args] of [
    ["create", { path: "example.txt", file_text: fake }],
    ["edit", JSON.stringify({ path: "example.txt", new_str: fake })],
    ["multi_replace_string_in_file", { replacements: [{ newString: fake }] }],
    ["apply_patch", "*** Begin Patch\n+" + fake + "\n*** End Patch"]
  ]) {
    const result = inspect({ toolName: tool, toolArgs: args });
    assert.deepEqual(result.findings, ["github-token"]);
    assert.ok(!JSON.stringify(result).includes(fake));
    assert.match(result.argsSha256, /^[a-f0-9]{64}$/);
  }
  assert.deepEqual(inspect({ tool_name: "Write", tool_input: { content: fake } }).findings,
    ["github-token"]);
});

test("clean writes are scanned; reads are not certified as clean writes", () => {
  assert.deepEqual(inspect({ toolName: "create", toolArgs: { file_text: "public greeting" } }).findings, []);
  assert.equal(inspect({ toolName: "view", toolArgs: { path: "example.txt" } }).scanned, false);
  assert.throws(() => inspect({ toolName: "edit", toolArgs: null }));
  assert.throws(() => inspect({ toolName: "edit", toolArgs: {} }));
});

test("detects key and credential formats", () => {
  for (const content of [
    "-----BEGIN " + "PRIVATE KEY-----",
    "AKIA" + "A".repeat(16),
    'client_secret = "' + "s".repeat(24) + '"'
  ]) {
    assert.ok(inspect({ toolName: "create", toolArgs: { content } }).findings.length);
  }
});

test("hook protocol rejects malformed input and a harness honors deny before creating a file", () => {
  const directory = mkdtempSync(join(tmpdir(), "serviceforge-c2-"));
  const target = join(directory, "blocked.txt");
  try {
    const run = input => spawnSync(process.execPath, [new URL("./secrets-scan.mjs", import.meta.url).pathname],
      { input, encoding: "utf8" });
    const blocked = run(JSON.stringify({ toolName: "create", toolArgs: { path: target, file_text: fake } }));
    assert.equal(blocked.status, 0);
    const decision = JSON.parse(blocked.stdout);
    if (decision.permissionDecision !== "deny") writeFileSync(target, fake);
    assert.equal(decision.permissionDecision, "deny");
    assert.equal(existsSync(target), false);
    assert.ok(!blocked.stdout.includes(fake));
    const clean = run(JSON.stringify({ toolName: "create", toolArgs: { path: target, file_text: "hello" } }));
    assert.deepEqual(JSON.parse(clean.stdout), {});
    const invalid = run("{");
    assert.notEqual(invalid.status, 0);
    assert.equal(JSON.parse(invalid.stdout).permissionDecision, "deny");
    const evidence = readFileSync(new URL("../../.c2-hook-evidence/events.jsonl", import.meta.url), "utf8");
    assert.ok(!evidence.includes(fake));
  } finally {
    rmSync(directory, { recursive: true });
  }
});
