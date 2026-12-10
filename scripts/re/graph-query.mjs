// Query the code graph: node scripts/re/graph-query.mjs stats | node <substr> | neighbours <substr> | callers <substr> | path <from> <to> | god-nodes | coupling
import { readFileSync } from "node:fs";
import { OUT } from "./lib/snapshot.mjs";
import { join } from "node:path";

const graph = JSON.parse(readFileSync(join(OUT, "analyse/code-graph-raw.json"), "utf8"));
const [cmd, a, b] = process.argv.slice(2);
const find = needle => graph.nodes.filter(n => n.id.includes(needle));
const one = needle => { const hits = find(needle); if (hits.length !== 1) { console.error(hits.length ? `ambiguous: ${hits.slice(0, 8).map(h => h.id).join(", ")}` : `no node matches '${needle}'`); process.exit(2); } return hits[0].id; };
const show = e => `${e.from} -[${e.kind}/${e.confidence}]-> ${e.to}  (${e.at})`;

if (cmd === "stats") {
  const by = key => graph.edges.reduce((m, e) => (m[e[key]] = (m[e[key]] ?? 0) + 1, m), {});
  console.log(JSON.stringify({ tier: graph.tier, nodes: graph.nodes.length, edges: graph.edges.length, byConfidence: by("confidence"), byKind: by("kind"), entryPoints: graph.entryPoints.length, unresolved: graph.unresolved.length }, null, 2));
} else if (cmd === "node") find(a).forEach(n => console.log(JSON.stringify(n)));
else if (cmd === "neighbours") { const id = one(a); graph.edges.filter(e => e.from === id || e.to === id).forEach(e => console.log(show(e))); }
else if (cmd === "callers") { const id = one(a); graph.edges.filter(e => e.to === id).forEach(e => console.log(show(e))); }
else if (cmd === "path") {
  const from = one(a), to = one(b);
  const prev = new Map([[from, null]]); const queue = [from];
  while (queue.length) { const cur = queue.shift(); if (cur === to) break; for (const e of graph.edges.filter(x => x.from === cur)) if (!prev.has(e.to)) { prev.set(e.to, e); queue.push(e.to); } }
  if (!prev.has(to)) { console.log("no path"); process.exit(1); }
  const path = []; for (let cur = to; prev.get(cur); cur = prev.get(cur).from) path.unshift(prev.get(cur));
  path.forEach(e => console.log(show(e)));
} else if (cmd === "god-nodes") {
  const deg = new Map(); for (const e of graph.edges) { deg.set(e.from, (deg.get(e.from) ?? 0) + 1); deg.set(e.to, (deg.get(e.to) ?? 0) + 1); }
  [...deg].filter(([id]) => /^[^#]*$/.test(id.replace(/^file:/, "x"))).sort((x, y) => y[1] - x[1]).slice(0, 8).forEach(([id, d]) => console.log(`${d}\t${id}`));
} else if (cmd === "coupling") Object.entries(graph.moduleEdges).sort((x, y) => y[1].count - x[1].count).forEach(([k, v]) => console.log(`${v.count}\t${k}\t${v.kinds.join(",")}`));
else { console.error("usage: graph-query.mjs stats|node|neighbours|callers|path|god-nodes|coupling"); process.exit(2); }
