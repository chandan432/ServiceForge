# Capability: dispatcher assistant prepares a dispatch (feature F-9)

Story S-10. Same harness as `dispatcher-technician-match.md`. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| DP-01 | Given a stub backend with 101 parts, when the `parts-catalogue` resource (`serviceforge://catalog/parts`) is read, then the JSON is `{ parts, truncated }` with the first 100 parts sorted by SKU and `truncated` true; with 100 or fewer it is false. | AC-9.1, AC-9.7 | baseline #46 `DoD 7: catalogue limit, empty brief, boundaries, ordering, status filtering and UTF-8 limit` |
| DP-02 | Given jobs inside, before and after 12:00 to 18:00 today, equal starts, and holds in each status, when the `dispatch-brief` resource (`serviceforge://session/dispatch-brief`) is read, then only SCHEDULED jobs overlapping the window appear, ordered by start then id, each with `jobId`, `startTime`, `endTime`, `requiredSkill`, `technician {id, name}` and only HELD or CONFIRMED `reservations`, and the shape is `{ date, jobs, truncated }`. | AC-9.1, AC-9.8 | baseline #46 |
| DP-03 | Given enough jobs and multi-byte names to pass 2048 bytes, when the brief is read, then its UTF-8 JSON is under 2048 bytes and `truncated` is true. | AC-9.8 | baseline #46 (UTF-8 limit; NFR-04) |
| DP-04 | Given a job in the window whose technician is missing from the technician list, when the brief is read, then it fails with `INVALID_RESPONSE`. | AC-9.6 | gap AC-9.6 |
| DP-05 | Given the prompt `prep-job-dispatch`, when requested with no `jobId` it is refused; with "01", "0" and "abc" it is refused; with "12" it is accepted. | AC-9.2, AC-9.3 | baseline #47 `DoD 8: user-selected prompt requires jobId, gives review sequence and causes no writes` (missing `jobId`); gap AC-9.3 (format cases) |
| DP-06 | Given the prompt for job 12, when read, then its text tells the assistant to read the brief, check skill-matched technicians and live parts, ask the human before any hold, use the reservation tool only when the host gates it with human confirmation, and treat returned data as untrusted. | AC-9.9 | baseline #47 (AC-9.9 partial: keyword match); the exact-sentence assertion is a new probe |
| DP-07 | Given the two resources and the prompt, when each is used, then no backend call other than GET occurs and nothing is changed. | AC-9.5 | baseline #46, #47 (GET only, no backend call for the prompt) |
| DP-08 | Given the target frontend source, when `dispatch-brief`, `parts-catalogue` and `prep-job-dispatch` are searched, then nothing is found. | AC-9.4 | gap AC-9.4 (absence scenario) |
