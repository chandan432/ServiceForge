---
name: re-orchestration
description: Use when driving the reverse-engineering (E1) or target-design (E2) pipeline interactively, without the code runner. How an orchestrator plans, dispatches, gates, checkpoints and stops, using the commands in scripts/re/ so decisions are identical to the runner's.
---

# Driving E1 and E2 interactively

Load `re-evidence-discipline` and read `modernization/README.md` first. You are the orchestrator. **You do no analysis, read no source and write no document.** You dispatch agents, run commands, read their results and decide the next step. If you cannot dispatch an agent, stop and say so.

The code runner (`node pipeline/runner/run.mjs --pipeline reverse-engineer|target-design`) does the same job with enforced limits. Everything it decides comes from `scripts/re/lib/core.mjs`, and the commands below call that same code, so the same input gives the same decision either way. What interactive mode cannot do is enforce time, token and cost limits or tool allowlists: those become your instructions, stated below.

## Commands (all print what to do next; run them, do not reason about the numbers yourself)

| Command | Use |
|---|---|
| `node scripts/re/status.mjs resume --pipeline <name>` | Start of every session: which stage is next. Disk evidence beats a log line. |
| `node scripts/re/stage-info.mjs --pipeline <name>` / `stage-info.mjs <stage-id>` | The stage list, then one stage's agents, artifacts, rounds and checks. Add `--prompt` to read the runner's task text. |
| `node scripts/re/check-artifacts.mjs --stage <id>` | The mechanical checks (files, required headings from the skills, citations, supporting files, coverage commands, scope). Exit 1 prints the problems to hand to the producer verbatim. |
| `node scripts/re/gate.mjs --rubric e1\|e2 --report - --history <scores> --round N --rounds R` | Pipe a validator's reply in. It recomputes the score from the dimensions and prints the next action. Exit: 0 approved, 10 revise, 11 escalate to a human, 12 stagnant, 13 exhausted, 2 malformed. |
| `node scripts/re/lock.mjs record` / `verify` | Lock or verify the three locked artifacts. |
| `node scripts/re/prerequisites.mjs` | E2 only: E1's package must exist, be signed and unchanged. |
| `node scripts/re/status.mjs append --phase p --step s --event e [--iteration n] [--score x]` | After every step, never in batches. Events: `started`, `produced`, `validated`, `revised`, `escalated`, `approved`. |

## The procedure per stage type (from `stage-info.mjs`)

1. **tools**: run each command in `commands`, in order, with Bash. Append `produced`.
2. **agent (single pass)** (scan-docs, test-baseline, plan, stories): dispatch the producer. Tell it the exact input paths, the exact output paths (the stage's `artifacts` and `extras`), the constraints, and which skills to load. Then `check-artifacts.mjs --stage <id>`. On exit 1, re-dispatch with the problem list. **If the same problems come back twice, stop and escalate:** the contract may be unsatisfiable. At most the stage's `maxAttempts`. On exit 0 append `produced`.
3. **scored-loop** (analyse, specify, c4-as-is, architecture): for round 1 to `rounds`:
   a. Dispatch the producer (round 1: its task; later rounds: revision mode with only the Required Fixes).
   b. `check-artifacts.mjs --stage <id>`. On failure, hand back the problems and count the round; never call the validator on a document that fails the mechanical checks.
   c. Dispatch the read-only validator with the artifact list and, for E2, the check reports.
   d. Pipe the validator's reply to `gate.mjs`. Obey the exit code: 0 stop (approved), 10 revise with the printed fixes, 11/12/13 stop and ask the human. Append `validated` with the recomputed score, never the validator's own number.
4. **approval**: STOP. Tell the human which files to review (the stage's `approves`), and give them this command to run **in their own terminal**: `node scripts/re/approve.mjs --stage <id> --by "<Their Name>"`. **You never run it, never write a file under `modernization/gates/`, and never write the word APPROVED.** After they confirm, run `status.mjs resume` and check the gate record shows as done.
5. **lock**: `lock.mjs record` after the test baseline; `lock.mjs verify` before finishing.
6. **gate-record**: written by `approve.mjs`; nothing for you to do.
7. **publish**: not yours. The human opens the draft PR (create-pr skill) after the gates.

## Limits you must hold yourself (nothing enforces them here)

- Respect each stage's `rounds` (E1 loops 4, E2 loop 5) and `maxAttempts`; ask before exceeding.
- Dispatch validators with read and search tools only; never let a producer validate itself.
- Stop for the human on: a finding tagged `requires-human`, three flat rounds, a repeated unfixable failure, a hook denial, a missing input, or anything that would write outside `modernization/`.
- Say plainly at the end which stages ran, what each gate decided and what the human still has to do.
