import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Each test owns a loopback-only fake backend and a real MCP stdio child.
// The fake is not evidence that the Spring API implements these responses.
async function fixture(t, handler) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push({ method: req.method, path: req.url, body: body && JSON.parse(body) });
    const reply = await handler(req.method, req.url, body && JSON.parse(body), calls);
    if (!reply) return;
    if (reply.delay) await new Promise(resolve => setTimeout(resolve, reply.delay));
    res.writeHead(reply.status ?? 200, { "content-type": "application/json" });
    res.end(reply.raw ?? JSON.stringify(reply.data));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const client = new Client({ name: "feature-4-test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: { SERVICEFORGE_BASE_URL: `http://127.0.0.1:${server.address().port}`, TZ: "UTC" },
    stderr: "pipe"
  });
  let stderr = "";
  transport.stderr.on("data", chunk => { stderr += chunk; });
  await client.connect(transport);
  t.after(async () => { await client.close(); assert.equal(stderr, ""); });
  return { client, calls };
}
const call = (client, name, args) => client.callTool({ name, arguments: args });
const json = result => JSON.parse(result.content[0].text);
const resource = async (client, uri) => {
  const result = await client.readResource({ uri });
  return result.contents[0].text;
};
const today = () => new Date().toISOString().slice(0, 10);
const job = (id, start, end, skill = "HVAC", technicianId = 1, status = "SCHEDULED") =>
  ({ id, startTime: `${today()}T${start}`, endTime: `${today()}T${end}`, requiredSkill: skill, technicianId, status });
const techs = [
  { id: 1, name: "One", region: "N", skills: ["HVAC"] },
  { id: 2, name: "Two", region: "S", skills: ["hvac"] },
  { id: 3, name: "Three", region: "E", skills: ["HVAC"] }
];
const part = { sku: "P", name: "Part", availableQuantity: 4 };
const reservation = (id, status = "HELD") => ({
  id, jobId: 1, sku: "P", quantity: 1, owner: "u", requestId: id,
  createdAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-01T00:15:00Z", notes: null, status
});

test("DoD 1: actual stdio handshake, exact discovery, schemas and read-only annotations", async t => {
  const { client, calls } = await fixture(t, () => ({ data: [] }));
  const tools = (await client.listTools()).tools;
  assert.deepEqual(tools.map(x => x.name).sort(), ["get_part_stock", "get_technician_availability", "reserve_part_for_job"]);
  for (const tool of tools) {
    assert.ok(tool.description);
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.outputSchema.type, "object");
    assert.equal(tool.annotations.readOnlyHint, tool.name !== "reserve_part_for_job");
  }
  const byName = Object.fromEntries(tools.map(x => [x.name, x]));
  assert.deepEqual(byName.get_technician_availability.inputSchema.required, ["jobId"]);
  assert.deepEqual(byName.get_part_stock.inputSchema.required, ["sku"]);
  assert.deepEqual(new Set(byName.reserve_part_for_job.inputSchema.required), new Set(["requestId", "jobId", "sku", "quantity", "user"]));
  const resources = (await client.listResources()).resources;
  assert.ok(resources.every(x => x.description));
  assert.deepEqual(resources.map(x => x.uri).sort(),
    ["serviceforge://catalog/parts", "serviceforge://session/dispatch-brief"]);
  const prompts = (await client.listPrompts()).prompts;
  assert.deepEqual(prompts.map(x => x.name), ["prep-job-dispatch"]);
  assert.ok(prompts[0].description);
  assert.equal(prompts[0].arguments[0].required, true);
  assert.equal(calls.length, 0);
});

