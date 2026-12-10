// Step 0 of Phase 2: the code graph. Pure AST parsing with tree-sitter (WASM), no LLM and no API key.
// Nodes are types and methods; every edge carries kind, confidence and the file:line that proves it.
//   EXTRACTED = read straight from the syntax tree      INFERRED = resolved through DI, config, convention or a URL match
//   AMBIGUOUS = dynamic dispatch the parser could not resolve (listed, never guessed)
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Language, Parser } from "web-tree-sitter";
import { header, isTest, listSubject, readText, write } from "./lib/snapshot.mjs";

const require = createRequire(import.meta.url);
const wasm = name => join(dirname(require.resolve("tree-sitter-wasms/package.json")), "out", `tree-sitter-${name}.wasm`);
await Parser.init();
const parsers = {};
for (const name of ["java", "typescript"]) { const parser = new Parser(); parser.setLanguage(await Language.load(wasm(name))); parsers[name] = parser; }

const files = listSubject().filter(file => !isTest(file));
const javaFiles = files.filter(file => file.startsWith("backend/src/main/") && file.endsWith(".java"));
const tsFiles = files.filter(file => /^(frontend\/src|dispatcher-mcp\/src)\/.*\.ts$/.test(file));
const htmlFiles = files.filter(file => file.startsWith("frontend/src/") && file.endsWith(".html"));

const nodes = new Map();      // id -> { id, kind, file, start, end, ... }
const edges = [];             // { from, to, kind, confidence, at }
const entryPoints = [];
const unresolved = [];
const terminals = new Map();  // library or boundary -> Set of call sites
const edge = (from, to, kind, confidence, at) => { if (from && to && !edges.some(e => e.from === from && e.to === to && e.kind === kind && e.at === at)) edges.push({ from, to, kind, confidence, at }); };
const terminal = (name, at) => { const set = terminals.get(name) ?? new Set(); set.add(at); terminals.set(name, set); };
const text = (node) => node?.text ?? "";
const lineOf = node => node.startPosition.row + 1;
const walk = (node, visit) => { visit(node); for (const child of node.namedChildren) walk(child, visit); };
const baseName = typeNode => text(typeNode).replace(/<.*>$/s, "").replace(/\[\]$/, "").split(".").pop();

// ---------------------------------------------------------------- Java
const javaTypes = new Map();   // simple name -> type record
const javaMethods = new Map(); // `${typeId}#${name}` -> [method records]

function annotationsOf(modifiers) {
  const out = [];
  for (const child of modifiers?.namedChildren ?? []) {
    if (child.type !== "annotation" && child.type !== "marker_annotation") continue;
    const name = text(child.childForFieldName("name"));
    const arg = child.childForFieldName("arguments");
    const literal = arg ? (text(arg).match(/"([^"]*)"/) ?? [])[1] : undefined;
    out.push({ name, path: literal });
  }
  return out;
}

function collectJavaTypes(file, rootNode) {
  const pkg = text(rootNode.namedChildren.find(c => c.type === "package_declaration")?.namedChildren[0]);
  const visit = (node, outer) => {
    for (const child of node.namedChildren) {
      if (!["class_declaration", "interface_declaration", "record_declaration", "enum_declaration"].includes(child.type)) continue;
      const simple = text(child.childForFieldName("name"));
      const id = outer ? `${outer.id}.${simple}` : `${pkg}.${simple}`;
      const body = child.childForFieldName("body");
      const record = { id, simple, file, pkg, language: "java", kind: child.type.replace("_declaration", ""), start: lineOf(child), end: child.endPosition.row + 1,
        annotations: annotationsOf(child.namedChildren.find(c => c.type === "modifiers")), fields: new Map(), ctorParams: [], node: child, body, outer };
      if (child.type === "record_declaration") for (const p of child.childForFieldName("parameters")?.namedChildren ?? []) record.fields.set(text(p.childForFieldName("name")), baseName(p.childForFieldName("type")));
      javaTypes.set(simple, record); javaTypes.set(id, record);
      nodes.set(id, { id, kind: record.kind, file, start: record.start, end: record.end, package: pkg, annotations: record.annotations.map(a => a.name) });
      if (body) visit(body, record);
    }
  };
  visit(rootNode, null);
}

