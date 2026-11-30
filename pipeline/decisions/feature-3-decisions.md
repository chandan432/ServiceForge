# Feature 3 — Implementation Record

The learner-approved [Feature 3 spec](../features/feature-3-dispatch-data-prerequisites.md)
defines the seed skills and permits omitted booking skills to remain unknown (`null`).

- Skills and required skills are strings; supplied booking skills are stored as given,
  without qualification checks or inference. The existing booking API and scheduling
  lock and buffer are unchanged.
- Job reads use the existing `id`, `technicianId`, `startTime` and `endTime` fields
  directly, without duplicate dispatch aliases. The collection filters for
  `SCHEDULED`; a detail read returns any existing status.
- Both reads use the existing in-memory store, shared with technician job reads and
  reservations. State remains local to the application instance and resets on restart.