test("DoD 2: real job window, named skill mismatch, omitted matches, null and unknown IDs", async t => {
  const jobs = [job(1, "14:00", "15:30"), job(2, "14:00", "15:30", null), job(3, "14:00", "15:30", "HVAC", 1, "COMPLETED")];
  const { client, calls } = await fixture(t, (method, path) => {
    if (path === "/api/technicians") return { data: techs };
    const tm = path.match(/^\/api\/technicians\/(\d+)$/);
    if (tm) return techs.find(x => x.id === +tm[1]) ? { data: techs.find(x => x.id === +tm[1]) } : { status: 404, data: { message: "Technician not found" } };
    const am = path.match(/^\/api\/jobs\/(\d+)\/availability\/(\d+)$/);
    if (am) return { data: { jobId: +am[1], technicianId: +am[2], conflicts: +am[2] === 1 ? [{ jobId: 9, startTime: `${today()}T14:15`, endTime: `${today()}T15:00` }] : [] } };
    const jm = path.match(/^\/api\/jobs\/(\d+)$/);
    if (jm) return jobs.find(x => x.id === +jm[1]) ? { data: jobs.find(x => x.id === +jm[1]) } : { status: 404, data: { message: "Job not found" } };
    throw Error(path);
  });
  const all = json(await call(client, "get_technician_availability", { jobId: 1 }));
  assert.equal(all.job.startTime, jobs[0].startTime);
  assert.equal(all.job.endTime, jobs[0].endTime);
  assert.deepEqual(all.technicians.map(x => x.id), [1, 3]);
  assert.deepEqual(all.technicians[0].conflicts.map(x => x.jobId), [9]);
  assert.equal(all.technicians[0].available, false);
  const mismatch = json(await call(client, "get_technician_availability", { jobId: 1, technicianId: 2 }));
  assert.equal(mismatch.technicians[0].skillMatch, false);
  assert.equal(mismatch.technicians[0].available, true);
  const unknown = json(await call(client, "get_technician_availability", { jobId: 2 }));
  assert.equal(unknown.qualification, "unknown");
  assert.deepEqual(unknown.technicians, []);
  assert.equal(json(await call(client, "get_technician_availability", { jobId: 2, technicianId: 1 })).technicians[0].skillMatch, null);
  for (const args of [{ jobId: 999 }, { jobId: 1, technicianId: 999 }, { jobId: 3 }]) {
    assert.equal((await call(client, "get_technician_availability", args)).isError, true);
  }
  assert.ok(calls.every(x => x.method === "GET"));
});

test("DoD 4 and 5: stock and reservation requests preserve data and backend retry/status/errors", async t => {
  let quantity = 4;
  const records = new Map();
  const { client, calls } = await fixture(t, (method, path, body) => {
    if (method === "GET" && path === "/api/parts/P") return { data: { ...part, availableQuantity: quantity } };
    if (method === "GET") return { status: 404, data: { message: "Part not found" } };
    assert.equal(path, "/api/reservations");
    const previous = records.get(body.requestId);
    if (previous) {
      if (JSON.stringify(previous.body) !== JSON.stringify(body)) return { status: 409, data: { message: "Request ID already used" } };
      return { data: { originalResult: previous.original, currentStatus: previous.status } };
    }
    if (body.jobId === 777) return { status: 400, data: { message: "Invalid job" } };
    if (body.jobId === 999) return { status: 404, data: { message: "Job not found" } };
    if (body.sku !== "P") return { status: 404, data: { message: "Part not found" } };
    if (body.quantity > quantity) return { status: 409, data: { message: "Insufficient stock" } };
    quantity -= body.quantity;
    const original = { ...reservation(body.requestId), jobId: body.jobId, quantity: body.quantity, owner: body.user, notes: body.notes ?? null };
    records.set(body.requestId, { body, original, status: "HELD" });
    return { status: 201, data: { originalResult: original, currentStatus: "HELD" } };
  });
  assert.equal(json(await call(client, "get_part_stock", { sku: "P" })).availableQuantity, 4);
  const input = { requestId: " request ", jobId: 1, sku: "P", quantity: 4, user: " user ", notes: " notes " };
  const first = json(await call(client, "reserve_part_for_job", input));
  assert.equal(first.created, true);
  assert.deepEqual(calls.at(-1).body, input);
  assert.equal(json(await call(client, "get_part_stock", { sku: "P" })).availableQuantity, 0);
  const retry = json(await call(client, "reserve_part_for_job", input));
  assert.equal(retry.created, false);
  assert.deepEqual(retry.originalResult, first.originalResult);
  records.get(input.requestId).status = "RELEASED";
  assert.equal(json(await call(client, "reserve_part_for_job", input)).currentStatus, "RELEASED");
  records.get(input.requestId).status = "EXPIRED";
  quantity = 4; // Simulates the backend's lazy expiry; it does not test Spring expiry.
  assert.equal(json(await call(client, "reserve_part_for_job", input)).currentStatus, "EXPIRED");
  assert.equal(json(await call(client, "get_part_stock", { sku: "P" })).availableQuantity, 4);
  for (const [args, status] of [
    [{ ...input, quantity: 3 }, 409], [{ ...input, requestId: "short", quantity: 5 }, 409],
    [{ ...input, requestId: "bad-request", jobId: 777 }, 400],
    [{ ...input, requestId: "bad-job", jobId: 999 }, 404], [{ ...input, requestId: "bad-sku", sku: "NO" }, 404]
  ]) {
    const result = await call(client, "reserve_part_for_job", args);
    assert.equal(result.isError, true);
    assert.equal(json(result).status, status);
    assert.doesNotMatch(result.content[0].text, /stack|Exception/);
  }
  assert.equal((await call(client, "get_part_stock", { sku: "NO" })).isError, true);
  assert.equal(json(await call(client, "reserve_part_for_job", { ...input, requestId: "new" })).created, true);
  assert.equal(records.size, 2);
});

