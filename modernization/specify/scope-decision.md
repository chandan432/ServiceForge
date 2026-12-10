# Scope decision

Status: draft. Phase 3 (Specify). Evidence tier: tier-1 AST graph (`modernization/analyse/code-graph-raw.md:5`).

## Decision

**Scope: full.** Every capability reachable from an entry point, in `backend/`, `frontend/` and `dispatcher-mcp/`, is carried into the feature catalog (`modernization/specify/functional-requirements.md`). Only the four members on the approved dead-code exclusion list are left out (`modernization/analyse/dead-code-analysis.md:22-27`): the 4-argument `bookJob`, `Job#setStatus`, `Technician#setName` and `Technician#setRegion`. Nothing else is merged away or deferred.

## Evidence

| Evidence | Figure or fact | Source |
|---|---|---|
| Size of the subject | 45 production files, 1889 lines (small enough that a full conversion is not a sizing risk) | `modernization/scan/source-inventory-raw.md:25` |
| Reachability | 202 of 237 graph nodes reachable from 31 entry points | `modernization/analyse/dead-code-analysis.md:7` |
| Dead code | Only 4 members survive as exclusions, all setters or a superseded overload; no whole module or screen is dead, so a "merge" has nothing to drop | `modernization/analyse/dead-code-analysis.md:22-29` |
| Three contexts bound together | The Angular screens and the MCP server both reach the backend only over HTTP (module edges `frontend/src/app/services` to controller: 8; `dispatcher-mcp/src/index.ts` to controller: 10), so none of the three can be left out without breaking a consumer of the other | `modernization/analyse/code-graph-raw.md:534`, `modernization/analyse/code-graph-raw.md:541` |
| Shared consistency boundary | The scheduling and the parts-reservation code share one store monitor, and reservation reads jobs from that store; splitting them (partial) would change a consistency boundary that is today implicit | `modernization/analyse/domain-model.md:115`, `modernization/analyse/domain-model.md:108` |
| Reservation logic is the dense core | `ReservationService` is 326 lines of the 1889; it carries 19 of the 42 confirmed business rules (BR-12 to BR-30) | `modernization/scan/source-inventory-raw.md:56`, `modernization/analyse/business-rules.md:27-45` |
| Compliance flows | Four personal-data flows (customer name, technician name, reservation user/owner) cross every one of the three subject folders, so a partial scope would leave some of them unmigrated and unreviewed | `modernization/scan/compliance-map.md:15-18` |
| No hidden capability outside the entry points | The graph lists 31 entry points, all of which land in a feature (see `Capability coverage` in the catalog) | `modernization/analyse/code-graph-raw.md:15-49` |

Argument: the code base is small, almost fully reachable, and its three runtime pieces depend on each other only through the HTTP contract. A merge would have to name something to fold away and the exclusion list gives only four members; a partial scope would cut across the shared store and the three HTTP consumers. Full is the only option that follows from the measured facts. This is not an argument from delivery preference.

## Alternatives rejected

| Alternative | What it would have cost | Why rejected |
|---|---|---|
| **Merge** (fold the legacy into a smaller target scope) | Dropping or collapsing capabilities that are reachable and tested, such as the batch reservation endpoint or the dispatch-brief resource, which breaks the 1:1 fidelity mandate. | No module is dead; the exclusion list has 4 members, not enough to shrink the scope (`modernization/analyse/dead-code-analysis.md:22-27`). |
| **Partial** (convert named modules only, for example scheduling and leave the reservation code) | A permanent split of the shared store monitor, a second runtime to keep the old reservation behaviour alive, and the MCP tools `get_part_stock` and `reserve_part_for_job` would still talk to legacy code. | The contexts share one lock and one data holder (`modernization/analyse/domain-model.md:115`); the MCP server and the Angular page each consume both contexts (`modernization/analyse/code-graph-raw.md:534-545`). |

## Open assumptions

1. **Wording of the validation failure for a booking request.** The backend declares no handler for Bean Validation on `POST /api/jobs`; the exact status and body is `NEEDS-EVIDENCE` (`modernization/analyse/business-rules.md:17`). The catalog repeats it as `NEEDS-EVIDENCE`.
2. **Regulation.** Which privacy regulation applies to `customerName` is `NEEDS-EVIDENCE` (`modernization/scan/compliance-map.md:28`).
3. **Job lifecycle.** `COMPLETED` and `CANCELLED` exist as values but nothing sets them in production, so no "complete" or "cancel" capability is catalogued (`modernization/analyse/dead-code-analysis.md:29`). If the business expects one, that is new scope, not legacy.
4. **Test seam.** The 4-argument `bookJob` is excluded from the catalog but tests call it (`modernization/analyse/dead-code-analysis.md:37`); a rebuild must keep the overload or update those tests.
5. **Graph blind spots.** The graph does not see reflection or Jackson, and the exclusions rest on searches, not on execution (`modernization/analyse/dead-code-analysis.md:98`).
6. **Performance, availability and other service levels.** No measured figure exists in the subject; any such number is `NEEDS-EVIDENCE`.

## Gate

Gate: PENDING
