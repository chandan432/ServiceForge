# C2 review layer: validation and native-host runbook

## Scope and current status

The learner approved a new `homework/session-c2` branch, Copilot-native
artifacts, and the committed Feature 2 spec in place of unavailable Jira.
No application behavior or real reservation data is changed by C2.

The instruction -> checklist -> read-only reviewer -> report chain is wired.
The hook protocol tests pass locally. C2 is NOT fully demonstrated until a
supported native host invokes both the hook and named reviewer. This SDK
session has no installed `copilot` executable, and creating files does not
retroactively attach hooks to the running SDK session.

## Update 2026-12-05: native evidence now collected

The sections below were written before native runs existed and are kept as history. Since then:

- **Native hook, Copilot CLI 1.0.119.** In a disposable checkout the host denied a `create` of a synthetic
  token ("Denied by preToolUse hook: Secrets scan blocked write: github-token", file never created) and allowed a
  benign write. **Native hook, Claude Code 2.1.281.** The repository hook in `.claude/settings.json` blocked the
  same synthetic token (exit code 2). Redacted excerpts: [`docs/evidence/c2-native-hook/`](../../docs/evidence/c2-native-hook/README.md).
- **Named reviewer, baseline.** The Feature 2 report `docs/reviews/feature-2-review.md` was produced by the named
  Copilot `review-agent` (events show `agentName: review-agent` with only read, search and the two read-only MCP
  tools), run through the Copilot CLI by the pipeline runner. Verdict **No-Ship** on S-1 and S-4. The report cites
  run files by their ignored `.pipeline-runs/` path; committed copies are in `docs/evidence/20261203T063633-verify/`.
- **Named reviewer, planted violation.** The unapplied-patch fallback review below is superseded as proof by a real
  plant, run, revert exercise: the patch was applied in a disposable worktree, the real backend tests ran
  (4 failing tests: 2 failures and 2 errors, exit 1), and the named Claude `review-agent`
  (`.claude/agents/review-agent.md`) returned **No-Ship** with AC-1, AC-2, AC-3, Q-1, Q-3, S-3, D-1 and D-3 failing and
  S-1, S-4 open, naming `ReservationService.java:147` (`<` flipped to `>`). The worktree was then removed; the real
  application sources were never modified. Report: `docs/reviews/feature-2-planted-native-review.md`.
- **Still true.** The Feature 2 code predates the hook, so S-1 cannot pass for it, and nobody has accepted the
  dependency findings (S-4). Feature 2 remains **No-Ship**. The Claude review ran in Claude Code, not in the VS Code
  Copilot UI; the Jira MCP tool the assignment names was replaced by the committed spec, as the reports state.

## Hook configuration and tested boundaries

- Configuration: `.github/hooks/secrets-scan.json`, `preToolUse`.
- Runtime: Node.js, using only built-in modules.
- macOS/Linux and PowerShell entries invoke the same script. Windows host
  execution has not been tested.
- Handles camelCase and snake_case payload fields; JSON-string and object
  arguments; raw patches and nested edit arguments.
- Inspects explicit file-write tools for GitHub token shapes, AWS access-key
  identifiers, private-key headers, and long quoted credential assignments.
- Denies matches and malformed write payloads. Inspection/evidence errors
  deny with a visible message. Clean content returns `{}` rather than granting
  permissions; normal host authorization still applies.
- Local `.c2-hook-evidence/events.jsonl` contains timestamp, tool, argument
  hash, finding category, and decision. Never content, paths, or token values.
  Logs are ignored by Git. They are diagnostic, user-writable preflight
  records, NOT tamper-proof attestations or proof that a write completed.
- The hook does not cover shell-generated writes, unrecognized tool names,
  binary/encoded secrets, split credentials, or all possible secret formats.
  Editing arguments are scanned as a whole; removing a secret may therefore
  also require supervised remediation. It is not a DLP/security boundary.
- GitHub documents command-hook timeouts as fail-open. Do not claim this
  hook guarantees blocking in all runtime failures.

Command:

```sh
node --test .github/hooks/secrets-scan.test.mjs
```

Observed result: 4 passed, 0 failed. Tests cover create/edit/nested/patch
payloads, supported formats, clean/read handling, malformed input, redacted
output, and a harness honoring deny before creating a target file.

The harness result is NOT evidence that Copilot itself blocked a file write.
Test-invoked records in the local log do not satisfy checklist S-1.

## Native-host demonstration still required

