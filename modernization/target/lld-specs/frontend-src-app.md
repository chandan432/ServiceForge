# LLD: `frontend/src/app`

Mode: Automated transform (routing table, total 9; wave 6). Container: `Frontend SPA`; React with TypeScript, Vite, Vitest, ESLint (ADR-004). Task: T-18. The module id is `frontend/src/app`; the catalogue also lists the `frontend/src` bootstrap `main.ts` for F-12, which is not a module of the denominator and is routed here (`modernization/target/complexity-routing-table.md`, "Feature to module map"). Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- The page shell: heading, the Feature 1 line, then the two screens (AC-12.3). [Confirmed fact] `frontend/src/app/app.component.html:1-6`, `frontend/src/app/app.component.ts:8-10`, `frontend/src/app/app.module.ts:24`.
- Bootstrap the application (legacy `frontend/src/main.ts:1`, with a `console.error` on a bootstrap failure at `frontend/src/main.ts:5`).
- "Automated" means a scripted port plus human review, because no codemod tool is named in any input (routing-table ASSUMPTION).

## API surface

```tsx
// src/main.tsx
createRoot(document.getElementById("root")!).render(<AppShell />);   // on failure: console.error(err), as the legacy
// src/app/AppShell.tsx
export function AppShell(): JSX.Element;   // no props, no state, no branches (AC-12.1, AC-12.4, AC-12.6)
```

Render order: heading `ServiceForge`, then the line `Feature 1 — Technician Availability Calendar` (with the em dash), then `<TechnicianCalendar/>`, then `<PartsReservation/>` (AC-12.3). No route, no input, no validation, no error handling (AC-12.2, AC-12.5).

## Data ownership

None. The page holds no data (AC-12.4). Configuration: the API base is the build-time variable `VITE_API_BASE_URL`, default `http://localhost:8080/api` (owned by `frontend/src/app/services`). Vite dev server pinned to port 4200 so the CORS default holds (C-3, ADR-011).

## Internals

- A pure presentational component; no hooks beyond none. The Angular `AppModule` imports (HttpClient, FormsModule) have no counterpart because React needs no module registry (`frontend/src/app/app.module.ts:24`).
- Styling: the legacy component stylesheets are copied as plain CSS next to each component; no visual redesign (UP-05 spirit; no screen is invented).
- Tests: `behavioral-test-scenarios/workspace-page.md` WP-01, WP-02.

## Integration

Imports `TechnicianCalendar` and `PartsReservation`. Served by the static image of ADR-012 (no `/api` proxy). Calls nothing itself.
