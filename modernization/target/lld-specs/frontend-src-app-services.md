# LLD: `frontend/src/app/services`

Mode: Automated transform (routing table, total 14; wave 6). Container: `Frontend SPA`. Task: T-20. "Automated" is a scripted port plus human review (routing-table ASSUMPTION). Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- All HTTP from the page, isolated from components (`AGENTS.md` frontend convention): `TechnicianApiClient` and `ReservationApiClient` (target-architecture §4).
- Keep the legacy paths, methods and bodies (AC-6.1): `frontend/src/app/services/technician.service.ts:15-25`, `frontend/src/app/services/reservation.service.ts:13-31`.

## API surface

```ts
const baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api";   // legacy: environment.apiBaseUrl (frontend/src/environments/environment.ts:3)
export const technicianApi = {
  getTechnicians(): Promise<Technician[]>,                              // GET  {base}/technicians
  getJobsForTechnician(id: number): Promise<Job[]>,                     // GET  {base}/technicians/{id}/jobs
  bookJob(req: BookJobRequest): Promise<Job>,                           // POST {base}/jobs
};
export const reservationApi = {
  catalogue(): Promise<Part[]>,                                         // GET  {base}/parts
  forJob(jobId: number): Promise<Reservation[]>,                        // GET  {base}/jobs/{jobId}/reservations
  reserve(req: ReservePartRequest): Promise<ReservationResult>,         // POST {base}/reservations
  confirm(id: string): Promise<Reservation>,                            // POST {base}/reservations/{encodeURIComponent(id)}/confirm, body {}
  release(id: string, user: string): Promise<Reservation>,              // POST {base}/reservations/{encodeURIComponent(id)}/release, body {user}
};
export class ApiRequestError extends Error { status: number; body: { message?: string } | null }
```

Error contract: a non-2xx response rejects with `ApiRequestError` carrying the parsed `{message}` when the body is JSON, so components can reproduce `err?.error?.message || fallback` (`frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92`). Post bodies are JSON with `content-type: application/json`.

## Data ownership

None; no caching, no retry, no state. The three Angular modules `HttpClientModule` and observables have no counterpart: `fetch` returns promises, so components `await` them. [Target intention]

## Internals

- One shared `request<T>(method, path, body?)` that builds `${baseUrl}${path}`, calls `fetch`, and throws `ApiRequestError`. No timeout is added because the legacy client has none (Not found in source code; searched `timeout` in `frontend/src/app/services`).
- Request ids and users are passed through unmodified.
- Concurrency: none; calls are independent.

## Integration

Called by `frontend/src/app/technician-calendar` and `frontend/src/app/parts-reservation`; calls `Backend API` directly with CORS allowed from the origin serving the bundle (ADR-011). Tests: path and body assertions per method (contract replay T-01 covers the live check), baseline #49 ported.
