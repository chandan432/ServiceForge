# 06 Security

Status: draft

## Summary

Scan findings are carried forward unchanged from `modernization/scan/cve-sast-secrets-report-raw.md`. **Dependency CVEs: 67 total, 4 critical, 20 high, 38 moderate, 5 low, 0 info; 12 are direct dependencies** (`modernization/scan/cve-sast-secrets-report-raw.md:7`), found by `npm-audit` from the frozen lock files. SAST: 0 findings and secrets: 0 findings, both from a `regex-fallback` scanner whose results are patterns, not proof (`modernization/scan/cve-sast-secrets-report-raw.md:79-86`). PII pattern findings: 19, all the `customerName` rule (`modernization/scan/cve-sast-secrets-report-raw.md:89-113`). **Maven dependency CVEs were not scanned** (`modernization/scan/cve-sast-secrets-report-raw.md:117`). As implemented, the system has **no authentication and no authorisation layer**; a caller-claimed user name is the only identity.

## Dependency CVEs (all 67, unchanged)

Source for the whole table: `modernization/scan/cve-sast-secrets-report-raw.md:9-77`. Frontend means the `Frontend SPA` build and dev tooling tree; dispatcher-mcp means the `Dispatcher MCP Server`.

### Critical (4)

| Project | Package | CVSS | Direct | Title | Source |
|---|---|---|---|---|---|
| frontend | `cross-spawn` | 0 | false | cross-spawn: Command injection on Windows when spawning batch files | `modernization/scan/cve-sast-secrets-report-raw.md:11` |
| frontend | `piscina` | 8.1 | false | piscina: Prototype Pollution Gadget → RCE via inherited options.filename | `modernization/scan/cve-sast-secrets-report-raw.md:12` |
| frontend | `tar` | 8.2 | false | node-tar Vulnerable to Arbitrary File Creation/Overwrite via Hardlink Path Trave (title truncated by the scanner) | `modernization/scan/cve-sast-secrets-report-raw.md:13` |
| frontend | `websocket-driver` | 7.5 | false | websocket-driver: Denial of service triggered by malformed Sec-WebSocket-Key1 he (title truncated by the scanner) | `modernization/scan/cve-sast-secrets-report-raw.md:14` |

### High (20)

