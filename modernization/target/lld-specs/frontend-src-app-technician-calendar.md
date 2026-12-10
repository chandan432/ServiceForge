# LLD: `frontend/src/app/technician-calendar`

Mode: Rewrite with compliance review (routing table, total 22; wave 7; zero legacy test reference, so tests come first). Container: `Frontend SPA`. Task: T-21, T-13 review scope. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Technician list, selection and the selected technician's jobs (AC-1.4, AC-1.5, AC-1.6) and the booking form (AC-2.2, AC-2.5, AC-2.6, AC-2.10). [Confirmed fact] Legacy: `frontend/src/app/technician-calendar/technician-calendar.component.ts:24-72`, `frontend/src/app/technician-calendar/technician-calendar.component.html:1-43`.
- Handles `customerName` (PII-01): shows it only in the table, sends it only on booking.

## API surface

```tsx
export function TechnicianCalendar(): JSX.Element;   // no props
// state: technicians: Technician[]; selectedTechnicianId: number|null; jobs: Job[];
//        newCustomerName, newStartTime, newEndTime: string; errorMessage: string
```

Screen contract (all text verbatim from the legacy):
- Card "Technicians": one button per technician labelled `name (region)`, the selected one bold (AC-1.4).
- On mount: load technicians; if any, select the first (AC-1.5). Selecting sets the id, clears `errorMessage` and loads jobs.
- Jobs: table with columns Customer, Start, End, Status, sorted ascending by `startTime` with string comparison as the legacy does (`a.startTime.localeCompare(b.startTime)`); no jobs shows "No jobs scheduled yet." instead of the table (AC-1.6).
- Card "Book a new job" appears once a technician is selected, with three inputs (customer name, start time, end time as date-time pickers) and a "Book job" button; there is no skill input (AC-2.2, AC-2.6).
- Validation message: when no technician is selected or any of the three values is empty: "Fill in customer name, start time, and end time." and no request (AC-2.5).
- Success: clear the three inputs and reload jobs. Failure: show `error.message` when present, else "Could not book this job." (AC-2.10).

## Data ownership

Component state only (target-architecture §4); nothing is stored beyond the session of the page and nothing is logged.

## Internals

- Logic stays out of the component body: the sort, the validity check and the error-text choice are three pure functions in the same folder (`sortJobs`, `canBook`, `bookingErrorText`) so each is unit-testable; the component renders and delegates (`AGENTS.md`). [Target intention]
- The legacy loads jobs without handling a load error (no `error` callback at `frontend/src/app/technician-calendar/technician-calendar.component.ts:25`, `:43-46`); the target keeps that: no new error text is invented.
- Race: if a second technician is selected before the first load returns, the last response wins, as in the legacy; no cancellation is added. [Confirmed fact for the legacy behaviour (no unsubscribe), Target intention to keep it]
- Tests are written first (T-21): scenarios TA-05 to TA-07 and BJ-08 to BJ-11 with Testing Library and a stubbed `technicianApi`.

## Integration

Uses `technicianApi` (`frontend/src/app/services`) and the types in `frontend/src/app/models`; rendered by `AppShell`. Backend endpoints: `GET /api/technicians`, `GET /api/technicians/{id}/jobs`, `POST /api/jobs`.
