# 08 CI/CD

Status: draft

## Summary

**Not found in source code**: no build or test pipeline, container image, deployment descriptor or infrastructure-as-code exists in the subject (`backend/`, `frontend/`, `dispatcher-mcp/`). Searches attempted: glob `{backend,frontend,dispatcher-mcp}/**/{Dockerfile*,*.yml,*.yaml,Jenkinsfile,*.tf}` returned no file; glob `{backend,frontend,dispatcher-mcp}/{.nvmrc,.tool-versions,.node-version,Dockerfile,.github/**}` returned no file; the file census lists no such file in the three projects (`modernization/scan/source-inventory-raw.md:29-98`); the security scan records "Container images and infrastructure-as-code (none present at this checkpoint)" (`modernization/scan/cve-sast-secrets-report-raw.md:118`). Folders such as `.github/` at the repository root belong to the forward-engineering factory and are not evidence about the application (`modernization/README.md:6-7`), so they are not described here.

What does exist is local build tooling and un-wired tests, listed below.

## Build tooling that exists

| Container | Item | Source |
|---|---|---|
| `Backend API` | Maven project with `spring-boot-maven-plugin`; Maven wrapper scripts and properties | `backend/pom.xml:40-47`, `backend/.mvn/wrapper/maven-wrapper.properties:1-19`, `backend/mvnw:1-259`, `backend/mvnw.cmd:1-149` |
| `Frontend SPA` | npm scripts `start` (`ng serve`) and `build` (`ng build`) | `frontend/package.json:4-7` |
| `Dispatcher MCP Server` | npm scripts `build` (`tsc -p tsconfig.json`) and `start` (`node dist/index.js`); `dist` is ignored by a `.gitignore` of 2 lines (content not read; NEEDS-EVIDENCE) | `dispatcher-mcp/package.json:6-9`, `dispatcher-mcp/.gitignore:1-2` |

## Tests that exist (not wired to any pipeline)

| Container | Test files | Runner declared in manifest | Source |
|---|---|---|---|
| `Backend API` | six Java test classes: `Feature2RestDefinitionOfDoneTest`, `Feature3DispatchDefinitionOfDoneTest`, `JobControllerTest`, `Feature2DefinitionOfDoneTest`, `Feature4AvailabilityRegressionTest`, `TechnicianAvailabilityServiceTest` | `spring-boot-starter-test` in test scope | `backend/pom.xml:33-37`, `backend/src/test/java/com/serviceforge/controller/Feature2RestDefinitionOfDoneTest.java:1-117`, `backend/src/test/java/com/serviceforge/controller/Feature3DispatchDefinitionOfDoneTest.java:1-223`, `backend/src/test/java/com/serviceforge/controller/JobControllerTest.java:1-32`, `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java:1-431`, `backend/src/test/java/com/serviceforge/service/Feature4AvailabilityRegressionTest.java:1-38`, `backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java:1-148` |
| `Frontend SPA` | one script `feature-2-screen.test.cjs`; no `test` script | none | `frontend/test/feature-2-screen.test.cjs:1-90`, `frontend/package.json:4-7` |
| `Dispatcher MCP Server` | one script `feature-4.test.mjs`; no `test` script | none | `dispatcher-mcp/test/feature-4.test.mjs:1-330`, `dispatcher-mcp/package.json:6-9` |

Test counts: 8 test files, 1409 lines (989 Java, 420 JavaScript; `modernization/scan/source-inventory-raw.md:15-16`). Coverage tooling: Not found in source code (no coverage plugin in `backend/pom.xml:40-47`; `modernization/scan/nfr-baseline.md:33`). Measured coverage is in `modernization/analyse/coverage-map-raw.md`, which is produced by a separate tool and not restated here.

## Traceability

No diagram; every row carries its source. Absence is backed by the searches listed in the Summary.

## Open questions

- How and where the three containers are built, tested and released: NEEDS-EVIDENCE (no pipeline, image or descriptor in the subject).
- How the frontend and MCP test files are run (no `test` script): NEEDS-EVIDENCE.
- Content of `dispatcher-mcp/.gitignore`: not read in this section; NEEDS-EVIDENCE.
