# Capability: the dispatcher workspace page (feature F-12)

Story S-13. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| WP-01 | Given the React root, when it renders, then it shows the heading "ServiceForge", the line "Feature 1 — Technician Availability Calendar", then the technician calendar, then the parts reservation screen, in that order. | AC-12.3 | gap AC-12.3; no baseline test renders the page |
| WP-02 | Given the root component, when it is read, then it takes no inputs or outputs, holds no data of its own, has no branches, declares no field validation and has no error handling. | AC-12.1, AC-12.2, AC-12.4, AC-12.5, AC-12.6 | gap AC-12.1, AC-12.2, AC-12.4, AC-12.5, AC-12.6 (absence scenarios); ported as a component test that renders it with no props and a source check for validation and error branches |