function collectJavaMembers() {
  for (const type of new Set(javaTypes.values())) {
    const body = type.body;
    for (const member of body?.namedChildren ?? []) {
      if (member.type === "field_declaration") {
        const fieldType = baseName(member.childForFieldName("type"));
        for (const d of member.namedChildren.filter(c => c.type === "variable_declarator")) type.fields.set(text(d.childForFieldName("name")), fieldType);
      }
      if (member.type === "method_declaration" || member.type === "constructor_declaration") {
        const name = member.type === "constructor_declaration" ? "<init>" : text(member.childForFieldName("name"));
        const params = member.childForFieldName("parameters")?.namedChildren.filter(c => c.type === "formal_parameter" || c.type === "spread_parameter") ?? [];
        const paramTypes = new Map(params.map(p => [text(p.childForFieldName("name")), baseName(p.childForFieldName("type"))]));
        const id = `${type.id}#${name}/${params.length}`;
        const annotations = annotationsOf(member.namedChildren.find(c => c.type === "modifiers"));
        const record = { id, name, type, params: paramTypes, returns: member.type === "method_declaration" ? baseName(member.childForFieldName("type")) : type.simple, node: member, annotations, arity: params.length };
        nodes.set(id, { id, kind: name === "<init>" ? "constructor" : "method", file: type.file, start: lineOf(member), end: member.endPosition.row + 1, annotations: annotations.map(a => a.name), returns: record.returns });
        const key = `${type.id}#${name}`;
        javaMethods.set(key, [...(javaMethods.get(key) ?? []), record]);
        if (name === "<init>") for (const [pn, pt] of paramTypes) type.ctorParams.push({ name: pn, type: pt, line: lineOf(member) });
      }
    }
    if (type.kind === "record") for (const [name, t] of type.fields) {
      const id = `${type.id}#${name}/0`;
      nodes.set(id, { id, kind: "accessor", file: type.file, start: type.start, end: type.start, annotations: [], returns: t });
      javaMethods.set(`${type.id}#${name}`, [{ id, name, type, params: new Map(), returns: t, arity: 0, node: type.node, annotations: [], accessor: true }]);
    }
  }
}

const STEREOTYPES = new Set(["Service", "Component", "RestController", "Controller", "Repository", "Configuration"]);
const MAPPINGS = { GetMapping: "GET", PostMapping: "POST", PutMapping: "PUT", DeleteMapping: "DELETE", PatchMapping: "PATCH", RequestMapping: "ANY" };
const httpEndpoints = [];

function findMethods(type, name, arity) {
  for (let t = type; t; t = t.outer) {
    const hits = javaMethods.get(`${t.id}#${name}`);
    if (hits) return arity === undefined ? hits : hits.filter(m => m.arity === arity);
  }
  return [];
}

function javaTypeOf(expr, scope) {
  if (!expr) return null;
  switch (expr.type) {
    case "this": return { type: scope.type, via: "this" };
    case "identifier": {
      const name = text(expr);
      if (scope.locals.has(name)) { const t = javaTypes.get(scope.locals.get(name)); return t ? { type: t, via: "local" } : { unknown: scope.locals.get(name) }; }
      if (scope.type.fields.has(name)) { const t = javaTypes.get(scope.type.fields.get(name)); return t ? { type: t, via: "field" } : { unknown: scope.type.fields.get(name) }; }
      if (javaTypes.has(name)) return { type: javaTypes.get(name), via: "static" };
      return null;
    }
    case "field_access": {
      const owner = javaTypeOf(expr.childForFieldName("object"), scope);
      const field = text(expr.childForFieldName("field"));
      if (owner?.type?.fields.has(field)) { const t = javaTypes.get(owner.type.fields.get(field)); return t ? { type: t, via: "field" } : { unknown: owner.type.fields.get(field) }; }
      return null;
    }
    case "method_invocation": {
      const object = expr.childForFieldName("object");
      const owner = object ? javaTypeOf(object, scope) : { type: scope.type, via: "this" };
      if (!owner?.type) return owner;
      const candidates = findMethods(owner.type, text(expr.childForFieldName("name")));
      const returns = candidates[0]?.returns;
      const t = returns && javaTypes.get(returns);
      return t ? { type: t, via: "return" } : returns ? { unknown: returns } : null;
    }
    case "parenthesized_expression": return javaTypeOf(expr.namedChildren[0], scope);
    case "object_creation_expression": { const t = javaTypes.get(baseName(expr.childForFieldName("type"))); return t ? { type: t, via: "new" } : { unknown: baseName(expr.childForFieldName("type")) }; }
    default: return null;
  }
}

