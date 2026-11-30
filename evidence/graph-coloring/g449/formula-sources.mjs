import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parseDimacs, rupModelSource, sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "./geometry.mjs";

const list = values => `[${values.join(", ")}]`;
const edgeList = edges => list(edges.map(([u, v]) => `(${u}, ${v})`));
const clauses = rows => list(rows.map(row => list(row.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`))));
const modelFile = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const open = `
open TruthHarness.Rup TruthHarness.Coloring
set_option Elab.async false
set_option maxRecDepth 32768

`;
const model = [rupModelSource().replaceAll("\r\n", "\n"),
  modelFile("../../../docs/examples/lean-sorting-network/TraceVar.lean"),
  modelFile("../../../docs/examples/lean-graph-coloring/ColoringCNF.lean")].join("\n\n");
const blocks = () => modelFile("../../../docs/examples/lean-graph-coloring/ColoringBlocks.lean");
const claim = `${open}theorem exact_graph_cnf : originalClauses = encoding claimedEdges 4 := by\n`;

function ranges(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, i) =>
    values.slice(i * size, (i + 1) * size));
}

function emitDense(raw, graph, output) {
  const common = `${model}${open}def claimedEdges : List (Edge ${graph.vertices}) := ${edgeList(graph.edges)}
def originalClauses : Formula := ${clauses(raw)}
`;
  writeFileSync(join(output, "solution.lean"), common + claim + "  decide +kernel\n", { flag: "wx" });
  writeFileSync(join(output, "challenge.lean"), common + claim + "  sorry\n", { flag: "wx" });
}

function emitPartitions(raw, graph, output) {
  const models = [];
  const components = [];
  function save(name, imports, body) {
    const source = imports.map(dep => `import ${dep}\n`).join("") + body;
    writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
    models.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
  }
  function check(name, imports, statement, proof) {
    const reference = `Reference${name}`;
    const before = `${open}namespace ${name}\n\ntheorem checked : ${statement} := by\n`;
    const after = `\nend ${name}\n`;
    save(name, imports, before + proof + after);
    save(reference, imports, before + "  sorry\n" + after);
    components.push({ module: name, reference, theorem: `${name}.checked` });
  }
  const vertices = Array.from({ length: graph.vertices }, (_, i) => i);
  const parts = [
    ...ranges(vertices, 128).map(values => ({ type: `Fin ${graph.vertices}`, values: list(values),
      rows: "vertexRows", size: values.length })),
    ...ranges(graph.edges, 96).map(edges => ({ type: `Edge ${graph.vertices}`, values: edgeList(edges),
      rows: "edgeRows", size: edges.length * 4 }))
  ];
  save("Model", [], model + "\n" + blocks());
  let offset = 0;
  const data = [];
  for (const [i, part] of parts.entries()) {
    const module = `Group${i}`;
    const entries = `entries${i}`;
    const imported = `raw${i}`;
    const rows = raw.slice(offset, offset + part.size);
    data.push({ module, entries, imported, kind: part.rows });
    offset += part.size;
    save(module, ["Model"], `${open}def ${entries} : List (${part.type}) := ${part.values}
def ${imported} : Formula := ${clauses(rows)}
`);
    check(`Bind${i}`, [module], `${imported} = ${part.rows} 4 ${entries}`, "  decide +kernel\n");
  }
  assert.equal(offset, raw.length);
  const groupNames = data.map(part => part.module);
  const groupEntries = kind => list(data.filter(part => part.kind === kind).map(part => part.entries));
  save("Formula", groupNames, `${open}def vertexParts : List (List (Fin ${graph.vertices})) := ${groupEntries("vertexRows")}
def edgeParts : List (List (Edge ${graph.vertices})) := ${groupEntries("edgeRows")}
def claimedEdges : List (Edge ${graph.vertices}) := edgeParts.flatten
def originalClauses : Formula := (${list(data.map(part => part.imported))} : List Formula).flatten
`);
  check("Cover", ["Formula"], `vertexParts.flatten = List.finRange ${graph.vertices}`, "  decide +kernel\n");
  save("challenge", ["Formula"], claim + "  sorry\n");
  const bindingTheorems = components.filter(component => component.module.startsWith("Bind")).map(component => component.theorem);
  save("solution", ["Formula", ...components.map(component => component.module)], claim +
    `  change originalClauses = encoding edgeParts.flatten 4
  rw [← blocks_encode 4 vertexParts edgeParts Cover.checked]
  unfold originalClauses
  rw ${list(bindingTheorems)}
  rfl
`);
  const corrupt = raw.slice(0, parts[0].size).map(row => row.slice());
  corrupt[0][0] *= -1;
  const control = `import Group0\n${open}def corrupt : Formula := ${clauses(corrupt)}
theorem changed_clause : corrupt = vertexRows 4 entries0 := by decide +kernel
`;
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(models.map(module => `${module.name} ${module.sha256}\n`).join("") +
    `BridgeBad ${badCompositionSha256}\n`);
  const proofBytes = models.filter(module => !module.name.startsWith("Reference") && module.name !== "challenge")
    .reduce((size, module) => size + module.sourceBytes, 0);
  assert.ok(proofBytes <= 1024 * 1024);
  const manifest = { target: "graph-coloring/g449-exact-cnf", sourceSha256, badCompositionSha256,
    modules: models, components, proofBytes, references: raw.length,
    goal: { module: "solution", reference: "challenge", theorem: "exact_graph_cnf" } };
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  return { components: components.length, proofBytes, formulaClauses: raw.length, sourceSha256 };
}

const [mode, coordinatePath, dimacsPath, output] = process.argv.slice(2);
assert.ok((mode === "--dense" || mode === "--partitioned") && coordinatePath && dimacsPath && output);
const { graph, dimacs } = checkG449(readFileSync(coordinatePath, "utf8"));
const original = readFileSync(dimacsPath, "utf8");
assert.equal(original, dimacs, "The exact author DIMACS differs from the independent graph encoding");
const raw = parseDimacs(original);
assert.equal(raw.variableCount, graph.vertices * 4);
if (mode === "--dense") emitDense(raw.formula, graph, output);
else console.log(JSON.stringify(emitPartitions(raw.formula, graph, output)));
