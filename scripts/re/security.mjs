// Step 0 of Phase 1: CVE, SAST, secrets and PII scans. Real scanners where available (npm audit), regex patterns otherwise.
// Every finding names the scanner that produced it, so a confirmed CVE is never mistaken for a pattern match.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { header, isTest, listSubject, readText, write } from "./lib/snapshot.mjs";

const source = listSubject().filter(file => !isTest(file) && /\.(java|ts|html|properties|json|xml)$/.test(file) && !/package-lock\.json$/.test(file));

const cve = [];
const notScanned = [];
for (const project of ["frontend", "dispatcher-mcp"]) {
  const dir = mkdtempSync(join(tmpdir(), `re-audit-${project}-`));
  writeFileSync(join(dir, "package.json"), readText(`${project}/package.json`));
  writeFileSync(join(dir, "package-lock.json"), readText(`${project}/package-lock.json`));
  let out = "";
  try { out = execFileSync("npm", ["audit", "--package-lock-only", "--json"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }); }
  catch (error) { out = error.stdout?.toString() ?? ""; }
  try {
    const audit = JSON.parse(out);
    for (const [name, v] of Object.entries(audit.vulnerabilities ?? {})) {
      const via = (v.via ?? []).filter(item => typeof item === "object");
      cve.push({ scanner: "npm-audit", project, package: name, severity: v.severity, direct: v.isDirect, title: via[0]?.title ?? "transitive via another package", range: v.range ?? "", cvss: via[0]?.cvss?.score ?? "n/a" });
    }
  } catch { notScanned.push(`npm audit for ${project} (registry unreachable or unparsable output)`); }
}
notScanned.push("Maven dependency CVEs (no offline scanner such as OWASP Dependency-Check is installed; the parent BOM versions are not resolved here)");
notScanned.push("Container images and infrastructure-as-code (none present at this checkpoint)");

const sastRules = [
  ["wildcard CORS", /@CrossOrigin|allowedOrigins\s*\(\s*"\*"|Access-Control-Allow-Origin/i],
  ["process execution", /Runtime\.getRuntime\(\)\.exec|new ProcessBuilder|child_process/],
  ["unsafe deserialisation", /ObjectInputStream|readObject\(/],
  ["SQL built by concatenation", /"\s*(SELECT|INSERT|UPDATE|DELETE)\b[^"]*"\s*\+/i],
  ["DOM injection", /innerHTML|bypassSecurityTrust|document\.write|\beval\s*\(/],
  ["non-TLS URL literal", /["'`]http:\/\/(?!localhost|127\.0\.0\.1)/],
  ["stack trace printed", /printStackTrace\s*\(/],
  ["broad catch", /catch\s*\(\s*(Exception|Throwable)\b/],
  ["weak randomness", /new Random\s*\(|Math\.random\s*\(/],
  ["client-supplied identity header trusted", /@RequestHeader[^)]*(X-[A-Za-z-]*(User|Owner|Identity)|owner)/i]
];
const secretRules = [
  ["AWS access key", /AKIA[0-9A-Z]{16}/], ["GitHub token", /gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}/],
  ["private key block", /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/], ["hard-coded credential", /(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["'][^"']{6,}["']/i]
];
const piiRules = [
  ["email address", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/], ["phone number", /\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b|\(\d{3}\)\s?\d{3}-\d{4}\b|\b\d{3}[-.]\d{3}[-.]\d{4}\b/], ["card number", /\b(?:\d[ -]?){13,16}\b/],
  ["national id (SSN-like)", /\b\d{3}-\d{2}-\d{4}\b/], ["IP address", /\b\d{1,3}(\.\d{1,3}){3}\b/],
  ["date of birth field", /\b(dob|dateOfBirth|birthDate|birthday)\b/i], ["person or address field", /\b(firstName|lastName|fullName|customerName|homeAddress|streetAddress|postcode|zipCode)\b/i]
];

const findings = [];
for (const file of source) {
  const lines = readText(file).split("\n");
  lines.forEach((text, index) => {
    const at = `${file}:${index + 1}`;
    for (const [id, re] of sastRules) if (!/xmlns|schemaLocation/.test(text) && re.test(text)) findings.push({ kind: "SAST", id, scanner: "regex-fallback", at, text: text.trim().slice(0, 110) });
    for (const [id, re] of secretRules) if (re.test(text)) findings.push({ kind: "SECRET", id, scanner: "regex-fallback", at, text: "[redacted]" });
    if (/\.(java|ts|html)$/.test(file)) for (const [id, re] of piiRules) if (re.test(text)) findings.push({ kind: "PII", id, scanner: "regex-fallback", at, text: text.trim().slice(0, 110) });
  });
}

const sev = ["critical", "high", "moderate", "low", "info"];
const count = s => cve.filter(c => c.severity === s).length;
let md = header("CVE, SAST, secrets and PII report (raw)", "scripts/re/security.mjs");
md += `## Dependency CVEs (scanner: npm-audit, from the frozen lock files)\n\nTotal ${cve.length}: ${sev.map(s => `${count(s)} ${s}`).join(", ")}. Direct dependencies: ${cve.filter(c => c.direct).length}.\n\n`;
md += "| Project | Package | Severity | CVSS | Direct | Title |\n|---|---|---|---|---|---|\n";
for (const c of cve.sort((a, b) => sev.indexOf(a.severity) - sev.indexOf(b.severity) || a.package.localeCompare(b.package))) md += `| ${c.project} | \`${c.package}\` | ${c.severity} | ${c.cvss} | ${c.direct} | ${String(c.title).replace(/\|/g, "/").slice(0, 80)} |\n`;
for (const kind of ["SAST", "SECRET", "PII"]) {
  const group = findings.filter(f => f.kind === kind);
  md += `\n## ${kind} findings (scanner: regex-fallback; patterns, not proof)\n\n${group.length} finding(s).\n\n`;
  if (group.length) { md += "| Rule | Evidence | Line |\n|---|---|---|\n"; for (const f of group) md += `| ${f.id} | \`${f.at}\` | \`${f.text.replace(/\|/g, "/").replace(/`/g, "'")}\` |\n`; }
}
md += `\n## Not scanned\n\n${notScanned.map(item => `- ${item}`).join("\n")}\n`;
write("scan/cve-sast-secrets-report-raw.md", md);
write("scan/cve-sast-secrets-report-raw.json", JSON.stringify({ cve, findings, notScanned }, null, 2) + "\n");
console.log(`security: ${cve.length} CVE (${sev.map(s => `${count(s)} ${s}`).join(", ")}), ${findings.filter(f => f.kind === "SAST").length} SAST, ${findings.filter(f => f.kind === "SECRET").length} secrets, ${findings.filter(f => f.kind === "PII").length} PII patterns`);
