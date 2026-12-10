# LLD: `dispatcher-mcp/src`

Mode: Rewrite with compliance review (routing table, total 20; wave 5). Container: `Dispatcher MCP Server`; Node 22 LTS [ASSUMPTION A-1], TypeScript, `@modelcontextprotocol/sdk`, `zod` upgraded (ADR-005, ADR-010). Tasks: T-14, T-15, T-16, T-17. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Offer three tools, two resources and one prompt over stdio with unchanged names, schemas, annotations and outputs (UP-04): `get_technician_availability`, `get_part_stock`, `reserve_part_for_job`, `parts-catalogue`, `dispatch-brief`, `prep-job-dispatch` (`dispatcher-mcp/src/index.ts:39`, `:71`, `:81`, `:93`, `:105`, `:153`).
- Be a thin client of the unchanged REST API with a 5000 ms timeout, refused redirects and four error codes (NFR-03; AC-10.5, AC-10.6).
- Own NFR-03, NFR-04 (brief under 2048 bytes), NFR-05 (100 parts), NFR-07 (2147483647).
- Upgrade `zod` to a release `npm audit` clears with the schemas identical; escalate to a person if the SDK peer range blocks it (`dispatcher-mcp/package.json:12`, ADR-010).

## API surface

Files after conversion keep the legacy split: `src/backend.ts` (`McpRegistrations` is `src/index.ts`; `BackendClient` and `BackendError` are `src/backend.ts`, target-architecture §4).

```ts
export class BackendError extends Error { constructor(readonly code: "TIMEOUT"|"INVALID_RESPONSE"|"CONNECTION_ERROR"|"BACKEND_ERROR"|"INVALID_JOB", message: string, readonly status?: number) }
export class Backend { constructor(baseUrl: string);                       // throws Error on non-http(s), credentials, query or fragment (AC-10.2)
  request<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<{ data: T; status: number }> }
export const positiveId = z.number().int().positive().safe();
export const nonblank = z.string().regex(/\S/);
```

Tool inputs (all `.strict()`): `get_technician_availability {jobId: positiveId, technicianId?: positiveId}`; `get_part_stock {sku: nonblank}`; `reserve_part_for_job {requestId: nonblank, jobId: positiveId, sku: nonblank, quantity: int positive max 2147483647, user: nonblank, notes?: string}`. Annotations: first two read-only, `openWorldHint: false`; the reserve tool `readOnlyHint: false, destructiveHint: false, idempotentHint: true`. Prompt `prep-job-dispatch {jobId: string matching /^[1-9]\d*$/}`. Resource URIs `serviceforge://catalog/parts`, `serviceforge://session/dispatch-brief`. Server identity `serviceforge-dispatcher` `1.0.0`; base URL `SERVICEFORGE_BASE_URL`, default `http://localhost:8080` (`dispatcher-mcp/src/index.ts:9-10`). Citations for all of the above: `dispatcher-mcp/src/index.ts:11-90`, `dispatcher-mcp/src/backend.ts:1-28`. [Confirmed fact]

Error contract: a tool failure is `{ isError: true, content: [{type:"text", text: JSON.stringify({code, message, status?})}] }`. Backend 400, 403, 404, 409 with a `{message}` body pass the message on; any other non-OK status becomes a generic message that for writes says the outcome may be unknown (`dispatcher-mcp/src/backend.ts:83-91`). Non-`BackendError` exceptions are rethrown (`dispatcher-mcp/src/index.ts:29-31`).

## Data ownership

None; nothing is persisted (AC-10.4). Customer names are never forwarded: the job schema lists no `customerName` and the target keeps an explicit allow-list (`jobSchema` is `z.object` that drops unknown keys; a test fails if the field appears in any output) (PII-02, T-AC-3). Technician `name` and reservation `owner` are returned by design (PII-03, PII-04).

## Internals

- Request: `fetch(new URL(path, base), { method: write ? "POST" : "GET", headers: write ? {"content-type":"application/json"} : undefined, body, redirect: "error", signal: AbortSignal.timeout(5000) })`; then `response.json()`; map: aborted signal to TIMEOUT, `SyntaxError` to INVALID_RESPONSE, `TypeError` to CONNECTION_ERROR (`dispatcher-mcp/src/backend.ts:51-82`).
- Availability tool: read job, require SCHEDULED (else `INVALID_JOB` 400), pick technicians (skill-matched list when no `technicianId` and the job has a skill; the one named technician otherwise), call the availability route per technician in parallel, require echoed ids (else `INVALID_RESPONSE`), `available = conflicts.length === 0`, `skillMatch` null when the job has no skill (`dispatcher-mcp/src/index.ts:44-69`).
- Brief: window 12:00 to 18:00 of the local date, SCHEDULED jobs overlapping, sort by start then id, include HELD or CONFIRMED holds, append entry by entry and test `Buffer.byteLength(JSON.stringify(brief),"utf8") < 2048` after each; on overflow remove the last item and set `truncated` (`dispatcher-mcp/src/index.ts:108-150`). Time-of-day comes from the system clock; tests inject a fixed date through a wrapper so no test depends on the day.
- Concurrency: stateless; `Promise.all` over independent GETs only.
- The human-approval rule is description text and is not enforced by the server; enforcement belongs to the MCP host (ADR-005).
- No log output on stdout other than protocol messages (AC-10.3).

## Integration

Inbound: MCP host over stdio (`dispatcher-mcp/src/index.ts:166`). Outbound: `Backend API` REST endpoints `/api/jobs`, `/api/jobs/{id}`, `/api/jobs/{id}/availability/{technicianId}`, `/api/jobs/{id}/reservations`, `/api/technicians`, `/api/technicians/{id}`, `/api/parts`, `/api/parts/{sku}`, `POST /api/reservations`. Tests: `behavioral-test-scenarios/dispatcher-*.md`, baseline #41 to #48 ported to `npm --prefix dispatcher-mcp test`; baseline #48 (README phrases) is ported against the new README.
