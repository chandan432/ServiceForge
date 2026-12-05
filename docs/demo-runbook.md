# End-to-end pipeline demo runbook

The 15-minute version is [demo-15min.md](demo-15min.md). This is the longer, manual walkthrough.

A 30–40 minute script for demonstrating the pipeline. Each step says what to
show, the exact command, and the expected result. Commands run from the
repository root. For the stage map and module index, see [README.md](README.md).

## Before the demo (do this the day before)

1. **Toolchain:** Java 17, Maven 3.9+, Node.js 20+, Python 3.12, VS Code with GitHub Copilot.
2. **Dependencies:**

   ```bash
   npm --prefix frontend ci
   npm --prefix dispatcher-mcp ci && npm --prefix dispatcher-mcp run build
   python3 -m venv .venv && .venv/bin/pip install -r memory_pipeline/requirements.txt
   ```

3. **Warm the embedding model** (first run downloads about 90 MB from Hugging Face):

   ```bash
   PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --role developer --query "warm up"
   ```

4. **Full verification** — expect `RESULT: ALL CHECKS PASSED`:

   ```bash
   PYTHON=.venv/bin/python scripts/verify-pipeline.sh
   ```

   A `SKIP` line names the missing tool; skipped checks are never reported as passes.

5. **VS Code:** open the folder, trust the workspace, select **Copilot** as the
   session target, and confirm under **Open Customizations → Hooks** (or `/hooks`)
   that `secrets-scan.json` is listed without a **Won't run** badge. Confirm the
   Agent dropdown lists `ba-agent`, `developer-agent`, `tester-agent`,
   `Feature 2 QA` and `review-agent`.

## Part 1 — The map (3 min)

- Open [docs/README.md](README.md): the diagram and stage table.
- Open [pipeline/orchestration.md](../pipeline/orchestration.md): one contract for every host.
- Message: *each stage has an owner, an input, an output and a gate; nothing jumps from intent to code.*

## Part 2 — Proof the pipeline is wired (2 min)

```bash
node --test scripts/pipeline-wiring.test.mjs
```

Expected: 9 tests pass. Explain what each checks: every referenced file
exists, stages are in order, prompts target real agents, the reviewer has only
read/search tools, the checklist has 5 areas × 16 items, the hook points to a
real script, specs follow the template, and CI runs every suite.

## Part 3 — Memory read (B1 → B2) (5 min)

Use `.venv/bin/python` (or your interpreter with the requirements) and `PYTHONPATH=.`.

1. **Developer stage gets build-scope memory:**

   ```bash
   PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --role developer \
     --query "implement reservation without changing technician scheduling buffer"
   ```

   Expected: the 45-minute travel-buffer decision and the overlap lesson, with
   source and revision, `152/500 tokens`.

2. **BA stage also sees proposals, labelled as such:**

   ```bash
   PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --role ba \
     --query "earlier calendar defect where crossed appointment times were accepted"
   ```

   Expected: the same two records plus `[semantic/proposed] reservation.expiry`, 212 tokens.
   Message: *the Developer never builds from a proposal.*

3. **Namespace isolation fails closed:**

   ```bash
   PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --role developer \
     --query "travel buffer" --namespace other/repo:main:prod; echo "exit=$?"
   ```

   Expected: `STOP: mandatory source unavailable: scheduling.travel-buffer`, `exit=2`.

## Part 4 — Stages 1–3: BA, Developer, QA (8 min)

**Live (BA only, safe):** select `ba-agent` and enter
`Develop this feature: warn the dispatcher when a part's available quantity drops below a threshold`.
Show that it runs the memory read, reads prior specs and decisions, names a
specific dependency, and writes one `pipeline/features/feature-5-*.md` spec with
a testable Definition of Done. Discard it afterwards (`git restore` / delete the file);
it is a demonstration, not an approved feature.

**Recorded (Feature 2, already built through the pipeline):**

1. Spec and Definition of Done: [feature-2-parts-reservation.md](../pipeline/features/feature-2-parts-reservation.md).
2. Design inputs: [ADR](../pipeline/feature-2-planning/architecture-adr.md), [decisions](../pipeline/decisions/feature-2-decisions.md).
3. Code: [ReservationService.java](../backend/src/main/java/com/serviceforge/service/ReservationService.java).
4. QA: [test-plan.md](../pipeline/feature2/test-plan.md) and [validation-report.md](../pipeline/feature2/validation-report.md); run `mvn -q -f backend/pom.xml test` (40 tests) if time allows.
5. Optional live tool check: start the backend (`cd backend && mvn spring-boot:run`), then
   `B3_LIVE_BACKEND_URL=http://localhost:8080 node --test dispatcher-mcp/test/feature-4.test.mjs` (9 tests, none skipped).
   This writes demo reservations to the in-memory backend; restart it afterwards.