test("DoD 6: invalid inputs contact no backend; errors and unknown write timeout are actionable", async t => {
  const { client, calls } = await fixture(t, (method, path) => {
    if (path === "/api/parts/BAD") return { raw: "not json" };
    if (path === "/api/parts/FAIL") return { status: 500, data: { message: "secret stack" } };
    if (method === "POST") return { delay: 5300, data: {} };
    return { data: {} };
  });
  for (const [name, args] of [
    ["get_part_stock", { sku: " " }], ["get_technician_availability", { jobId: 0 }],
    ["reserve_part_for_job", { requestId: "x", jobId: 1, sku: "P", quantity: 0, user: "u" }]
  ]) assert.equal((await call(client, name, args)).isError, true);
  assert.equal(calls.length, 0);
  assert.equal(json(await call(client, "get_part_stock", { sku: "BAD" })).code, "INVALID_RESPONSE");
  const error = await call(client, "get_part_stock", { sku: "FAIL" });
  assert.equal(json(error).status, 500);
  assert.doesNotMatch(error.content[0].text, /secret stack/);
  const before = Date.now();
  const timed = await call(client, "reserve_part_for_job", { requestId: "same", jobId: 1, sku: "P", quantity: 1, user: "u" });
  assert.ok(Date.now() - before < 7000);
  assert.equal(json(timed).code, "TIMEOUT");
  assert.match(json(timed).message, /outcome unknown/i);
  assert.match(json(timed).message, /same requestId and identical content/i);
  assert.equal(calls.filter(x => x.method === "POST").length, 1);
});

test("DoD 6: refused loopback connection does not hang the session", async t => {
  const { client } = await fixture(t, () => ({ data: {} }));
  // Shut down a separately allocated temporary listener, then connect to its now-unused port.
  const probe = http.createServer();
  await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const down = new Client({ name: "down", version: "1" });
  await down.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: { SERVICEFORGE_BASE_URL: `http://127.0.0.1:${port}` }
  }));
  t.after(() => down.close());
  const result = await call(down, "get_part_stock", { sku: "P" });
  assert.equal(json(result).code, "CONNECTION_ERROR");
  assert.match(json(result).message, /start|backend/i);
  assert.ok((await client.listTools()).tools.length);
});

test("DoD 7: catalogue limit, empty brief, boundaries, ordering, status filtering and UTF-8 limit", async t => {
  let jobs = [];
  let parts = [];
  let reservations = [];
  const { client, calls } = await fixture(t, (method, path) => {
    if (path === "/api/jobs") return { data: jobs };
    if (path === "/api/technicians") return { data: techs };
    if (path === "/api/parts") return { data: parts };
    if (/^\/api\/jobs\/\d+\/reservations$/.test(path)) return { data: reservations };
    throw Error(path);
  });
  const briefUri = "serviceforge://session/dispatch-brief";
  const catalogUri = "serviceforge://catalog/parts";
  assert.deepEqual(JSON.parse(await resource(client, catalogUri)), { parts: [], truncated: false });
  assert.deepEqual(JSON.parse(await resource(client, briefUri)).jobs, []);
  parts = Array.from({ length: 101 }, (_, i) => ({ sku: `S${String(100 - i).padStart(3, "0")}`, name: "é", availableQuantity: i }));
  const catalog = JSON.parse(await resource(client, catalogUri));
  assert.equal(catalog.truncated, true);
  assert.equal(catalog.parts.length, 100);
  assert.deepEqual(catalog.parts.map(x => x.sku), catalog.parts.map(x => x.sku).toSorted());
  jobs = [job(4, "18:00", "19:00"), job(2, "12:00", "13:00"), job(1, "11:00", "12:00"),
    job(3, "11:59", "12:01"), job(5, "12:00", "12:30"), job(6, "17:59", "18:30"),
    job(7, "13:00", "14:00", "HVAC", 1, "CANCELLED")];
  reservations = [reservation("held"), reservation("confirmed", "CONFIRMED"), reservation("released", "RELEASED"), reservation("expired", "EXPIRED")];
  let text = await resource(client, briefUri);
  let brief = JSON.parse(text);
  assert.deepEqual(brief.jobs.map(x => x.jobId), [3, 2, 5, 6]);
  assert.equal(brief.truncated, false);
  assert.deepEqual(brief.jobs[0].technician, { id: 1, name: "One" });
  assert.deepEqual(brief.jobs[0].reservations.map(x => x.status), ["HELD", "CONFIRMED"]);
  assert.ok(Buffer.byteLength(text, "utf8") < 2048);
  reservations = Array.from({ length: 80 }, (_, i) => ({ ...reservation(`é${i}`), sku: "零".repeat(12) }));
  jobs = Array.from({ length: 30 }, (_, i) => job(i + 1, "13:00", "14:00"));
  text = await resource(client, briefUri);
  brief = JSON.parse(text);
  assert.ok(Buffer.byteLength(text, "utf8") < 2048);
  assert.equal(brief.truncated, true);
  assert.ok(brief.jobs.length < jobs.length || brief.jobs[0].reservations.length < reservations.length);
  assert.doesNotMatch(text, /customerName|quantityOnHand/);
  assert.ok(calls.every(x => x.method === "GET"));
});

