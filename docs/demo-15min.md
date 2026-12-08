# 15-minute demo script: an orchestrated, guarded, recoverable pipeline

Audience takeaway: **one instruction runs a multi-agent pipeline, a person approves only
what a person must, and every guardrail has a test that fails when it is removed.**
The pipeline's most important output today is an honest **No-Ship**.

Everything below runs offline and costs no tokens unless marked LIVE. Run from the
repository root. Rehearse once; the whole offline path takes about 3 minutes of machine time.

## Before you start (not on stage)

```bash
PYTHON=.venv/bin/python HF_HUB_OFFLINE=1 scripts/verify-pipeline.sh   # expect: RESULT: ALL CHECKS PASSED
```

Have open: `docs/README.md`, `docs/evidence/20261203T070111-new-feature/review/review.md`,
`docs/claude-host-assessment.md`. **Do not promise a live agent run:** the Copilot account
hit its monthly quota during this work (see 8:00), and no live Claude stage has been run.
The 8:00 segment reads `.pipeline-runs/20261203T083114-verify/escalation.md`, which is a local,
git-ignored run folder: it exists on the machine that did this work, not in a fresh clone.

## Timeline

| Min | Segment | Show | Say |
|---|---|---|---|
| 0:00 | Frame | `node pipeline/runner/run.mjs --list` | Three pipelines, one command. `new-feature` is 17 stages: preflight, worktree, memory, BA, **human approval**, design, **human approval**, memory, developer, tester, QA, live MCP, dependency audit, independent review, memory write, draft PR (opt-in `--publish`), ship gate. |
| 1:30 | Orchestration | Open `docs/evidence/20261203T070111-new-feature/report.md` (curated copy of the Feature 5 demo run) | Real run: 13 stages passed, 271 s, 641k tokens, 68 credits, **75% of input served from cache**. It ended at the ship gate: No-Ship. Roles are separate agents with scoped tools; the runner, not an agent, decides what comes next. |
| 3:00 | Minimal intervention | `docs/evidence/20261203T070111-new-feature/MANIFEST.md`; "Approvals" below | In that run the only human inputs were the one-line intent and `--approve spec-approval`. Since then the runner records an approval as a named person, a time, and the SHA-256 of the spec contract (intent, scope, assumptions, Definition of Done, review profile), and tells the reviewer if an agent changed that contract afterwards. **That record is new: it is unit-tested, but the Feature 5 run predates it and has none.** |
| 4:30 | Guardrails | `node --test pipeline/runner/test/hosts.test.mjs pipeline/runner/test/stages.test.mjs` | Agents cannot push, delete, use the network, or edit `.github/`, `.claude/`, rules, memory or evidence. Tool lists are per stage; the reviewer is read-only. Limits per stage and per run: attempts, wall time, tokens, model calls, credits/USD. Before an agent may write, a **canary** pipes a fake token into the hook and refuses to run if it is not blocked. |
| 6:00 | A guardrail we found failing | `node --test .github/hooks/secrets-scan.test.mjs` (the symlink test) | While adding the canary it failed: invoked through a symlinked path (macOS `/var`), the hook silently did nothing, i.e. **allowed every write**. Fixed, with a regression test. Also: Claude Code treats exit 1 as non-blocking, so under `--host claude` every failure exits 2. |
| 7:00 | Recovery | Report "Recovery actions" in the Feature 5 run | Three real recoveries: approval pause then resume; the QA gate failed on traceability and passed after the rule was extended to whole test classes; the reviewer's malformed verdict was retried with the validator's feedback. Failure classes: transient (backoff), invalid-output (retry with feedback), limit and gate (stop for a human), fatal (no retry). Completed stages are checkpoints. |
| 8:00 | Recovery, live | `cat .pipeline-runs/20261203T083114-verify/escalation.md` | A real failure from today: Copilot returned 402 quota exceeded. The first version retried it as transient and burned both attempts in about 10 s. Now it is a **limit** with the exact cause and a next step. We resumed it: four completed stages were skipped from checkpoints, the live-MCP stage reran on purpose (it owns a backend process), and the review stopped again on the same quota error. |
| 9:00 | Memory and tokens | `PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --role developer --feature feature-2 --query "implement reservation without changing technician scheduling buffer"` | Stages get a cited block of at most 500 tokens (152 here), not the history. Namespace and branch isolated, mandatory topics or STOP. Writes are now gated: the source must be **committed and unmodified**, evidence must be a committed non-ignored file, and active memory needs a named approver. |
| 10:30 | Provenance, honestly | `git show 924b01e:memory_pipeline/memory_store.json \| grep -c feature-5.review-outcome` (shows 3 lines, the earlier commit) against the same grep on the file in the working tree (0) | The Feature 5 memory records cited an ignored run folder and an uncommitted review. They are removed from the store (history keeps them). The Feature 2 record now cites a durable curated copy under `docs/evidence/`. |
| 11:30 | MCP | `node --test dispatcher-mcp/test/feature-4.test.mjs`; MCP line in any report | Live acceptance: the runner starts a disposable backend on a free port, drives the MCP server over stdio, and checks 9 contract points. Review agents get only the two read-only tools; the reservation write tool is denied. |
| 12:30 | Gate and verdict | Open the Feature 5 `review.md`, verdict line; `docs/evidence/.../review/hook-attestation-posthoc.md` | Review returned **No-Ship**: S-1 (hook proof), S-4 (dependency risk), D-1/D-3 (spec approval not recorded). The attestation replays every agent write over the base revision and matches the final files byte for byte (6 of 6). That closes the "exact diff, including later edits" gap the reviewer named; the host transcripts it points to remain in the ignored run folder. It does **not** flip S-1: the reviewer or a human decides, and the review stays No-Ship. |
| 13:30 | Hosts and limits | `docs/claude-host-assessment.md` table | Copilot is proven live; Claude is implemented and tested against a fake CLI only. We do not transfer proof between hosts. |
| 14:30 | Close | | What a human still owns: the risk acceptance, the merge, and the decision to run live on Claude. |