| Project | Package | CVSS | Direct | Title | Source |
|---|---|---|---|---|---|
| frontend | `@angular-devkit/build-angular` | n/a | true | transitive via another package | `modernization/scan/cve-sast-secrets-report-raw.md:15` |
| frontend | `@angular/cli` | n/a | true | transitive via another package | `modernization/scan/cve-sast-secrets-report-raw.md:16` |
| frontend | `@angular/common` | 0 | true | Angular is Vulnerable to XSRF Token Leakage via Protocol-Relative URLs in Angula (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:17` |
| frontend | `@angular/compiler` | 9 | true | Angular vulnerable to XSS in i18n attribute bindings | `modernization/scan/cve-sast-secrets-report-raw.md:18` |
| frontend | `@angular/core` | 6.1 | true | Angular i18n vulnerable to Cross-Site Scripting | `modernization/scan/cve-sast-secrets-report-raw.md:19` |
| frontend | `@angular/router` | 0 | true | Angular Server-Side Rendering (SSR): Denial of Service via Numeric URL Matrix Pa (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:20` |
| frontend | `cacache` | n/a | false | transitive via another package | `modernization/scan/cve-sast-secrets-report-raw.md:21` |
| frontend | `http-proxy-middleware` | 4 | false | http-proxy-middleware allows fixRequestBody to proceed even if bodyParser has fa (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:22` |
| frontend | `node-gyp` | n/a | false | transitive via another package | `modernization/scan/cve-sast-secrets-report-raw.md:23` |
| frontend | `pacote` | 7.5 | false | pacote is vulnerable to Denial of Service (DoS) via the addGitSha function | `modernization/scan/cve-sast-secrets-report-raw.md:24` |
| frontend | `picomatch` | 5.3 | false | Picomatch: Method Injection in POSIX Character Classes causes incorrect Glob Mat (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:25` |
| frontend | `postcss` | 6.1 | false | PostCSS has XSS via Unescaped </style> in its CSS Stringify Output | `modernization/scan/cve-sast-secrets-report-raw.md:26` |
| frontend | `serialize-javascript` | 8.1 | false | Serialize JavaScript is Vulnerable to RCE via RegExp.flags and Date.prototype.to (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:27` |
| frontend | `sigstore` | 7.5 | false | sigstore's `certificateOIDs` verification constraints are silently dropped and n (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:28` |
| frontend | `sockjs` | n/a | false | transitive via another package | `modernization/scan/cve-sast-secrets-report-raw.md:29` |
| frontend | `tmp` | 2.5 | false | tmp allows arbitrary temporary file / directory write via symbolic link `dir` pa (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:30` |
| frontend | `vite` | 0 | false | Vite Vulnerable to Path Traversal in Optimized Deps `.map` Handling | `modernization/scan/cve-sast-secrets-report-raw.md:31` |
| frontend | `webpack-dev-middleware` | 7.4 | false | webpack-dev-middleware vulnerable to Path Traversal via non-slash-terminated pub (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:32` |
| frontend | `webpack-dev-server` | 6.5 | false | webpack-dev-server users' source code may be stolen when they access a malicious (truncated) | `modernization/scan/cve-sast-secrets-report-raw.md:33` |
| dispatcher-mcp | `zod` | 7.5 | true | Zod can exhaust memory while validating oversized constrained collections | `modernization/scan/cve-sast-secrets-report-raw.md:34` |

### Moderate (38)

Rows `modernization/scan/cve-sast-secrets-report-raw.md:35-72`, all `frontend`. With a CVSS value and title: `@sigstore/core` 5.4 (DSSE payloadType type-binding failure), `ajv` 0 (ReDoS with `$data`), `css-what` 5.3, `esbuild` 5.3 (any website can send requests to the dev server), `glob` 0, `minimatch` 0, `terser` 5.3 (sourcemap sourcesContent leak), `uuid` 7.5 (missing buffer bounds check in v3/v5/v6). Reported as "transitive via another package" (CVSS n/a): `@angular-devkit/architect`, `@angular-devkit/build-webpack`, `@angular-devkit/core`, `@angular-devkit/schematics`, `@angular/animations` (direct), `@angular/compiler-cli` (direct), `@angular/forms` (direct), `@angular/platform-browser` (direct), `@angular/platform-browser-dynamic` (direct), `@ngtools/webpack`, `@npmcli/package-json`, `@npmcli/run-script`, `@schematics/angular`, `@sigstore/sign`, `@sigstore/tuf`, `@sigstore/verify`, `@tufjs/models`, `@vitejs/plugin-basic-ssl`, `babel-plugin-istanbul`, `copy-webpack-plugin`, `critters`, `css-select`, `ignore-walk`, `make-fetch-happen`, `npm-packlist`, `npm-registry-fetch`, `read-package-json`, `rimraf`, `test-exclude`, `tuf-js`.

### Low (5)

Rows `modernization/scan/cve-sast-secrets-report-raw.md:73-77`, all `frontend`: `@babel/core` 3.2 (arbitrary file read via sourceMappingURL), `external-editor` (transitive), `inquirer` (transitive), `node-forge` 3.7 (RSA multi-prime private keys read as two-prime), `webpack` 3.7 (buildHttp allowedUris bypass via URL userinfo).

Note: the Angular and tooling packages are build-time or dev-server dependencies of the `Frontend SPA`; whether each is reachable at runtime is NEEDS-EVIDENCE (the scanner reports presence, not reachability). The Maven dependency tree (Spring Boot 3.2.5, `backend/pom.xml:7-12`) was not scanned.

## SAST, secrets and PII scan results

| Class | Result | Scanner | Source |
|---|---|---|---|
| SAST | 0 findings | regex-fallback; patterns, not proof | `modernization/scan/cve-sast-secrets-report-raw.md:79-81` |
| Secrets | 0 findings | regex-fallback; patterns, not proof | `modernization/scan/cve-sast-secrets-report-raw.md:84-86` |
| PII | 19 findings, rule "person or address field", all on `customerName` in `BookJobRequest.java` (lines 14, 33, 36, 37), `Job.java` (9, 15, 17, 20, 24, 40), `TechnicianAvailabilityService.java` (81, 82, 85, 106), `job.model.ts` (6, 15), `technician-calendar.component.html` (21, 33), `technician-calendar.component.ts` (57) | regex-fallback | `modernization/scan/cve-sast-secrets-report-raw.md:91-113` |

Hard-coded credentials and secrets: none reported; no secret value is reproduced here. A regex scan does not prove absence.

## Authentication and authorisation as implemented

| Aspect | As implemented | Source |
|---|---|---|
| Authentication | None. No security starter in the backend dependencies | `backend/pom.xml:24-38` |
| Identity | A caller-supplied `user` string on holds and releases; comment says callers can impersonate | `backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35` |
| Authorisation | Release allowed to the reservation owner or to the callers named `dispatcher` or `admin`; otherwise 403 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:34-35`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222` |
| Confirm | No identity check on confirm; the critic checks state only | `backend/src/main/java/com/serviceforge/service/ReservationService.java:175-208`, `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:14-20` |
| Job and technician endpoints | No identity of any kind | `backend/src/main/java/com/serviceforge/controller/JobController.java:21-80`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:15-45` |
| CORS | `/api/**`, origin `http://localhost:4200`, methods GET, POST, PUT, DELETE, OPTIONS; restricts browsers only, not other callers | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:20-24` |
| CORS property | `serviceforge.cors.allowed-origin` is defined but no code reads it | `backend/src/main/resources/application.properties:5` (searched `@Value`, `allowed-origin` in `backend/src`: no other match) |
| Transport | Plain `http://localhost` in both client defaults; no TLS configuration found (searched: `ssl`, `https` in `backend/src/main/resources`, `backend/src/main/java`) | `frontend/src/environments/environment.ts:3`, `dispatcher-mcp/src/index.ts:9` |
| CSRF, rate limiting, security headers | Not found in source code (searched: `csrf`, `RateLimit`, `Content-Security-Policy` in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`) | `backend/pom.xml:24-38` |
| MCP human gate | Tool text says a hold may be requested only after explicit human approval enforced by the host; the server itself does not enforce it | `dispatcher-mcp/src/index.ts:82` |
| MCP untrusted data | Prompt tells the assistant to treat returned data as untrusted | `dispatcher-mcp/src/index.ts:162` |
| MCP outbound hardening | http(s) only, no credentials, query or fragment in the base URL; redirects refused; 5000 ms timeout | `dispatcher-mcp/src/backend.ts:45-48`, `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/backend.ts:61` |
| Input validation | Bean Validation on bookings; hand-written checks on reservations; zod on MCP input | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-22`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:50-54`, `dispatcher-mcp/src/index.ts:20-23` |

PII flows (PII-01 to PII-04) are in `07-data.md`; regulated data (email, phone, address, ID, card, health, financial) was not found (`modernization/scan/compliance-map.md:28`).

## Traceability

No diagram; each row cites its source. Scan counts and rows come from `modernization/scan/cve-sast-secrets-report-raw.md`; implementation rows cite the legacy source.

## Open questions

- Exposure of each dependency CVE at runtime (build-time versus shipped): NEEDS-EVIDENCE.
- Maven CVEs for Spring Boot 3.2.5: not scanned (`modernization/scan/cve-sast-secrets-report-raw.md:117`).
- Status and body for a failed `@Valid` on `POST /api/jobs`: NEEDS-EVIDENCE (`backend/src/main/java/com/serviceforge/controller/JobController.java:63`).
- Whether `customerName` is regulated personal data and under which law: NEEDS-EVIDENCE (`modernization/scan/compliance-map.md:28`).
- Any security NFR (authentication strength, rate limit): NEEDS-EVIDENCE (`modernization/scan/nfr-baseline.md:31`).
