# User preferences (restated) and conflicts surfaced

Status: restated copy of `modernization/target/inputs/user-preferences.md` (human input, 2026-12-10, project owner). The inputs file is not edited. Nothing below was invented; rows are copied or marked as decided by an ADR.

## Binding constraints (copied)

| ID | Constraint | Classification | How the design honours it |
|---|---|---|---|
| UP-01 | Backend target platform is Java 21 and the current Java ecosystem | Target intention (owner) | `Backend API` on Java 21 (ADR-002) |
| UP-02 | The user interface target is React | Target intention (owner) | `Frontend SPA` on React (ADR-004) |
| UP-03 | Keep in-memory mock data; persistence out of scope unless a later ADR adds it as new scope | Target intention (owner) | `MockDataStore` stays in memory (ADR-006) |
| UP-04 | The dispatcher MCP server stays a Node and TypeScript service; 3 tools, 2 resources, 1 prompt keep their contracts | Target intention (owner) | `Dispatcher MCP Server` unchanged in shape (ADR-005) |
| UP-05 | Fidelity: replicate the legacy 1:1 in function and in the REST contract (paths, status codes, `ApiError` body); only the stack changes | Target intention (E1 scope decision, `modernization/gates/scope-gate.md`) | every ADR; parity proved by ADR-009 |

## Hosting

| ID | Statement | Classification |
|---|---|---|
| UP-06 | No hosting platform fixed; target is containerisable and host-neutral | ASSUMPTION (owner chose "none fixed, keep it host-neutral"); ADR-012 |

## Open items decided by ADR (not fixed by the owner)

| ID | Question | Decision | ADR |
|---|---|---|---|
| UP-07 | React with TypeScript or plain JavaScript | TypeScript. The owner wrote "React JS"; this reading is an ASSUMPTION carried to the gate (see conflict C-5) | ADR-004 |
| UP-08 | Which "latest" versions | Java 21 is binding. Every other version is named by line only and is an ASSUMPTION: no resolver is available offline (`modernization/document/c4-as-is/05-tech-stack.md`, Open questions) | ADR-002, ADR-004, ADR-005 |
| UP-09 | One deployable or several | One backend deployable (modular), plus the two clients as they are today | ADR-001 |

## Enterprise guidelines

None supplied (`modernization/target/inputs/enterprise-guidelines.md` does not exist). Five generic guardrails apply and each is tagged ASSUMPTION in `modernization/target/guardrails.md`.

## Conflicts surfaced (also in `target-architecture.md` §8)

| ID | Conflict | Which case | Resolution in the design |
|---|---|---|---|
| C-1 | UP-05 (replicate 1:1, no authentication in legacy) against the generic secrets/security guardrail | Guardrail is a soft default (generic, ASSUMPTION); preference prevails | Identity stays caller-claimed; the gap is recorded as a risk and a human decision (ADR-007) |
| C-2 | UP-05 against the generic observability guardrail (legacy has no logging or health endpoint) | Soft default | Additive only: logging and a health endpoint outside `/api` (ADR-011); no `/api` contract change |
| C-3 | UP-02 (React dev server) against the hard-coded CORS origin `http://localhost:4200` (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22`) | Preference and legacy fact compatible if the dev port is pinned | Dev server pinned to port 4200; origin becomes configuration with the same default (ADR-011) |
| C-4 | UP-01 (Java 21) against the legacy `synchronized (store)` locking (`backend/src/main/java/com/serviceforge/service/ReservationService.java:45`) | Technical, not organisational | One `ReentrantLock` replaces monitors so the design is safe with virtual threads (ADR-003) |
| C-5 | UP-07: owner said "React JS"; legacy frontend and the MCP server are TypeScript | Open item | TypeScript chosen and argued; the owner must confirm at the gate |
| C-6 | UP-04 (MCP contracts frozen) against the high `zod` advisory in `dispatcher-mcp/package.json:12` | Not a true conflict | Upgrade `zod` inside the unchanged tool contracts (ADR-010) |
| C-7 | UP-03 (no persistence) against NFR-13 (no recovery target) | Consistent: state loss on restart is the legacy behaviour | Keep; no durability target invented |
| C-8 | UP-05 (1:1 error contract) against AC-2.9: E1 records the status and body of a failed field check on `POST /api/jobs` as NEEDS-EVIDENCE, while locked baseline test 29 pins only status 400 with an empty body | Gap in the inputs, not a guardrail clash | The parity harness measures the legacy response and the target copies it (ADR-008, ADR-009) |