test("DoD 8: user-selected prompt requires jobId, gives review sequence and causes no writes", async t => {
  const { client, calls } = await fixture(t, () => ({ data: [] }));
  await assert.rejects(client.getPrompt({ name: "prep-job-dispatch", arguments: {} }));
  const prompt = await client.getPrompt({ name: "prep-job-dispatch", arguments: { jobId: "1" } });
  const text = prompt.messages[0].content.text;
  assert.match(text, /brief/i);
  assert.match(text, /availability/i);
  assert.match(text, /catalogue/i);
  assert.match(text, /heuristic/i);
  assert.match(text, /stock/i);
  assert.match(text, /ask the human/i);
  assert.equal(calls.length, 0);
  const docs = await readFile(new URL("../README.md", import.meta.url), "utf8");
  assert.match(docs, /cannot verify human approval/i);
  assert.match(docs, /disable the write tool/i);
  assert.match(docs, /deny/i);
  assert.match(docs, /approve/i);
});

test("DoD 9: documented clean build, stdio configuration, examples, errors and limitations", async () => {
  const docs = await readFile(new URL("../README.md", import.meta.url), "utf8");
  for (const pattern of [/npm ci/, /npm run build/, /mvn spring-boot:run/, /\$\{workspaceFolder\}/,
    /stdio/i, /listTools/, /listResources/, /listPrompts/, /FILTER-01/, /\/api\/jobs/,
    /\/api\/reservations/, /15 minutes/, /mock identity/, /restart/i, /down-backend/i, /stdout/i]) {
    assert.match(docs, pattern);
  }
});

test("live Spring backend: availability, stock, idempotency and actionable errors", {
  skip: !process.env.B3_LIVE_BACKEND_URL && "Set B3_LIVE_BACKEND_URL to a disposable local backend"
}, async t => {
  const base = new URL(process.env.B3_LIVE_BACKEND_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname),
    "Live tests require a disposable loopback backend");
  const client = new Client({ name: "live-feature-4-test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: { SERVICEFORGE_BASE_URL: base.origin }
  }));
  t.after(() => client.close());

  const availability = await call(client, "get_technician_availability", { jobId: 2, technicianId: 1 });
  assert.equal(availability.isError, undefined);
  assert.equal(json(availability).technicians[0].available, true);
  const before = json(await call(client, "get_part_stock", { sku: "BELT-01" })).availableQuantity;
  assert.ok(before >= 1);
  const input = {
    requestId: `live-test-${randomUUID()}`, jobId: 2, sku: "BELT-01",
    quantity: 1, user: "live-test", notes: "isolated integration test"
  };
  const first = json(await call(client, "reserve_part_for_job", input));
  assert.equal(first.created, true);
  assert.equal(first.currentStatus, "HELD");
  assert.equal(json(await call(client, "get_part_stock", { sku: input.sku })).availableQuantity, before - 1);
  const retry = json(await call(client, "reserve_part_for_job", input));
  assert.equal(retry.created, false);
  assert.equal(retry.originalResult.id, first.originalResult.id);
  assert.equal(json(await call(client, "get_part_stock", { sku: input.sku })).availableQuantity, before - 1);
  const conflict = await call(client, "reserve_part_for_job", { ...input, quantity: 2 });
  assert.equal(conflict.isError, true);
  assert.equal(json(conflict).status, 409);

  const release = await fetch(new URL(`/api/reservations/${first.originalResult.id}/release`, base), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ user: input.user })
  });
  assert.equal(release.status, 200);
  assert.equal(json(await call(client, "reserve_part_for_job", input)).currentStatus, "RELEASED");
  assert.equal(json(await call(client, "get_part_stock", { sku: input.sku })).availableQuantity, before);
  const insufficient = await call(client, "reserve_part_for_job", {
    ...input, requestId: randomUUID(), quantity: before + 1
  });
  assert.equal(insufficient.isError, true);
  assert.equal(json(insufficient).status, 409);
  const missing = await call(client, "get_part_stock", { sku: "UNKNOWN-B3-TEST" });
  assert.equal(missing.isError, true);
  assert.equal(json(missing).status, 404);
  const invalid = await call(client, "reserve_part_for_job", { ...input, quantity: 0 });
  assert.equal(invalid.isError, true);
});
