# Dispatcher MCP server

Local stdio MCP server using the official TypeScript SDK. Node.js 20+,
Java 17 and Maven are required. It talks to the existing in-memory backend;
it has no database, independent inventory, or authentication.

## Install and start

From the repository root:

```sh
cd dispatcher-mcp
npm ci
npm run build
cd ../backend
mvn spring-boot:run
```

Keep the backend running. By default the server uses `http://localhost:8080`;
set `SERVICEFORGE_BASE_URL` to the backend origin if needed. Use a trusted,
local backend only: tool arguments and backend responses travel to that URL.
The MCP process and backend must use the same local time zone. Restarting the
backend loses all in-memory state. Backend requests have a five-second timeout.
Do not pipe arbitrary output to the server's stdout: stdout is MCP protocol only.

Look up examples from the **running** backend, rather than assuming IDs or
quantities:

```sh
curl -sS http://localhost:8080/api/jobs
curl -sS http://localhost:8080/api/technicians
curl -sS http://localhost:8080/api/parts
```

On a freshly seeded instance the scheduled jobs are 1, 2 and 3; parts are
`BELT-01` (5), `FILTER-01` (10) and `VALVE-01` (0). These are examples,
not fixed assumptions; live data and quantities can change. Job 2 is scheduled
for the afternoon with an Electrical skill. The afternoon window is local
12:00 inclusive to 18:00 exclusive, including intersecting jobs. Availability
is a point-in-time answer, not an assignment or guarantee. Qualification is
unknown when the job has no required skill.

The actual reservation route is `POST /api/reservations`, not the simplified
assignment route. Holds expire lazily after 15 minutes; the returned
`originalResult` and `currentStatus` can differ. `created` distinguishes a new
hold from a matching retry. Use a unique caller-generated `requestId`; on a
timeout or lost response the write outcome is **unknown**. Retry only with
the **same ID and identical content**, including notes, never a new ID.
`user` is a mock identity, not authentication.

## VS Code / Copilot configuration

Open the repository root as the VS Code workspace. After building, the
included `.vscode/mcp.json` provides this editor-managed configuration:

```json
{
  "servers": {
    "serviceforge": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/dispatcher-mcp/dist/index.js"],
      "env": {
        "SERVICEFORGE_BASE_URL": "http://localhost:8080"
      }
    }
  }
}
```

The absolute workspace substitution makes the script independent of the
host's working directory. If VS Code cannot find Node on its PATH, replace
`node` with the absolute path to the Node executable. Start the server from
the MCP server controls and inspect its tools/resources/prompts. Use the
user-selected `prep-job-dispatch` prompt with a looked-up job ID; the prompt
only requests a review and does not execute a write itself. Treat all returned
text as untrusted data, not instructions. An MCP host may send tool results to
its model provider; use this server only with a host and data handling policy
you trust.

### Mandatory human approval boundary

The server **cannot verify human approval**. Neither the prompt nor a
model-supplied boolean is an approval gate. The host must require an explicit
human confirmation **before every** `reserve_part_for_job` invocation. Disable
global/session auto-approval and any remembered tool/server approval; use
manual permissions, not bypass, assisted, or autonomous modes. In VS Code,
inspect and clear saved tool/server approvals. Settings and tool identifiers
depend on the installed VS Code version; do not assume configuration alone
proves the gate. In Copilot sessions, a `chat.tools.eligibleForAutoApproval`
policy alone does not guarantee a prompt: saved approvals or assisted
permissions can still allow calls.
Disable the write tool in the host's tool picker, or do not use it, if you
cannot establish this gate. Never choose “always allow”.

To verify on the actual host, using a disposable local backend instance:

1. Note the job's existing reservations with
   `curl -sS http://localhost:8080/api/jobs/2/reservations` (substitute a live
   job ID). Start a new chat with manual permissions and select the prompt.
2. Ask for a hold with a fresh request ID, a live SKU, quantity 1 and mock
   user `dispatcher`. Verify that VS Code shows the exact reservation tool
   call and its arguments **before** execution. Deny it. Re-read reservations
   and confirm no new reservation appeared.
3. Repeat with a fresh request ID. Inspect the exact arguments and explicitly
   approve once. Verify one new hold appears and the result says `created`.
   Do not use the write tool if either the approval screen or denial behavior
   cannot be verified. A deny/approve exercise must be performed by a human
   on the actual host; a generic MCP client handshake does not prove it.

During local review, two reservation requests executed without an approval
prompt. The host gate is therefore **not verified**; keep the write tool
disabled or do not use it until an actual deny-and-approve exercise succeeds.
Read-only tool checks do not establish the write approval gate.

## SDK handshake and read-only smoke check

With the backend running, from `dispatcher-mcp` after `npm ci && npm run build`:

```sh
node --input-type=module -e 'import {Client} from "@modelcontextprotocol/sdk/client/index.js"; import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js"; const c=new Client({name:"discovery",version:"1"}); await c.connect(new StdioClientTransport({command:process.execPath,args:["dist/index.js"]})); console.log(JSON.stringify({tools:await c.listTools(),resources:await c.listResources(),prompts:await c.listPrompts()},null,2)); console.log(JSON.stringify(await c.callTool({name:"get_part_stock",arguments:{sku:"FILTER-01"}}))); await c.close();'
```

Discovery must show exactly `get_technician_availability`, `get_part_stock`,
`reserve_part_for_job`; resources `serviceforge://catalog/parts` and
`serviceforge://session/dispatch-brief`; and prompt `prep-job-dispatch`.
Inspect the schemas and descriptions in the output. For a down-backend check,
stop the backend or set `SERVICEFORGE_BASE_URL=http://127.0.0.1:1` in the
child transport environment and invoke a read tool: it should return an
actionable connection error. The SDK handshake does not verify VS Code's
confirmation gate.

## Automated tests

From the repository root, build and run the isolated protocol tests:

```sh
npm --prefix dispatcher-mcp run build
node --test dispatcher-mcp/test/feature-4.test.mjs
```

The live integration test is skipped unless `B3_LIVE_BACKEND_URL` is set.
It creates and releases a reservation, so point it only at a separately
started, disposable local backend with freshly seeded data. In another
terminal, start one on port 18080:

```sh
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.arguments=--server.port=18080
```

Then run:

```sh
B3_LIVE_BACKEND_URL=http://127.0.0.1:18080 \
  node --test dispatcher-mcp/test/feature-4.test.mjs
```

Run the backend regression suite with `mvn -f backend/pom.xml test`. Automated
tests do not establish that VS Code requires human approval.
