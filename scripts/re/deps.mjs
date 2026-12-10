// Step 0 of Phase 1: parse the build manifests (Maven and npm here) and pin versions. A name alone is a lead, not evidence,
// so every row cites the manifest line it came from; npm rows also carry the version the lock file actually resolved.
import { header, readText, write } from "./lib/snapshot.mjs";

const lineOf = (text, needle) => { const i = text.split("\n").findIndex(line => line.includes(needle)); return i < 0 ? 0 : i + 1; };
const rows = [];

const pom = readText("backend/pom.xml");
const parent = pom.match(/<parent>[\s\S]*?<version>([^<]+)<\/version>/);
if (parent) rows.push({ ecosystem: "Maven", manifest: "backend/pom.xml", name: "org.springframework.boot:spring-boot-starter-parent", declared: parent[1], resolved: parent[1], scope: "parent", line: lineOf(pom, "spring-boot-starter-parent") });
for (const block of pom.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
  const get = tag => (block[1].match(new RegExp(`<${tag}>([^<]+)</${tag}>`)) ?? [])[1];
  rows.push({ ecosystem: "Maven", manifest: "backend/pom.xml", name: `${get("groupId")}:${get("artifactId")}`, declared: get("version") ?? "managed by parent BOM", resolved: "not resolved offline (managed by parent BOM)", scope: get("scope") ?? "compile", line: lineOf(pom, `<artifactId>${get("artifactId")}</artifactId>`) });
}
const javaVersion = (pom.match(/<java\.version>([^<]+)</) ?? [])[1];

for (const project of ["frontend", "dispatcher-mcp"]) {
  const manifestPath = `${project}/package.json`;
  const text = readText(manifestPath);
  const manifest = JSON.parse(text);
  const lock = JSON.parse(readText(`${project}/package-lock.json`));
  for (const [section, scope] of [["dependencies", "runtime"], ["devDependencies", "dev"]]) {
    for (const [name, declared] of Object.entries(manifest[section] ?? {})) {
      rows.push({ ecosystem: "npm", manifest: manifestPath, name, declared, resolved: lock.packages?.[`node_modules/${name}`]?.version ?? "not in lock file", scope, line: lineOf(text, `"${name}"`) });
    }
  }
}

let md = header("Dependency map (raw)", "scripts/re/deps.mjs");
md += `Ecosystems found: Maven (1 manifest), npm (2 manifests). Not present at this checkpoint: NuGet, pip, Go, Cargo, Gradle. Java language level declared: ${javaVersion} (\`backend/pom.xml:${lineOf(pom, "java.version")}\`).\n\n`;
md += "| Ecosystem | Dependency | Declared | Resolved | Scope | Evidence |\n|---|---|---|---|---|---|\n";
for (const r of rows) md += `| ${r.ecosystem} | \`${r.name}\` | ${r.declared} | ${r.resolved} | ${r.scope} | \`${r.manifest}:${r.line}\` |\n`;
md += `\nTotals: ${rows.length} declared (${rows.filter(r => r.ecosystem === "Maven").length} Maven, ${rows.filter(r => r.ecosystem === "npm").length} npm). Transitive dependencies are not listed here; the lock files carry them and the security scan covers them.\n`;
write("scan/dependency-map-raw.md", md);
write("scan/dependency-map-raw.json", JSON.stringify({ ref: "legacy-frozen-v1", rows }, null, 2) + "\n");
console.log(`deps: ${rows.length} declared dependencies`);
