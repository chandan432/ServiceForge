# Capability: personal data handling (stories S-15, T-AC-2, T-AC-3)

One scenario per flow of `modernization/scan/compliance-map.md` (locked). These are target-only scenarios; the baseline has no log or PII test, so the parity anchor is the compliance map flow. Classification: [Target intention]; thresholds in `target-test-strategy.md`, "Compliance test plan".

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| PC-01 | Given log capture is on and a job is booked with customer name "Zed Quill", when the request completes, then no log line contains "Zed Quill", and the 201 body and `GET /api/jobs` return the field exactly as the legacy. | T-AC-2 | compliance-map PII-01; the contract half is baseline #27 (booking and read return the record) |
| PC-02 | Given a stub backend that returns `customerName` in jobs, when `get_technician_availability`, `dispatch-brief` and every other tool and resource run, then `customerName` appears in no output. | T-AC-3 | compliance-map PII-02 (legacy runtime behaviour is NEEDS-EVIDENCE; this test measures it on the legacy first, then the target); baseline #42, #46 for the outputs |
| PC-03 | Given the technician endpoints, when `POST`, `PUT` and `DELETE` are sent, then none creates or changes a technician (the endpoints are GET only), and the MCP outputs carry the technician `name`, `id`, `region` and nothing more of the technician than the legacy. | T-AC-2 | compliance-map PII-03; baseline #25, #42 |
| PC-04 | Given a hold owned by "alice", when a stranger releases it and then "alice", "dispatcher" and "admin" release it, then the stranger gets 403 and the others succeed, and no log line contains "alice". | T-AC-2 | compliance-map PII-04; baseline #14 `onlyOwnerOrMockDispatcherOrAdminMayRelease` |
