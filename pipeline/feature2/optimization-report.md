# C1: Feature 2 pipeline inventory and optimization report

**Status:** Inventory and proposals only. No pipeline optimization has been
implemented or measured. This report is about the development pipeline, not
the correctness of the reservation application.

## What exists

| Component | Evidence | Current role and limitation |
|---|---|---|
| Requirements and decisions | [Feature 2 spec](../features/feature-2-parts-reservation.md), [implementation decisions](../decisions/feature-2-decisions.md), [A3 ADR](../feature-2-planning/architecture-adr.md) | The current spec and decisions describe implemented behavior. A3 documents are historical planning inputs; read their status in context. |
| Build and test roles | [Developer agent](../../.claude/agents/developer-agent.md), [tester agent](../../.claude/agents/tester-agent.md), [tester prompt](../../.github/prompts/tester-agent.prompt.md), [C1 QA agent](../../.github/agents/qa-agent.agent.md) | The C1 QA instructions map the current Definition of Done to existing tests, add only uncovered behavior, and report scope limits. |
| Skills and rules | [Build skill](../../.claude/skills/build-code-skill/SKILL.md), [migration skill](../../.claude/skills/migration-safety-skill/SKILL.md), [booking rule](../rules/no-overlap-booking.md) | Stack and data-model conventions are already separate skills; the scheduling buffer rule remains binding. |
| Reservation critic | [ReservationCritic.java](../../backend/src/main/java/com/serviceforge/service/ReservationCritic.java) | A deterministic in-process application check, not a separate review agent or a human approval gate. |
| Memory | [B2 audit](../../memory_pipeline/memory-audit-report.md) | The local JIT demo has a 500-token memory-block ceiling; it is not wired into the live IDE agent loop, and stale records are a documented risk. |
| Dispatch tools | [MCP README](../../dispatcher-mcp/README.md) | Stock and availability are live tools. The reservation write requires a host-controlled human approval gate; deny/approve verification remains open. |
| B4 | [Refund-agent design](../b4-guardrails/refund-agent-guardrails.md) | Design and calculator for a different scenario; no Feature 2 job-notes guardrail or critic *agent* was delivered by B4. |
| Existing tests | [Service tests](../../backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java), [REST tests](../../backend/src/test/java/com/serviceforge/controller/Feature2RestDefinitionOfDoneTest.java), [screen test](../../frontend/test/feature-2-screen.test.cjs) | Mapped to the current spec in the [C1 test plan](./test-plan.md); see the [validation report](./validation-report.md) for names and observed outcomes. |

## Candidate improvements

Each candidate is a proposal, not a claimed saving or completed implementation.

| Change | Because | Expected effect | How to verify before accepting |
|---|---|---|---|
| Have the C1 QA task identify existing tests before adding cases, then map each current Definition of Done item to a test and actual result. | Feature 2 already has service, REST, and screen tests; blindly generating another suite duplicates work and may hide gaps. | Less duplicate test work and a clearer list of genuinely missing behavior. | Review the mapping against every current criterion; run the named tests and add only uncovered behavior. |
| In future memory use, check source revision and current approval status before injecting a recalled decision; fail visibly on stale or unverifiable facts. | The B2 audit explicitly says sources and revisions are not revalidated. For example, its historical expiry status predates the current approved decision. | Reduce stale context without loading the complete history on every turn. | Change the source and verify stale memory is rejected or refreshed; verify current approved facts still retrieve within the 500-token block limit. This requires implementation, not just prompt wording. |
| Supply agents with the current spec, relevant decision, and applicable rule by path at the handoff, loading other skills only when their trigger applies. | The tester starts from a fresh context and the build and migration skills have different triggers. Repeating unrelated history is not a substitute for explicit inputs. | Smaller, more relevant context and less ambiguity; actual token savings are not yet measured. | Compare recorded input tokens for the same task before and after; check the agent still reads all mandatory sources and correctly applies the booking and migration rules. |

## Rejected optimization

Do **not** remove the reservation critic, reuse a stale stock result, or skip
the shared-lock checks to reduce calls or latency. Confirmation requires a
current check under the lock in the ADR. No performance gain would justify
silently weakening that invariant.

## C1 follow-up and gaps

- The classroom homework assumes five stories and EC-1 through EC-10, while
  our current spec has a different Definition of Done. Trace the actual spec
  rather than claiming those classroom IDs exist.
- The overlap bug described in the homework is historical: see the
  [Feature 1 decision](../decisions/feature-1-decisions.md). Keep regression
  coverage; do not describe the old bug as currently intentional.
- A standalone job-notes injection guardrail file and a reservation critic
  *agent* are not present. Test the existing application's actual note
  handling and critic behavior; do not claim a missing hook or agent ran.
- C1 test planning, the QA-agent instructions, suite evidence, and the
  automatic GitHub Actions workflow are now present on this branch. Their
  local test results are recorded in the [validation report](./validation-report.md).
- The first remote Actions run failed because the frontend had no lockfile for
  `npm ci`. Adding `frontend/package-lock.json` fixed that; rerun
  [46929378971](https://github.com/chandan432/ServiceForge/actions/runs/46929378971)
  passed. The optional live MCP test also passed against a disposable local
  backend. The frontend check is not browser-based.
- No production optimization was implemented or claimed: the classroom
  assumptions do not establish which production behavior to change or a
  measurable baseline. The three candidates above remain proposals until a
  valid baseline and acceptance criteria are agreed.