## Commands you can paste

```bash
# Local verification, all eight groups
PYTHON=.venv/bin/python HF_HUB_OFFLINE=1 scripts/verify-pipeline.sh

# Runner guardrails and recovery (no model, no network)
node --test pipeline/runner/test/*.test.mjs

# Rebuild the exact-diff hook attestation for the Feature 5 run from raw logs
node scripts/attest-run.mjs 20261203T070111-new-feature

# Rehearse the whole verify pipeline on the Claude host with a FAKE CLI (plumbing only)
FAKE_SCENARIO=ok FAKE_REPLY_FILE=$PWD/pipeline/runner/test/fixtures/rehearsal-review.md CLAUDE_BIN=$PWD/pipeline/runner/test/fake-claude.mjs \
  node pipeline/runner/run.mjs --pipeline verify --feature feature-2 --host claude
```

The last command uses a canned reply; its report is plumbing, not a review. Say so out loud.

## Approvals, concretely

```bash
node pipeline/runner/run.mjs --resume <run-id> --approve spec-approval --approved-by "Your Name" --approval-note "why"
```

Writes `spec-approval/approval.json` and `approvals.jsonl` (who, when, which spec hash).
Approving does not approve risk, hooks or merge.

## Design in two sentences

The **runner is deterministic code** (limits, retries, validators, gates, evidence);
agents only produce artifacts that validators and tests then check, so a model cannot
talk its way past a gate. **Evidence beats assertion:** every claim in a report points
to a file, and anything that cannot be proven says so (`No-Ship`, `unverified`).

## Limitations to state

- **Copilot quota is exhausted** for this account. No new live Copilot agent run was possible; the Feature 5 and Feature 2 runs shown are from earlier today.
- **Claude host: not run live.** Fake CLI only; eight behaviours are unverified (listed in the assessment).
- The hook log is a local file, not tamper-proof; the hook does not cover shell-written files, unknown tools or encoded secrets. The attestation is evidence for S-1, not a certificate.
- **Feature 5 is a disposable demo,** not an approved change; its code is not in the repository.
- Dependency findings are **untriaged**; see [dependency-triage.md](dependency-triage.md). Nobody has signed a risk acceptance.
- Claude cost limits are first guesses; Copilot limits come from three real runs.
- No Ship verdict exists for any feature, and none was manufactured.
- Mock data, in-memory backend, local-only MCP: a training boilerplate, not a production system.
