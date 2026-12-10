# Capability: dispatcher assistant matches technicians (feature F-7)

Story S-08. The tests drive `Dispatcher MCP Server` over stdio against a stub backend and, in the equivalence run, against the legacy and target backends. Anchors cite the baseline's MCP suite `dispatcher-mcp/test/feature-4.test.mjs`, ported to the new `npm --prefix dispatcher-mcp test` script (T-24). Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| MM-01 | Given a SCHEDULED job needing "HVAC", when `get_technician_availability` is called with `jobId` only, then the result has `job` (`id`, `startTime`, `endTime`, `requiredSkill`), `qualification` "known", only technicians whose skills include HVAC with `skillMatch` true, `available`, `conflicts`, and `pointInTime` true; no other input keys are accepted. | AC-7.1, AC-7.7 | baseline #42 `DoD 2: real job window, named skill mismatch, omitted matches, null and unknown IDs` |
| MM-02 | Given a job with no required skill, when the tool is called without and with a `technicianId`, then the first gives an empty list and `qualification` "unknown", the second checks that technician with `skillMatch` null. | AC-7.7 | baseline #42 |
| MM-03 | Given a technician with a clashing job, when the tool runs, then `available` is false and `conflicts` lists it; with none, `available` is true. | AC-7.8 | baseline #42 |
| MM-04 | Given a job whose status is not SCHEDULED, when the tool is called, then a tool error comes back with code `INVALID_JOB` and status 400. | AC-7.2, AC-7.6 | baseline #42 (unknown or non-SCHEDULED job is a tool error; the code and status are asserted here beyond the baseline's error flag) |
| MM-05 | Given a stub backend that answers the availability request with another `jobId` or `technicianId`, when the tool runs, then it returns a tool error `INVALID_RESPONSE`. | AC-7.3, AC-7.6 | gap AC-7.3 |
| MM-06 | Given discovery and a call, when the server's calls are recorded, then only GET requests are made and the tool is annotated read-only. | AC-7.5 | baseline #41 `DoD 1: actual stdio handshake, exact discovery, schemas and read-only annotations`, #42 (GET only) |
| MM-07 | Given the target frontend source, when `get_technician_availability` is searched, then nothing is found. | AC-7.4 | gap AC-7.4 (absence scenario) |
