# LLD: `frontend/src/app/models`

Mode: Rewrite with compliance review (routing table, total 15; compliance 5 because `job.model.ts` carries `customerName`; wave 6). Container: `Frontend SPA` (React, TypeScript). Tasks: T-19, T-13 review scope. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Type mirrors of the backend JSON so that contract drift is a compile error (ADR-004): technician, job and booking request, part, reservation, reservation result, hold request. [Confirmed fact] Legacy: `frontend/src/app/models/job.model.ts:3-11`, `frontend/src/app/models/reservation.model.ts:3-20`.
- Statuses: job `SCHEDULED | COMPLETED | CANCELLED`; reservation `HELD | CONFIRMED | RELEASED | EXPIRED` (AC-5.3).
- Compliance review focus: `customerName` is rendered only in the jobs table (AC-1.6) and sent only by the booking form (AC-2.1, AC-2.2); no log and no other screen path shows it (PII-01).

## API surface

```ts
export interface Technician { id: number; name: string; region: string; skills: string[] }            // AC-1.1
export type JobStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED";
export interface Job { id: number; technicianId: number; customerName: string; startTime: string; endTime: string; status: JobStatus; requiredSkill: string | null }  // AC-1.2
export interface BookJobRequest { technicianId: number; customerName: string; startTime: string; endTime: string }  // no requiredSkill: the screen never sends one (AC-2.2)
export interface Part { sku: string; name: string; availableQuantity: number }                          // AC-4.1
export type ReservationStatus = "HELD" | "CONFIRMED" | "RELEASED" | "EXPIRED";
export interface Reservation { id: string; jobId: number; sku: string; quantity: number; owner: string; requestId: string; createdAt: string; expiresAt: string; notes: string | null; status: ReservationStatus }
export interface ReservationResult { originalResult: Reservation; currentStatus: ReservationStatus }
export interface ReservePartRequest { jobId: number; sku: string; quantity: number; user: string; requestId: string; notes: string | null }
```

The legacy field-by-field list is at the two cited files; where a legacy interface differs in an optional marker the contract replay decides (T-01). [ASSUMPTION: the exact optionality was not re-read file by file in this step; the catalogue ACs above fix every field that matters.]

## Data ownership

Types only, no runtime state or data. File names follow the legacy: `technician.model.ts`, `job.model.ts`, `part`/`reservation.model.ts` equivalents under `src/app/models`.

## Internals

No logic, no validation, no default values. A date-time stays a string (the backend sends local date-times without a zone, AC-2.1).

## Integration

Imported by `frontend/src/app/services`, `frontend/src/app/technician-calendar` and `frontend/src/app/parts-reservation`. Type check is part of `npm --prefix frontend run build`; the lint script covers the folder (T-24).