function analyseJavaMethod(method) {
  const type = method.type;
  const body = method.node.childForFieldName("body");
  if (!body) return;
  const locals = new Map(method.params);
  walk(body, node => {
    if (node.type === "local_variable_declaration") {
      const t = baseName(node.childForFieldName("type"));
      for (const d of node.namedChildren.filter(c => c.type === "variable_declarator")) locals.set(text(d.childForFieldName("name")), t);
    }
    if (node.type === "enhanced_for_statement") locals.set(text(node.childForFieldName("name")), baseName(node.childForFieldName("type")));
    if (node.type === "catch_formal_parameter") locals.set(text(node.childForFieldName("name")), baseName(node.namedChildren.find(c => c.type === "catch_type")));
  });
  const scope = { type, locals };
  const lambdaParams = new Set();
  walk(body, node => {
    if (node.type === "lambda_expression") {
      const p = node.childForFieldName("parameters");
      if (p?.type === "identifier") lambdaParams.add(text(p));
      for (const c of p?.namedChildren ?? []) lambdaParams.add(text(c.type === "identifier" ? c : c.childForFieldName("name") ?? c));
    }
  });
  walk(body, node => {
    const at = `${type.file}:${lineOf(node)}`;
    if (node.type === "object_creation_expression") {
      const target = javaTypes.get(baseName(node.childForFieldName("type")));
      if (target) edge(method.id, target.id, "instantiates", "EXTRACTED", at); else terminal(`library:${baseName(node.childForFieldName("type"))}`, at);
    }
    if (node.type !== "method_invocation") return;
    const name = text(node.childForFieldName("name"));
    const arity = node.childForFieldName("arguments")?.namedChildren.length ?? 0;
    const objectNode = node.childForFieldName("object");
    const owner = objectNode ? javaTypeOf(objectNode, scope) : { type, via: "this" };
    if (owner?.type) {
      const targets = findMethods(owner.type, name, arity);
      if (targets.length === 1) {
        const di = owner.via === "field" && owner.type.annotations.some(a => STEREOTYPES.has(a.name));
        edge(method.id, targets[0].id, di ? "DI" : "direct", di ? "INFERRED" : "EXTRACTED", at);
      } else if (targets.length > 1) { for (const t of targets) edge(method.id, t.id, "direct", "AMBIGUOUS", at); unresolved.push({ at, call: `${owner.type.simple}.${name}/${arity}`, reason: `${targets.length} overloads match; argument types are not resolved` }); }
      else terminal(`library:${owner.type.simple}.${name} (inherited or generated)`, at);
    } else if (owner?.unknown) {
      terminal(`library:${owner.unknown}.${name}`, at);
    } else if (objectNode?.type === "identifier" && lambdaParams.has(text(objectNode))) {
      const candidates = [...javaMethods.values()].flat().filter(m => m.name === name && m.arity === arity);
      for (const c of candidates) edge(method.id, c.id, "direct", "AMBIGUOUS", at);
      unresolved.push({ at, call: `${text(objectNode)}.${name}/${arity}`, reason: `lambda parameter with no declared type; ${candidates.length} project method(s) share this name and arity` });
    } else if (objectNode) {
      terminal(`library:${text(objectNode).split(/[.(]/)[0]}.${name}`, at);
    } else {
      terminal(`library:${name} (unqualified or inherited)`, at);
    }
  });
}

for (const file of javaFiles) collectJavaTypes(file, parsers.java.parse(readText(file)).rootNode);
collectJavaMembers();
for (const methods of javaMethods.values()) for (const method of methods) if (!method.accessor) analyseJavaMethod(method);

for (const type of new Set(javaTypes.values())) {
  const classMapping = type.annotations.find(a => a.name === "RequestMapping")?.path ?? "";
  for (const param of type.ctorParams) {
    const target = javaTypes.get(param.type);
    if (target && type.annotations.some(a => STEREOTYPES.has(a.name))) edge(type.id, target.id, "DI", "EXTRACTED", `${type.file}:${param.line}`);
  }
  for (const method of [...javaMethods.entries()].filter(([key]) => key.startsWith(`${type.id}#`)).flatMap(([, v]) => v)) {
    for (const ann of method.annotations) {
      if (MAPPINGS[ann.name]) {
        const path = `${classMapping}${ann.path ?? ""}`;
        httpEndpoints.push({ method: MAPPINGS[ann.name], path, id: method.id });
        entryPoints.push({ id: method.id, kind: "HTTP", label: `${MAPPINGS[ann.name]} ${path}`, at: `${type.file}:${nodes.get(method.id).start}` });
      }
      if (ann.name === "ExceptionHandler") entryPoints.push({ id: method.id, kind: "exception-handler", label: "framework-invoked exception handler", at: `${type.file}:${nodes.get(method.id).start}` });
    }
    if (method.name === "main" && type.annotations.some(a => a.name === "SpringBootApplication")) entryPoints.push({ id: method.id, kind: "main", label: "Spring Boot main", at: `${type.file}:${nodes.get(method.id).start}` });
  }
}

