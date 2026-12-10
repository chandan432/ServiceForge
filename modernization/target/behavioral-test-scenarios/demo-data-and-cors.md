# Capability: demo data at startup and browser access (feature F-11)

Story S-12 (and S-20 for the configurable origin). Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| DD-01 | Given a fresh start, when the technician list is read, then it is 1 "Jordan Reyes" North [HVAC, Electrical], 2 "Priya Nair" South [Plumbing, HVAC], 3 "Sam Okafor" East [Electrical, Appliance]. | AC-11.1 | baseline #25 `technicianSeedMappingsAndUnknownId` |
| DD-02 | Given a fresh start, when jobs are read, then ids 1 to 3 are all SCHEDULED and dated today: technician 1 "Acme Corp" 09:00 to 11:00 HVAC, technician 1 "Northwind Traders" 14:00 to 15:30 Electrical, technician 2 "Globex" 10:00 to 12:00 Plumbing; the next booked job gets id 4; seeding runs once. | AC-11.2, AC-11.5 | baseline #26 `jobSeedMappingsScheduledListAndDetail` |
| DD-03 | Given a fresh start, when parts are read, then FILTER-01 10, BELT-01 5, VALVE-01 0. | AC-11.5 | baseline #2 `catalogueAndJobReservationsUseSameStore` |
| DD-04 | Given a request under `/api` from origin `http://localhost:4200`, including a preflight `OPTIONS` for each of GET, POST, PUT, DELETE, when sent, then it is allowed; from another origin it is not; and with `serviceforge.cors.allowed-origin` set to another URL the allowed origin follows the property. | AC-11.7 | gap AC-11.7 (the exact response headers are NEEDS-EVIDENCE in E1; the harness records the legacy headers and the target copies them; the configurable origin is new scope, ADR-011) |
| DD-05 | Given the application root, when it is started, then it renders no page, performs no field validation of its own and declares no exception handler. | AC-11.3, AC-11.4, AC-11.6 | gap AC-11.3, gap AC-11.4, gap AC-11.6 (absence scenarios; the central `ApiErrorAdvice` belongs to the controller module, not to the application root) |
