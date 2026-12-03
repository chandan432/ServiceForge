// MCP stage: starts a disposable backend on a free loopback port, launches the
// dispatcher MCP server over stdio exactly as an agent host would, and checks
// the tool contract live. Deterministic, so it costs no model tokens.
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    }).on("error", reject);
  });
}

export async function startBackend({ jar, javaHome, logFile, readyTimeoutMs = 60000 }) {
  const port = await freePort();
  const java = javaHome ? join(javaHome, "bin", "java") : "java";
  const { openSync } = await import("node:fs");
  const out = openSync(logFile, "a");
  const child = spawn(java, ["-jar", jar, `--server.port=${port}`, "--server.address=127.0.0.1"], {
    detached: true, stdio: ["ignore", out, out]
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const stop = () => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* already stopped */ } };
  const deadline = Date.now() + readyTimeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`backend exited with code ${child.exitCode}; see ${logFile}`);
    try {
      const response = await fetch(`${baseUrl}/api/parts`);
      if (response.ok) return { baseUrl, stop };
    } catch { /* not listening yet */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  stop();
  throw new Error(`backend not ready within ${readyTimeoutMs / 1000}s; see ${logFile}`);
}

async function loadSdk(repoRoot) {
  const require = createRequire(join(repoRoot, "dispatcher-mcp", "package.json"));
  const load = path => import(pathToFileURL(require.resolve(path)).href);
  const [{ Client }, { StdioClientTransport }] = await Promise.all([
    load("@modelcontextprotocol/sdk/client/index.js"), load("@modelcontextprotocol/sdk/client/stdio.js")
  ]);
  return { Client, StdioClientTransport };
}

const parse = result => JSON.parse(result.content?.[0]?.text ?? "null");

export async function runMcpAcceptance({ repoRoot, baseUrl, runId }) {
  const server = join(repoRoot, "dispatcher-mcp", "dist", "index.js");
  if (!existsSync(server)) throw new Error("dispatcher-mcp/dist/index.js missing; build the MCP server first");
  const { Client, StdioClientTransport } = await loadSdk(repoRoot);
  const client = new Client({ name: "serviceforge-pipeline", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [server], env: { ...process.env, SERVICEFORGE_BASE_URL: baseUrl }
  }));
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const call = (name, args) => client.callTool({ name, arguments: args });
  try {
    const { tools } = await client.listTools();
    const names = tools.map(tool => tool.name).sort();
    check("discovers exactly the three dispatcher tools",
      names.join() === "get_part_stock,get_technician_availability,reserve_part_for_job", names.join(", "));
    const reserveTool = tools.find(tool => tool.name === "reserve_part_for_job");
    check("reserve tool is declared as a write (not read-only)", reserveTool?.annotations?.readOnlyHint === false,
      `readOnlyHint=${reserveTool?.annotations?.readOnlyHint}`);

    const availability = parse(await call("get_technician_availability", { jobId: 2, technicianId: 1 }));
    check("availability reads live schedule", availability?.technicians?.[0]?.available === true,
      `technician 1 available=${availability?.technicians?.[0]?.available}`);

    const before = parse(await call("get_part_stock", { sku: "BELT-01" }))?.availableQuantity;
    check("stock read returns a positive quantity", before >= 1, `BELT-01=${before}`);

    const input = { requestId: `pipeline-${runId}`, jobId: 2, sku: "BELT-01", quantity: 1, user: "pipeline-runner",
      notes: "automated pipeline acceptance check" };
    const first = parse(await call("reserve_part_for_job", input));
    check("reservation is created and HELD", first?.created === true && first?.currentStatus === "HELD",
      `created=${first?.created} status=${first?.currentStatus}`);
    const afterFirst = parse(await call("get_part_stock", { sku: "BELT-01" }))?.availableQuantity;
    check("stock decreases by the reserved quantity", afterFirst === before - 1, `${before} -> ${afterFirst}`);

    const retry = parse(await call("reserve_part_for_job", input));
    const afterRetry = parse(await call("get_part_stock", { sku: "BELT-01" }))?.availableQuantity;
    check("same requestId retry is idempotent", retry?.created === false
      && retry?.originalResult?.id === first?.originalResult?.id && afterRetry === afterFirst,
      `created=${retry?.created} stock=${afterRetry}`);

    const zero = await call("reserve_part_for_job", { ...input, requestId: `pipeline-${runId}-zero`, sku: "VALVE-01" });
    check("zero-stock part is refused with 409", zero.isError === true && parse(zero)?.status === 409,
      `isError=${zero.isError} status=${parse(zero)?.status}`);

    const invalid = await call("reserve_part_for_job", { ...input, requestId: `pipeline-${runId}-bad`, quantity: 0 });
    check("invalid quantity is rejected before the backend", invalid.isError === true, `isError=${invalid.isError}`);
  } finally {
    await client.close();
  }
  return { checks, ok: checks.every(item => item.pass) };
}
