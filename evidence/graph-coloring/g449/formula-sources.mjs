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

function emitPartitions(raw, graph, output, ascii) {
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
    ...ranges(vertices, 128)
      .map(values => ({ type: `Fin ${graph.vertices}`, values: list(values),
      rows: "vertexRows", size: values.length })),
    ...ranges(graph.edges, ascii ? 64 : 96)
      .map(edges => ({ type: `Edge ${graph.vertices}`, values: edgeList(edges),
      rows: "edgeRows", size: edges.length * 4 }))
  ];
  const rawModel = ascii ? ["DimacsAscii", "DimacsSegments"].map(name =>
    modelFile(`../../../docs/examples/lean-graph-coloring/${name}.lean`)).join("\n\n") : "";
  save("Model", [], model + "\n" + blocks() + rawModel);
  const lines = ascii?.split("\n");
  const header = lines?.shift();
  if (lines) assert.equal(lines.pop(), "");
  const byteTerm = text => ranges(Array.from(Buffer.from(text, "ascii")), 256).map(list).join(" ++ ");
  let offset = 0;
  const data = [];
  for (const [i, part] of parts.entries()) {
    const module = `Group${i}`;
    const entries = `entries${i}`;
    const imported = `raw${i}`;
    const bytes = `bytes${i}`;
    const rows = raw.slice(offset, offset + part.size);
    const section = lines?.slice(offset, offset + part.size).join("\n");
    const binding = `${imported} = ${part.rows} 4 ${entries}`;
    const claim = section === undefined ? binding : `${binding} ∧
  TruthHarness.Dimacs.parseRows ${graph.vertices * 4} ${bytes} = some ${imported} ∧
  ${bytes}.length = ${Buffer.byteLength(section)} ∧ ${imported}.length = ${rows.length}`;
    data.push({ module, entries, imported, kind: part.rows, bytes, section, claim });
    offset += part.size;
    const group = `${open}def ${entries} : List (${part.type}) := ${part.values}
def ${imported} : Formula := ${clauses(rows)}
`;
    if (section !== undefined) {
      save(module, ["Model"], group + `noncomputable def ${bytes} : List Nat := ${byteTerm(section)}\n`);
      check(`Bind${i}`, [module], claim,
      "  exact ⟨by decide +kernel, by rfl, by decide +kernel, by decide +kernel⟩\n");
    } else {
      save(module, ["Model"], group);
      check(`Bind${i}`, [module], binding, "  decide +kernel\n");
    }
  }
  assert.equal(offset, raw.length);
  const groupNames = data.map(part => part.module);
  const groupEntries = kind => list(data.filter(part => part.kind === kind).map(part => part.entries));
  const declarations = `${open}def vertexParts : List (List (Fin ${graph.vertices})) := ${groupEntries("vertexRows")}
def edgeParts : List (List (Edge ${graph.vertices})) := ${groupEntries("edgeRows")}
def claimedEdges : List (Edge ${graph.vertices}) := edgeParts.flatten
def originalClauses : Formula := (${list(data.map(part => part.imported))} : List Formula).flatten
`;
  if (ascii) {
    assert.equal([header, ...data.map(part => part.section)].map(part => part + "\n").join(""), ascii);
    save("Formula", groupNames, declarations + `open TruthHarness.Dimacs
def headerBytes : List Nat := ${byteTerm(header)}
noncomputable def bodyBytes : List (List Nat) := ${list(data.map(part => part.bytes))}
def partsClauses : List Formula := ${list(data.map(part => part.imported))}
noncomputable def originalBytes : List Nat := joinSegments (headerBytes :: bodyBytes)
`);
  } else {
    save("Formula", groupNames, declarations);
  }
  const coverClaim = `vertexParts.flatten = List.finRange ${graph.vertices}`;
  check("Cover", ["Formula"], coverClaim, "  decide +kernel\n");
  const bindingTheorems = components.filter(component => component.module.startsWith("Bind")).map(component => component.theorem);
  const bindFormula = (cover, bindings) => `  change originalClauses = encoding edgeParts.flatten 4
  rw [← blocks_encode 4 vertexParts edgeParts ${cover}]
  unfold originalClauses
  rw ${list(bindings.map(name => ascii ? name + ".1" : name))}
  rfl
`;
  const bindingBody = bindFormula("Cover.checked", bindingTheorems);
  const imports = ["Formula", ...components.map(component => component.module)];
  const theorem = ascii ? "exact_graph_dimacs_bytes" : "exact_graph_cnf";
  if (ascii) {
    const conclusion = `parseFile originalBytes = some (${graph.vertices * 4}, encoding claimedEdges 4)`;
    const byteClaim = `${open}open TruthHarness.Dimacs
theorem exact_graph_dimacs_bytes : ${conclusion} := by\n`;
    const sum = values => `(${list(values)} : List Nat).sum`;
    function parseFileWith(bindings) {
      const partProof = bindings.reduceRight((tail, name) => `.cons ${name}.2.1 (${tail})`, ".nil");
      return `  have headerRead : parseHeader headerBytes = some (${graph.vertices * 4}, ${raw.length}) := by decide +kernel
  have headerSize : headerBytes.length = ${Buffer.byteLength(header)} := by decide +kernel
  have sections : PartsCorrect ${graph.vertices * 4} bodyBytes partsClauses := ${partProof}
  have rowCount : partsClauses.flatten.length = ${raw.length} := by
    rw [flattenLength]
    change ${sum(data.map(part => part.imported + ".length"))} = ${raw.length}
    rw ${list(bindings.map(name => name + ".2.2.2"))} <;> decide +kernel
  have byteLimit : originalBytes.length ≤ 4 * 1024 * 1024 := by
    unfold originalBytes
    rw [joinSegments_length]
    change ${sum(["headerBytes.length + 1", ...data.map(part => part.bytes + ".length + 1")])} ≤ 4 * 1024 * 1024
    rw ${list(["headerSize", ...bindings.map(name => name + ".2.2.1")])} <;> decide +kernel
  have parsed := parseFile_joinSegments headerRead sections rowCount byteLimit
  change parseFile originalBytes = some (${graph.vertices * 4}, originalClauses) at parsed
  exact orderedBinding ▸ parsed
`;
    }
    save("challenge", ["Formula"], byteClaim + "  sorry\n");
    save("solution", imports, `${open}theorem orderedBinding : originalClauses = encoding claimedEdges 4 := by\n` +
      bindingBody + byteClaim + parseFileWith(bindingTheorems));

    const local = data.map((_, i) => `part${i}`);
    const parameters = data.map(({ claim: partClaim }, i) => `    (${local[i]} : ${partClaim})`).join("\n");
    const closing = `${open}open TruthHarness.Dimacs\nnamespace Closing\n\ntheorem checked\n` +
      `    (allVertices : ${coverClaim})\n${parameters}\n    : ${conclusion} := by\n`;
    const formula = bindFormula("allVertices", local).replace(/^ /gmu, "   ");
    const end = "\nend Closing\n";
    save("Closing", ["Formula"], closing +
      "  have orderedBinding : originalClauses = encoding claimedEdges 4 := by\n" + formula + parseFileWith(local) + end);
    save("ReferenceClosing", ["Formula"], closing + "  sorry\n" + end);
    components.push({ module: "Closing", reference: "ReferenceClosing", theorem: "Closing.checked" });
  } else {
    save("challenge", ["Formula"], claim + "  sorry\n");
    save("solution", imports, claim + bindingBody);
  }
  const corrupt = raw.slice(0, parts[0].size).map(row => row.slice());
  corrupt[0][0] *= -1;
  const control = ascii ?
    `import Group0\n${open}noncomputable def corrupt : List Nat := ${byteTerm(data[0].section.replace(/^1 /u, "2 "))}
theorem changed_clause : TruthHarness.Dimacs.parseRows ${graph.vertices * 4} corrupt = some raw0 := by decide +kernel\n` :
    `import Group0\n${open}def corrupt : Formula := ${clauses(corrupt)}
theorem changed_clause : corrupt = vertexRows 4 entries0 := by decide +kernel\n`;
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(models.map(module => `${module.name} ${module.sha256}\n`).join("") +
    `BridgeBad ${badCompositionSha256}\n`);
  const proofBytes = models.filter(module => !module.name.startsWith("Reference") && module.name !== "challenge")
    .reduce((size, module) => size + module.sourceBytes, 0);
  assert.ok(proofBytes <= 1024 * 1024);
  const manifest = { target: ascii ? "graph-coloring/g449-dimacs-bytes" : "graph-coloring/g449-exact-cnf",
    sourceSha256, badCompositionSha256,
    modules: models, components, proofBytes, references: raw.length,
    goal: { module: "solution", reference: "challenge", theorem } };
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  return { components: components.length, proofBytes, formulaClauses: raw.length, sourceSha256 };
}

const [mode, coordinatePath, dimacsPath, output] = process.argv.slice(2);
assert.ok(["--dense", "--partitioned", "--raw-partitioned"].includes(mode) &&
  coordinatePath && dimacsPath && output);
const { graph, dimacs } = checkG449(readFileSync(coordinatePath, "utf8"));
const originalBytes = readFileSync(dimacsPath);
assert.ok(originalBytes.equals(Buffer.from(dimacs, "ascii")),
  "The exact author DIMACS differs from the independent graph encoding");
const original = originalBytes.toString("ascii");
const raw = parseDimacs(original);
assert.equal(raw.variableCount, graph.vertices * 4);
if (mode === "--dense") emitDense(raw.formula, graph, output);
else console.log(JSON.stringify(emitPartitions(raw.formula, graph, output, mode === "--raw-partitioned" ? original : undefined)));