// ---------------------------------------------------------------- TypeScript
const tsTypes = new Map();
const tsMethods = new Map();
const tsFileOf = file => file.replace(/^(frontend|dispatcher-mcp)\/src\//, "").replace(/\.ts$/, "");
const tsImports = new Map(); // file -> Map(localName -> resolved file)
const resolveImport = (file, spec) => {
  if (!spec.startsWith(".")) return null;
  const parts = join(dirname(file), spec).split("/");
  const candidate = `${parts.join("/")}.ts`;
  return tsFiles.includes(candidate) ? candidate : tsFiles.includes(`${parts.join("/")}.js`.replace(/\.js$/, ".ts")) ? `${parts.join("/")}`.replace(/\.js$/, "") + ".ts" : null;
};

for (const file of tsFiles) {
  const root = parsers.typescript.parse(readText(file)).rootNode;
  const imports = new Map();
  walk(root, node => {
    if (node.type !== "import_statement") return;
    const spec = text(node.childForFieldName("source")).replace(/['"]/g, "").replace(/\.js$/, "");
    const target = resolveImport(file, spec);
    walk(node, n => { if (n.type === "import_specifier") imports.set(text(n.childForFieldName("alias") ?? n.childForFieldName("name")), { spec, target }); });
    if (target) edge(`file:${file}`, `file:${target}`, "import", "EXTRACTED", `${file}:${lineOf(node)}`);
  });
  tsImports.set(file, imports);
  nodes.set(`file:${file}`, { id: `file:${file}`, kind: "module", file, start: 1, end: root.endPosition.row + 1, package: dirname(file) });
  walk(root, node => {
    if (node.type === "interface_declaration" || node.type === "type_alias_declaration") {
      const simple = text(node.childForFieldName("name"));
      const id = `${file}::${simple}`;
      const record = { id, simple, file, language: "ts", kind: "interface", start: lineOf(node), end: node.endPosition.row + 1, decorators: [], fields: new Map(), node };
      tsTypes.set(simple, record); tsTypes.set(id, record);
      nodes.set(id, { id, kind: "interface", file, start: record.start, end: record.end, package: dirname(file), annotations: [] });
      return;
    }
    if (node.type !== "class_declaration" && node.type !== "abstract_class_declaration") return;
    const simple = text(node.childForFieldName("name"));
    const id = `${file}::${simple}`;
    const decoratorNodes = [...(node.parent?.type === "export_statement" ? node.parent.namedChildren : []), ...node.namedChildren].filter(c => c.type === "decorator");
    const decorators = decoratorNodes.map(d => ({ name: text(d).replace(/^@/, "").split("(")[0], raw: text(d) }));
    const record = { id, simple, file, language: "ts", kind: "class", start: lineOf(node), end: node.endPosition.row + 1, decorators, fields: new Map(), node };
    tsTypes.set(simple, record); tsTypes.set(id, record);
    nodes.set(id, { id, kind: "class", file, start: record.start, end: record.end, package: dirname(file), annotations: decorators.map(d => d.name) });
    const body = node.childForFieldName("body");
    for (const member of body?.namedChildren ?? []) {
      if (member.type === "public_field_definition") record.fields.set(text(member.childForFieldName("name")), baseName(member.childForFieldName("type")?.namedChildren[0]));
      if (member.type === "method_definition") {
        const name = text(member.childForFieldName("name"));
        const params = member.childForFieldName("parameters")?.namedChildren ?? [];
        const mid = `${id}#${name}/${params.length}`;
        const returns = baseName(member.childForFieldName("return_type")?.namedChildren[0]);
        const method = { id: mid, name, type: record, node: member, arity: params.length, returns, params: new Map() };
        if (name === "constructor") for (const p of params) {
          const pname = text(p.childForFieldName("pattern") ?? p.namedChildren.find(c => c.type === "identifier"));
          const ptype = baseName(p.childForFieldName("type")?.namedChildren[0]);
          method.params.set(pname, ptype);
          if (p.namedChildren.some(c => c.type === "accessibility_modifier")) record.fields.set(pname, ptype);
        } else for (const p of params) method.params.set(text(p.childForFieldName("pattern") ?? p.namedChildren.find(c => c.type === "identifier")), baseName(p.childForFieldName("type")?.namedChildren[0]));
        nodes.set(mid, { id: mid, kind: name === "constructor" ? "constructor" : "method", file, start: lineOf(member), end: member.endPosition.row + 1, annotations: [], returns });
        tsMethods.set(`${id}#${name}`, [...(tsMethods.get(`${id}#${name}`) ?? []), method]);
      }
    }
  });
}

// Type references in member signatures: a class that mentions an interface in a field, parameter or return type depends on it.
for (const t of new Set(tsTypes.values())) {
  if (t.kind !== "class") continue;
  for (const member of t.node.childForFieldName("body")?.namedChildren ?? []) {
    const names = new Set();
    const collect = n => { if (n.type === "type_identifier") names.add(text(n)); for (const c of n.namedChildren) collect(c); };
    for (const field of ["type", "parameters", "return_type"]) { const part = member.childForFieldName(field); if (part) collect(part); }
    for (const name of names) {
      const imp = tsImports.get(t.file)?.get(name);
      const target = tsTypes.get(`${t.file}::${name}`) ?? (imp?.target ? tsTypes.get(`${imp.target}::${name}`) : null);
      if (target && target.kind === "interface") edge(t.id, target.id, "type-ref", "EXTRACTED", `${t.file}:${lineOf(member)}`);
    }
  }
}

const tsTypeByName = (file, name) => { const imp = tsImports.get(file)?.get(name); const local = tsTypes.get(`${file}::${name}`); if (local) return local; if (imp?.target) return tsTypes.get(`${imp.target}::${name}`) ?? null; return null; };
function tsTypeOf(expr, scope) {
  if (!expr) return null;
  if (expr.type === "this") return { type: scope.type };
  if (expr.type === "identifier") { const name = text(expr); const t = scope.locals.get(name); if (t) { const rt = tsTypeByName(scope.type.file, t); return rt ? { type: rt } : { unknown: t }; } const rt = tsTypeByName(scope.type.file, name); return rt ? { type: rt, static: true } : null; }
  if (expr.type === "member_expression") {
    const owner = tsTypeOf(expr.childForFieldName("object"), scope);
    const prop = text(expr.childForFieldName("property"));
    if (owner?.type?.fields.has(prop)) { const ft = owner.type.fields.get(prop); const rt = tsTypeByName(owner.type.file, ft); return rt ? { type: rt, viaField: true } : { unknown: ft }; }
    return null;
  }
  if (expr.type === "call_expression") { const fn = expr.childForFieldName("function"); if (fn?.type === "member_expression") { const o = tsTypeOf(fn.childForFieldName("object"), scope); const m = tsMethods.get(`${o?.type?.id}#${text(fn.childForFieldName("property"))}`)?.[0]; const rt = m && tsTypeByName(o.type.file, m.returns); return rt ? { type: rt } : m ? { unknown: m.returns } : null; } }
  return null;
}

function analyseTsMethod(method) {
  const body = method.node.childForFieldName("body");
  if (!body) return;
  const locals = new Map(method.params);
  walk(body, node => { if (node.type === "variable_declarator") { const n = text(node.childForFieldName("name")); const t = baseName(node.childForFieldName("type")?.namedChildren[0]); if (t) locals.set(n, t); } });
  const scope = { type: method.type, locals };
  walk(body, node => {
    const at = `${method.type.file}:${lineOf(node)}`;
    if (node.type === "new_expression") { const t = tsTypeByName(method.type.file, text(node.childForFieldName("constructor"))); if (t) edge(method.id, t.id, "instantiates", "EXTRACTED", at); return; }
    if (node.type !== "call_expression") return;
    const fn = node.childForFieldName("function");
    if (fn?.type === "member_expression") {
      const name = text(fn.childForFieldName("property"));
      const arity = node.childForFieldName("arguments")?.namedChildren.length ?? 0;
      const owner = tsTypeOf(fn.childForFieldName("object"), scope);
      if (owner?.type) {
        const hits = (tsMethods.get(`${owner.type.id}#${name}`) ?? []).filter(m => m.arity === arity);
        if (hits.length === 1) { const di = owner.viaField && owner.type.decorators.length === 0 && method.type.decorators.some(d => ["Component", "Injectable"].includes(d.name)); edge(method.id, hits[0].id, owner.viaField ? "DI" : "direct", owner.viaField ? "INFERRED" : "EXTRACTED", at); void di; }
        else terminal(`library:${owner.type.simple}.${name} (no matching member)`, at);
      } else if (owner?.unknown) terminal(`library:${owner.unknown}.${name}`, at);
      else terminal(`library:${text(fn.childForFieldName("object")).split(/[.(]/)[0]}.${name}`, at);
      const first = node.childForFieldName("arguments")?.namedChildren[0];
      if (first && /^(get|post|put|delete|patch|request)$/.test(name) && ["template_string", "string"].includes(first.type)) outboundUrl(method, first, name, at);
    } else if (fn?.type === "identifier") {
      const local = (tsMethods.get(`${method.type.id}#${text(fn)}`) ?? [])[0];
      if (local) edge(method.id, local.id, "direct", "EXTRACTED", at);
    }
  });
}

const outbound = [];
function outboundUrl(method, arg, verb, at) {
  const raw = text(arg).slice(1, -1);
  const path = raw.replace(/\$\{this\.baseUrl\}/, "").replace(/\$\{[^}]*\}/g, "{x}");
  if (/^\/(api\/)?\S*/.test(path)) outbound.push({ from: method.id, verb: verb.toUpperCase(), path, at, viaBase: raw.includes("baseUrl") });
}

for (const methods of tsMethods.values()) for (const method of methods) analyseTsMethod(method);

// Top-level (not in a class) code of the MCP server: tool registrations and backend.request URLs.
for (const file of tsFiles.filter(f => f.startsWith("dispatcher-mcp/src/"))) {
  const root = parsers.typescript.parse(readText(file)).rootNode;
  walk(root, node => {
    if (node.type !== "call_expression") return;
    const fn = node.childForFieldName("function");
    if (fn?.type !== "member_expression") return;
    const prop = text(fn.childForFieldName("property"));
    const args = node.childForFieldName("arguments")?.namedChildren ?? [];
    const at = `${file}:${lineOf(node)}`;
    if (/^register(Tool|Resource|Prompt)$/.test(prop) && args[0]) {
      const label = text(args[0]).replace(/['"`]/g, "");
      const id = `mcp:${prop.replace("register", "").toLowerCase()}:${label}`;
      nodes.set(id, { id, kind: `mcp-${prop.replace("register", "").toLowerCase()}`, file, start: lineOf(node), end: node.endPosition.row + 1, annotations: [] });
      entryPoints.push({ id, kind: `MCP ${prop.replace("register", "").toLowerCase()}`, label, at });
      const handler = args[args.length - 1];
      walk(handler, inner => {
        if (inner.type !== "call_expression") return;
        const f = inner.childForFieldName("function");
        if (f?.type === "member_expression" && text(f.childForFieldName("property")) === "request") {
          const url = inner.childForFieldName("arguments")?.namedChildren[0];
          if (url && ["template_string", "string"].includes(url.type)) outbound.push({ from: id, verb: "GET", path: text(url).slice(1, -1).replace(/\$\{[^}]*\}/g, "{x}"), at: `${file}:${lineOf(inner)}`, viaBase: false, mcp: true });
        }
      });
    }
  });
}

// MCP server: the file itself is the stdio entry point; top-level `const x = new T()` variables type the calls made from handlers.
{
  const entryFile = "dispatcher-mcp/src/index.ts";
  if (tsFiles.includes(entryFile)) {
    const root = parsers.typescript.parse(readText(entryFile)).rootNode;
    const fileId = `file:${entryFile}`;
    entryPoints.push({ id: fileId, kind: "main", label: "MCP server (stdio)", at: `${entryFile}:1` });
    const registrations = nodes.size ? [...nodes.values()].filter(n => n.kind.startsWith("mcp-") && n.file === entryFile) : [];
    const owner = line => (registrations.find(r => line >= r.start && line <= r.end) ?? { id: fileId }).id;
    const topVars = new Map();
    for (const child of root.namedChildren) walk(child, n => { if (n.type === "variable_declarator" && n.childForFieldName("value")?.type === "new_expression") topVars.set(text(n.childForFieldName("name")), text(n.childForFieldName("value").childForFieldName("constructor"))); });
    const seen = new Set();
    walk(root, n => {
      const at = `${entryFile}:${lineOf(n)}`;
      if ((n.type === "identifier" || n.type === "type_identifier") && !["import_specifier", "interface_declaration", "type_alias_declaration", "class_declaration"].includes(n.parent?.type)) {
        const t = tsTypeByName(entryFile, text(n));
        if (t && !seen.has(t.id)) { seen.add(t.id); edge(fileId, t.id, "uses", "EXTRACTED", at); }
      }
      if (n.type === "call_expression") {
        const fn = n.childForFieldName("function");
        if (fn?.type === "member_expression" && fn.childForFieldName("object")?.type === "identifier" && topVars.has(text(fn.childForFieldName("object")))) {
          const t = tsTypeByName(entryFile, topVars.get(text(fn.childForFieldName("object"))));
          const arity = n.childForFieldName("arguments")?.namedChildren.length ?? 0;
          const target = (tsMethods.get(`${t?.id}#${text(fn.childForFieldName("property"))}`) ?? []).find(m => m.arity === arity) ?? (tsMethods.get(`${t?.id}#${text(fn.childForFieldName("property"))}`) ?? [])[0];
          if (target) edge(owner(lineOf(n)), target.id, "direct", "EXTRACTED", at);
        }
      }
    });
  }
}
for (const t of new Set(tsTypes.values())) if (t.decorators.some(d => ["Component", "Directive"].includes(d.name)))
  for (const hook of ["ngOnInit", "ngOnChanges", "ngOnDestroy", "ngAfterViewInit"]) for (const m of tsMethods.get(`${t.id}#${hook}`) ?? []) entryPoints.push({ id: m.id, kind: "framework lifecycle", label: `${t.simple}.${hook}`, at: `${t.file}:${nodes.get(m.id).start}` });

// ---------------------------------------------------------------- Angular templates and bootstrap
for (const file of htmlFiles) {
  const component = [...new Set(tsTypes.values())].find(t => t.decorators?.some(d => d.raw.includes(`./${file.split("/").pop()}`)));
  if (!component) continue;
  readText(file).split("\n").forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    for (const m of line.matchAll(/\(\w+\)="(\w+)\(/g)) { const target = (tsMethods.get(`${component.id}#${m[1]}`) ?? [])[0]; if (target) edge(component.id, target.id, "template", "EXTRACTED", at); }
    for (const m of line.matchAll(/<(app-[\w-]+)/g)) { const child = [...new Set(tsTypes.values())].find(t => t.decorators?.some(d => d.raw.includes(`'${m[1]}'`))); if (child) edge(component.id, child.id, "template", "EXTRACTED", at); }
  });
}
for (const t of new Set(tsTypes.values())) {
  if (t.decorators.some(d => d.name === "Component")) entryPoints.push({ id: t.id, kind: "UI component", label: (t.decorators.find(d => d.name === "Component").raw.match(/selector:\s*'([^']+)'/) ?? [])[1] ?? t.simple, at: `${t.file}:${t.start}` });
  if (t.decorators.some(d => d.name === "NgModule")) entryPoints.push({ id: t.id, kind: "Angular module", label: t.simple, at: `${t.file}:${t.start}` });
}
if (tsFiles.includes("frontend/src/main.ts")) entryPoints.push({ id: "file:frontend/src/main.ts", kind: "main", label: "Angular bootstrap", at: "frontend/src/main.ts:1" });
for (const t of new Set(tsTypes.values())) if (t.decorators.some(d => d.name === "NgModule")) for (const m of t.decorators.find(d => d.name === "NgModule").raw.matchAll(/(?:declarations|bootstrap|providers):\s*\[([^\]]*)\]/g)) for (const name of m[1].split(",").map(s => s.trim()).filter(Boolean)) { const target = tsTypeByName(t.file, name); if (target) edge(t.id, target.id, "declares", "EXTRACTED", `${t.file}:${t.start}`); }

// ---------------------------------------------------------------- HTTP edges (frontend and MCP -> backend)
const apiBase = (readText("frontend/src/environments/environment.ts").match(/apiBaseUrl:\s*['"][^'"]*?(\/api)['"]/) ?? [])[1] ?? "";
const matchEndpoint = (verb, path) => {
  const norm = p => p.replace(/\{[^}]*\}/g, "{x}").replace(/\/$/, "");
  return httpEndpoints.find(e => (e.method === verb || e.method === "ANY") && norm(e.path) === norm(path));
};
for (const o of outbound) {
  const path = o.viaBase ? `${apiBase}${o.path}` : o.path;
  const hit = matchEndpoint(o.verb, path) ?? (o.mcp ? undefined : undefined);
  if (hit) edge(o.from, hit.id, "HTTP", "INFERRED", o.at);
  else { terminal(`http:${o.verb} ${path} (no matching backend endpoint)`, o.at); unresolved.push({ at: o.at, call: `${o.verb} ${path}`, reason: "URL did not match any mapped backend endpoint (verb is assumed GET for MCP requests)" }); }
}
// MCP requests use backend.request(...), whose verb is not visible at the call site: retry matching with any verb.
for (const o of outbound.filter(x => x.mcp)) {
  const i = unresolved.findIndex(u => u.at === o.at);
  if (i >= 0) { const hit = httpEndpoints.find(e => e.path.replace(/\{[^}]*\}/g, "{x}") === o.path.replace(/\/$/, "")); if (hit) { unresolved.splice(i, 1); edge(o.from, hit.id, "HTTP", "INFERRED", o.at); } }
}

// ---------------------------------------------------------------- outputs
const moduleOf = id => nodes.get(id)?.package ?? nodes.get(id.split("#")[0])?.package ?? nodes.get(id)?.file ?? id;
const moduleEdges = new Map();
for (const e of edges) { const a = moduleOf(e.from), b = moduleOf(e.to); if (a && b && a !== b) { const key = `${a} -> ${b}`; const v = moduleEdges.get(key) ?? { count: 0, kinds: new Set() }; v.count++; v.kinds.add(e.kind); moduleEdges.set(key, v); } }
const conf = c => edges.filter(e => e.confidence === c).length;
const inDeg = new Map(), outDeg = new Map();
for (const e of edges) { inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1); outDeg.set(e.from, (outDeg.get(e.from) ?? 0) + 1); }
const degree = id => (inDeg.get(id) ?? 0) + (outDeg.get(id) ?? 0);
const godNodes = [...nodes.keys()].filter(id => nodes.get(id).kind !== "method" && nodes.get(id).kind !== "accessor" && nodes.get(id).kind !== "constructor").sort((a, b) => degree(b) - degree(a)).slice(0, 5);

const graph = { ref: "legacy-frozen-v1", tier: "tier-1: tree-sitter AST (web-tree-sitter 0.25.10, tree-sitter-wasms 0.1.13)",
  nodes: [...nodes.values()], edges, entryPoints, unresolved, terminals: Object.fromEntries([...terminals].map(([k, v]) => [k, [...v]])),
  moduleEdges: Object.fromEntries([...moduleEdges].map(([k, v]) => [k, { count: v.count, kinds: [...v.kinds] }])), httpEndpoints };
write("analyse/code-graph-raw.json", JSON.stringify(graph, null, 1) + "\n");

let md = header("Code graph (raw)", "scripts/re/graph.mjs");
md += `**Evidence tier:** ${graph.tier}. Communities below are the declared packages and folders, not an algorithmic clustering.\n\n`;
md += `## Stats\n\n- Nodes: ${nodes.size} (${[...nodes.values()].filter(n => ["class", "interface", "record", "enum"].includes(n.kind)).length} types, ${[...nodes.values()].filter(n => n.kind === "method" || n.kind === "constructor" || n.kind === "accessor").length} methods and accessors, ${[...nodes.values()].filter(n => n.kind === "module").length} TypeScript modules, ${[...nodes.values()].filter(n => n.kind.startsWith("mcp-")).length} MCP registrations)\n`;
md += `- Edges: ${edges.length} (EXTRACTED ${conf("EXTRACTED")}, INFERRED ${conf("INFERRED")}, AMBIGUOUS ${conf("AMBIGUOUS")})\n- Entry points: ${entryPoints.length}\n- Unresolved dispatch points: ${unresolved.length}\n- Highest-degree types (god-node candidates): ${godNodes.map(id => `\`${id}\` (${degree(id)})`).join(", ")}\n\n`;
md += "## Entry points\n\n| Kind | Entry | Evidence |\n|---|---|---|\n";
for (const ep of entryPoints) md += `| ${ep.kind} | \`${ep.label}\` → \`${ep.id}\` | \`${ep.at}\` |\n`;
md += "\n## Call and dependency edges\n\n| From | To | Kind | Confidence | Evidence |\n|---|---|---|---|---|\n";
for (const e of edges.filter(x => x.kind !== "import")) md += `| \`${e.from}\` | \`${e.to}\` | ${e.kind} | ${e.confidence} | \`${e.at}\` |\n`;
md += "\n## Module dependency edges\n\n| From | To | Edges | Kinds |\n|---|---|---|---|\n";
for (const [k, v] of [...moduleEdges].sort()) { const [a, b] = k.split(" -> "); md += `| \`${a}\` | \`${b}\` | ${v.count} | ${[...v.kinds].join(", ")} |\n`; }
md += "\n## Terminal boundaries (control leaves the project)\n\n| Boundary | Call sites | Example |\n|---|---|---|\n";
for (const [k, v] of [...terminals].sort((a, b) => b[1].size - a[1].size)) md += `| \`${k}\` | ${v.size} | \`${[...v][0]}\` |\n`;
md += `\n## Unresolved dispatch points\n\n${unresolved.length ? "| Evidence | Call | Why it is unresolved |\n|---|---|---|\n" + unresolved.map(u => `| \`${u.at}\` | \`${u.call}\` | ${u.reason} |`).join("\n") : "None."}\n`;
write("analyse/code-graph-raw.md", md);
console.log(`graph: ${nodes.size} nodes, ${edges.length} edges (E ${conf("EXTRACTED")} / I ${conf("INFERRED")} / A ${conf("AMBIGUOUS")}), ${entryPoints.length} entry points, ${unresolved.length} unresolved, ${terminals.size} terminal boundaries`);
