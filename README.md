# ServiceForge

A Field Service Management platform boilerplate: work orders, technician scheduling, parts inventory, a customer portal, SLA tracking, and mobile dispatch — deliberately bigger and messier than a toy app, with features built one after another over time.

**This boilerplate ships with Feature 1 — Technician Availability Calendar — already built**, as the worked reference for the agentic-engineering program built on top of it. Everything else (the parts-reservation feature, memory, tools, guardrails, testing, review, packaging) is built by the program on top of this starting point.

## Quick start

### Backend (Java 17 + Spring Boot 3)
```bash
cd backend
mvn spring-boot:run
```
Runs on `http://localhost:8080`. Key endpoints:
- `GET /api/technicians` — list technicians
- `GET /api/technicians/{id}/jobs` — a technician's scheduled jobs
- `POST /api/jobs` — book a new job (`{ "technicianId": 1, "customerName": "...", "startTime": "2026-07-10T09:00:00", "endTime": "2026-07-10T11:00:00" }`)

### Frontend (Angular)
```bash
cd frontend
npm install
npm start
```
Runs on `http://localhost:4200` and calls the backend above.

## For anyone directing an AI coding agent in this repo

Start at **[`AGENTS.md`](AGENTS.md)**. It's the entry point for Claude Code, GitHub Copilot, Codex, or any equivalent tool, and it points to everything else: the orchestration pipeline, the agent role definitions, the skills, and the feature specs.

To explain or demonstrate the end-to-end pipeline (memory → BA → Developer → QA → review → memory write → PR), start at **[`docs/README.md`](docs/README.md)** and the live script in [`docs/demo-runbook.md`](docs/demo-runbook.md). Verify everything with `scripts/verify-pipeline.sh`.

## What's deliberately here

- A real, working technician-booking flow (list technicians → view their jobs → book a new one).
- The Session A2 overlap-booking fix and its 45-minute travel-buffer rule (see `pipeline/rules/no-overlap-booking.md`).
- Feature 2 parts-reservation requirements and implementation artifacts under `pipeline/features/feature-2-parts-reservation.md` and `pipeline/decisions/feature-2-decisions.md`. The learner authorized implementation; mentor review is separate.
- Pre-baked agent, skill, and pipeline artifacts that can be extended for subsequent features.
