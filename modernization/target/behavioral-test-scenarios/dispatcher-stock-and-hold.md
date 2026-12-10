# Capability: dispatcher assistant checks stock and requests a hold (feature F-8)

Stories S-09 and S-16. Same harness as `dispatcher-technician-match.md`. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| SH-01 | Given FILTER-01 in stock, when `get_part_stock` is called with `sku`, then it returns `sku`, `name`, `availableQuantity` and makes one GET. | AC-8.1, AC-8.5 | baseline #43 `DoD 4 and 5: stock and reservation requests preserve data and backend retry/status/errors` |
| SH-02 | Given a first and a repeated `reserve_part_for_job` with the same content, when called, then the body is passed through unchanged, the result is the hold result plus `created` true (backend 201) and then false (backend 200). | AC-8.2, AC-8.5 | baseline #43 (`created` true then false on replay) |
| SH-03 | Given blank `sku`, `jobId` 0, `quantity` 0, `quantity` 2147483648, an extra key, and a quantity of exactly 2147483647, when the tools are called, then the first five are refused before any backend call and the last is accepted. | AC-8.3 | baseline #44 `DoD 6: invalid inputs contact no backend; errors and unknown write timeout are actionable` (blank sku, jobId 0, quantity 0); the upper bound and extra-key cases are new probes (NFR-07 value 2147483647, `dispatcher-mcp/src/index.ts:22`); they are recorded against the legacy first |
| SH-04 | Given backend answers 400, 403, 404 and 409 with a message and a 500, when the tool runs, then the first four are passed on as a tool error with `code` BACKEND_ERROR, the message and `status`, and the 500 becomes a generic message saying a write's outcome may be unknown, without stack text. | AC-8.6 | baseline #43 (400, 404, 409), #44 (generic 500); 403 is a new probe |
| SH-05 | Given the server is listed, when the description of `reserve_part_for_job` is read, then it says a hold may be requested only after explicit human approval enforced by the host and that the mock user is not authentication; its annotations are non-destructive and idempotent. | AC-8.7, AC-8.5 | gap AC-8.7; baseline #41 (only `reserve_part_for_job` is not read-only) |
| SH-06 | Given the target frontend source, when `reserve_part_for_job` and `get_part_stock` are searched, then nothing is found. | AC-8.4 | gap AC-8.4 (absence scenario) |
