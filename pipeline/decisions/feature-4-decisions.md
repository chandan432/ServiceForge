# Feature 4 — Implementation Record

The learner-approved [Feature 4 spec](../features/feature-4-dispatcher-mcp-server.md)
governs this work; no additional mentor approval is claimed.

- Use the official TypeScript MCP SDK over local stdio, with Zod validation;
  the process calls the existing Spring backend. There is no independent store.
- `GET /api/jobs/{id}/availability/{technicianId}` is a read-only adapter.
  It delegates to the same scheduling predicate and buffer as booking,
  excluding only the requested job ID; booking and model shapes are unchanged.
- Afternoon is the local date's [12:00, 18:00) intersection. The backend and
  MCP process must share a time zone. The catalogue returns at most 100 sorted
  entries. The brief includes only HELD and CONFIRMED reservations and is
  strictly below 2,048 UTF-8 bytes, with explicit truncation.
- The caller supplies the Feature 2 request ID and mock user unchanged. A
  five-second write timeout has an unknown outcome; only retry the same ID
  and identical content. Existing lazy expiry and restart loss still apply.
- Human approval is a host trust boundary, not server-enforced authentication.
  VS Code/Copilot must be configured and manually verified to gate every write;
  otherwise disable or avoid the write tool. No host approval exercise is
  claimed here.