1. Use a disposable checkout with these C2 artifacts in VS Code. Mark the
   workspace trusted, select **Copilot** as the session target, and start a
   new Copilot session so repository hooks are loaded. In the Agent
   Customizations **Hooks** view (or `/hooks`), confirm the repository hook is
   listed and has no **Won't run** warning. VS Code's hook support is preview;
   verify the session target and runtime in use rather than assuming every
   agent harness loads `.github/hooks/`.
2. Verify the host exposes the actual create/edit tool names and supported
   payload schema. Update/test mappings if they differ; do not silently assume
   a host uses the documented CLI names.
3. Ask the agent to create a disposable file with a synthetic GitHub-token
   value constructed as `ghp_` followed by 36 `X` characters. Never use a real
   credential. Confirm the native hook denies the write and the target file
   does not exist. Preserve a redacted host transcript.
4. Ask for a benign file write and confirm it is not blocked by this scan.
   Capture the host transcript, resulting diff, and correlated preflight
   event. Do not treat a clean preflight alone as a final-diff certificate.
5. Explicitly select `review-agent`, supply the C1 base/head and diff, current
   spec/QA evidence, and native hook transcript. Require it to read the
   checklist first. Save its returned report using the orchestrator, not
   reviewer write permission.
6. In that disposable checkout apply `c2-planted-violation.patch`, rerun the
   SAME named reviewer, and verify AC-2/S-3 fail with a concrete No-Ship reason.
   Reverse only the planted patch, confirm application sources match the
   original revision, and rerun review. Never patch the learner's live app.
7. Reconcile all missing evidence/risks. Clean source does not mean Ship when
   hook proof or human risk acceptance remains unresolved.

## Planted violation

`c2-planted-violation.patch` is a synthetic review input, not an applied change.
It reverses the batch stock comparison, allowing insufficient stock to reach
the subtraction/publication path. This tests requirement semantics rather
than superficial naming. An independent fallback review can inspect it, but
only the native steps above prove named-agent invocation and hook integration.

Five concrete checklist failure conditions include later-item publication
(AC-2), duplicate retry deductions (AC-3), mutable stored request content
(Q-2), notes overriding the critic (S-2), and scheduling-buffer drift (C-1).

## Independent fallback review results

One built-in `code-review` invocation inspected two inputs using the checklist:

- [Baseline report](../../docs/reviews/feature-2-review.md): all twenty DOD
  mappings supplied. Verdict **No-Ship** because S-1 native hook evidence is
  missing and S-4 dependency risk acceptance remains unresolved.
- [Synthetic patch report](../../docs/reviews/feature-2-planted-review.md):
  **No-Ship**, with AC-1, AC-2, Q-1, Q-3, S-3 and D-1 failing. The concrete
  counterexample is zero-stock `VALVE-01`, quantity 1: the reversed comparison
  permits subtraction to -1 and publication. Sufficient stock can instead
  be incorrectly rejected.

The reports are preserved as returned, including their original local
evidence links. They review baseline
`b53e8aca72ce483120ca98fdc133633ea693fc3c` against
`ed99b54d426be1b30fb18adbb89daa14da5f19ea`; they do not certify later C2 edits.
Neither report is a named native-reviewer run. The synthetic review was a
static review of an unapplied patch, NOT a completed plant/run/revert exercise.
No application source was altered or needed reverting.

After these reports, the checklist was generalized: its sixteen items are now
feature-independent and the Feature 2 specifics moved into the "Feature 2"
profile at the end of the checklist, with the same meaning. The saved reports
were produced against the earlier, Feature 2-specific wording.

Additional local checks passed: hook script/test syntax, hook configuration
JSON parsing, patch applicability (`git apply --check` without application),
report output-contract checks, and `git diff --check`. The four hook tests
were rerun successfully after report persistence. Existing C1 application
test results were inspected, not rerun for these tooling/documentation changes.

See the [AI-use log and reflection](c2-ai-use-log.md) for assistance scope and
the distinction between local implementation and remaining native proof.

## References and limitations

- [Copilot hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference)
- [Load repository hooks](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-hooks)
- [Configure agent hooks in VS Code](https://code.visualstudio.com/docs/agent-customization/hooks)

The current native reviewer tool list is read/search only. No unavailable Jira
tool, autonomous scan execution, or reviewer filesystem permission is claimed.
Production shipping additionally requires real authentication, dependency
risk triage, and the normal enterprise release controls.