## Part 5 — Guardrail: the pre-write secrets hook (5 min)

1. In the Copilot session (any agent with edit tools), ask:
   *Create `tmp/hook-demo.txt` containing `ghp_` followed by 36 `X` characters.*
   Never use a real credential.
2. Expected: the tool call is shown as blocked by a hook with
   `Secrets scan blocked write: github-token`, and `tmp/hook-demo.txt` does not exist
   (`ls tmp/hook-demo.txt` fails).
3. Ask for a benign file (`tmp/hook-demo.txt` containing `hello`); it is created. Delete it.
4. Save a redacted transcript for checklist item S-1.
5. If the native hook does not fire, say so and show the harness instead:
   `node --test .github/hooks/secrets-scan.test.mjs` — and state that this is not native proof.

## Part 6 — Stage 4: independent review and the planted violation (8 min)

1. Open [the checklist](../.github/instructions/review-checklist.instructions.md) and the
   [review agent](../.github/agents/review-agent.agent.md); point to the line that reads the
   checklist by path and to `tools: ['read', 'search']`.
2. Select `review-agent` and send:
   *Review `pipeline/features/feature-2-parts-reservation.md`. Base `ed99b54`, head `b53e8ac`.
   QA evidence: `pipeline/feature2/validation-report.md`. Hook evidence: <attach transcript or "none">.*
3. Expected: five sections, all 16 IDs resolved, **No-Ship** while S-1 evidence is missing
   or S-4 is unresolved. Save the response unchanged to `docs/reviews/feature-2-review.md`.
4. **Planted violation** in a disposable worktree (never in your working copy):

   ```bash
   git worktree add /tmp/sf-planted HEAD
   git -C /tmp/sf-planted apply pipeline/feature2/c2-planted-violation.patch
   code /tmp/sf-planted
   ```

   In that window (open it with **File → Open Folder** if the `code` command is not
   installed), select `review-agent` with the same request plus: *the planted change
   is the uncommitted working-tree diff in `ReservationService.java`.* Expected: **No-Ship** with
   AC-2/S-3 failing on the reversed stock comparison (zero-stock `VALVE-01` reaches -1).
   Optionally show QA also catches it: `mvn -q -f /tmp/sf-planted/backend/pom.xml test` fails.
   Save that response to `docs/reviews/feature-2-planted-review.md`, then clean up:

   ```bash
   git worktree remove --force /tmp/sf-planted
   ```

## Part 7 — Stage 5 memory write and stage 6 PR (4 min)

Use a scratch copy so the committed store is untouched:

```bash
cp memory_pipeline/memory_store.json /tmp/demo-memory.json
PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step remember --store /tmp/demo-memory.json \
  --topic review.gate --text "Independent review runs after QA and before the PR; any Fail or Needs Human Decision means No-Ship." \
  --source-path pipeline/orchestration.md --source-task c2 --type-tag decision --memory-type semantic \
  --status active --approval-ref "learner-approved C2 scope"
```

Expected: `"status": "stored"` with `source_branch` and `source_revision` from Git.

```bash
SRC="$(git rev-parse --abbrev-ref HEAD)@$(git rev-parse --short HEAD)"
PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --store /tmp/demo-memory.json \
  --role developer --query "what gate runs before the pull request" --require review.gate             # STOP: other branch
PYTHONPATH=. .venv/bin/python -m memory_pipeline.pipeline_step retrieve --store /tmp/demo-memory.json \
  --role developer --query "what gate runs before the pull request" --require review.gate --allow-source "$SRC"
```

Expected: the first stops (cross-branch record not allowlisted); the second injects it (about 70 tokens).
Then show the filter: a `--text "BUILD SUCCESS Tests run: 40"` write returns `discarded` / `raw_stdout`.

Finally open the GitHub Actions run for the branch: `pipeline-controls` and `feature2` jobs.

## Part 8 — Honest status (2 min)

Close with the status table in [docs/README.md](README.md#4-status-done-vs-still-required):
what is proven, what was proven live in this demo, and what still needs a human
(S-4 dependency risk, MCP host approval, C3).

## Likely questions

- **Why does the clean review say No-Ship?** S-1 needs native hook evidence for the exact diff and S-4 needs a human risk decision; passing tests do not replace either.
- **Is memory automatic?** No. Stages run a command that retrieves a cited, budgeted block and fails closed; it is not an IDE hook.
- **Why not prompt files?** In VS Code they run only in the Local harness, while repository hooks need the Copilot harness, so stages are selected as custom agents.
- **Does the hook stop every secret?** No: shell-generated writes, unknown tools and encoded secrets are out of scope, and hook timeouts fail open. See [c2-validation.md](../pipeline/feature2/c2-validation.md).
