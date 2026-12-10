# Capability: dispatcher assistant connects to the live system (feature F-10)

Story S-11. Same harness as `dispatcher-technician-match.md`. NFR-03 (5000 ms, redirects refused) is tested here. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| BC-01 | Given `SERVICEFORGE_BASE_URL` unset and then set, when the server starts and is introspected, then the address defaults to `http://localhost:8080`, and the server announces itself as `serviceforge-dispatcher` version `1.0.0`. | AC-10.1 | baseline #41 (base URL from `SERVICEFORGE_BASE_URL` only; the default and the announced name and version are new assertions) |
| BC-02 | Given `SERVICEFORGE_BASE_URL` set to a non-http value, to a URL with credentials, with a query, and with a fragment, when the server starts, then startup fails each time. | AC-10.2 | gap AC-10.2 |
| BC-03 | Given the server source and a run, when output is inspected, then it renders no screen and writes nothing to stdout except protocol messages. | AC-10.3 | gap AC-10.3 (absence scenario) |
| BC-04 | Given a write and a read, when requests are recorded, then writes are JSON `POST`, reads are `GET`, and nothing is persisted by the server. | AC-10.4 | baseline #43 (hold request body passed through; GET and POST only) |
| BC-05 | Given a slow backend, a non-JSON reply, a refused connection and a backend error body, when a read and a write are made, then the failures carry `TIMEOUT` (after 5 seconds; the write message says the outcome is unknown and a retry needs the same requestId and content), `INVALID_RESPONSE`, `CONNECTION_ERROR` and `BACKEND_ERROR`. | AC-10.5 | baseline #44 (TIMEOUT, INVALID_RESPONSE), #45 `DoD 6: refused loopback connection does not hang the session` (CONNECTION_ERROR) |
| BC-06 | Given a backend that redirects and one that never answers, when a call is made, then the redirect is refused and the call ends at 5000 ms, and the session stays usable. | AC-10.6 | baseline #45 (AC-10.6 partial: no hang); the redirect refusal and exact 5000 ms bound are new probes (NFR-03), the bound is read from the client constant, not measured |
