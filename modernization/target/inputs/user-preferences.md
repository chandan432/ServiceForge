# User preferences for the target design (human input)

Status: human input, captured 2026-12-10 from the project owner. Written by a person's instruction, not derived by an agent. The architecture agent treats every row marked **Binding** as a hard constraint and must not change it; rows marked **Open** or **ASSUMPTION** must be decided or carried forward by an ADR, never silently filled in.

## Binding constraints (stated by the owner)

| ID | Constraint | Source |
|---|---|---|
| UP-01 | Backend target platform is **Java 21** and the current Java ecosystem ("latest Java technologies"). | owner, 2026-12-10 |
| UP-02 | The user interface target is **React**. | owner, 2026-12-10 |
| UP-03 | **Keep in-memory mock data.** The legacy has no database and the repository rule is that a database needs a recorded decision. Persistence is out of scope unless a later ADR adds it as new scope. | owner, 2026-12-10 |
| UP-04 | The dispatcher MCP server **stays a Node and TypeScript service**: it is a thin adapter over the REST API, and its three tools, two resources and one prompt keep their contracts. | owner, 2026-12-10 |
| UP-05 | **Fidelity:** replicate the legacy 1:1 in function and in the REST contract (paths, status codes, `ApiError` body). Only the technology stack changes. | E1 scope decision (`modernization/gates/scope-gate.md`) |

## Hosting and deployment

| ID | Statement | Status |
|---|---|---|
| UP-06 | No hosting platform is fixed. The target is containerisable and host-neutral. | **ASSUMPTION** (owner chose "none fixed, keep it host-neutral") |

## Open items the architecture must decide by ADR (not fixed by the owner)

| ID | Question | Why it is open |
|---|---|---|
| UP-07 | React with TypeScript or plain JavaScript? | The owner said "React JS"; the legacy frontend is TypeScript, so this must be argued, not assumed. |
| UP-08 | Which "latest" versions of Java libraries and frameworks (web framework, build tool, test tools)? | No version was named; the agent must propose and mark any version it cannot verify from the repository as an ASSUMPTION. |
| UP-09 | System shape: one deployable or several? | Not stated. E1 found one shared store lock across three contexts, which is evidence to weigh, not a decision. |

## Enterprise guidelines

None were supplied. The architecture agent applies the five generic guardrails (layering, dependency direction, secrets, observability, versioning) and tags each one as an **ASSUMPTION**, stated prominently at the gate.
