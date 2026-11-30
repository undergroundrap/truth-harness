import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const model = [
  "../../docs/examples/lean-sorting-network/Rup.lean",
  "../../docs/examples/lean-sorting-network/TraceVar.lean",
  "../../docs/examples/lean-graph-coloring/ColoringCNF.lean"
].map(source).join("\n\n");
const open = `
open TruthHarness.Coloring
set_option Elab.async false
set_option maxRecDepth 32768

`;
const list = items => `[${items.join(", ")}]`;
const edgeList = edges => list(edges.map(([u, v]) => `(${u}, ${v})`));

function lookup(witness, from, through) {
  if (from + 1 === through) return String(witness[from]);
  const mid = Math.floor((from + through) / 2);
  return `(if v.val < ${mid} then ${lookup(witness, from, mid)} else ${lookup(witness, mid, through)})`;
}

function emitWitness(graph, output, arrayLookup = false) {
  assert.ok(checkColoring(graph, graph.witness));
  assert.ok(graph.edges.length > 0);
  const { vertices, colors, edges, witness } = graph;
  const modules = [];
  const components = [];
  function write(name, imports, body) {
    const lean = imports.map(dependency => `import ${dependency}\n`).join("") + body;
    writeFileSync(join(output, `${name}.lean`), lean, { flag: "wx" });
    modules.push({ name, imports, sourceBytes: Buffer.byteLength(lean), sha256: sha256(lean) });
  }
  const lookupSource = arrayLookup ?
    `def paletteList : Array (Fin ${colors}) := #${list(witness)}
def frozenColor (v : Fin ${vertices}) : Fin ${colors} :=
  paletteList[v.val]'(by exact v.isLt)
` :
    `def frozenColor (v : Fin ${vertices}) : Fin ${colors} :=
  ${lookup(witness, 0, vertices)}
`;
  write("Model", [], model + open + `theorem proper_append {n k : Nat} (a b : List (Edge n))
    (color : Fin n → Fin k) (ha : Proper a color) (hb : Proper b color) : Proper (a ++ b) color := by
  intro edge member
  rcases List.mem_append.mp member with left | right
  · exact ha edge left
  · exact hb edge right

` + lookupSource);
  const names = [];
  const checked = [];
  for (let offset = 0; offset < edges.length; offset += 64) {
    const i = names.length;
    const name = `Edges${i}`;
    const chunk = `chunk${i}`;
    write(name, ["Model"], `${open}def ${chunk} : List (Edge ${vertices}) := ${edgeList(edges.slice(offset, offset + 64))}\n`);
    const module = `Check${i}`;
    const reference = `Reference${module}`;
    const statement = `${open}namespace ${module}\ntheorem proper : Proper ${chunk} frozenColor := by\n`;
    write(module, [name], statement + "  exact properCheck_sound (by decide +kernel)\nend " + module + "\n");
    write(reference, [name], statement + "  sorry\nend " + module + "\n");
    names.push(name);
    checked.push({ chunk, module });
    components.push({ module, reference, theorem: `${module}.proper` });
  }
  const assembled = checked.map(row => row.chunk).reduceRight((tail, next) => `${next} ++ (${tail})`);
  write("Graph", names, `${open}def claimedEdges : List (Edge ${vertices}) := ${assembled}\n`);
  const statement = arrayLookup ? `Colorable claimedEdges ${colors}` : "Proper claimedEdges frozenColor";
  const claim = `${open}theorem checked_coloring : ${statement} := by\n`;
  write("challenge", ["Graph"], claim + "  sorry\n");
  const composition = checked.map(row => `${row.module}.proper`).reduceRight((tail, next) =>
    `proper_append _ _ frozenColor ${next} (${tail})`);
  const body = arrayLookup ? `⟨frozenColor, ${composition}⟩` : composition;
  write("solution", ["Graph", ...checked.map(row => row.module)], claim + `  exact ${body}\n`);

  const [u, v] = edges[0];
  const wrong = witness.map((color, index) => index === v ? witness[u] : color);
  const wrongLookup = arrayLookup ?
    `def invalidPalette : Array (Fin ${colors}) := #${list(wrong)}
def invalidColor (v : Fin ${vertices}) : Fin ${colors} := invalidPalette[v.val]'(by exact v.isLt)
` :
    `def invalidColor (v : Fin ${vertices}) : Fin ${colors} :=
  if v.val = ${v} then frozenColor ${u} else frozenColor v
`;
  const control = `import Edges0
${open}${wrongLookup}theorem rejectCorruptColoring : properCheck chunk0 invalidColor = true := by decide +kernel
`;
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(modules.map(module => `${module.name} ${module.sha256}\n`).join("") +
    `BridgeBad ${badCompositionSha256}\n`);
  const proofBytes = modules.filter(module => !module.name.startsWith("Reference") && module.name !== "challenge")
    .reduce((size, module) => size + module.sourceBytes, 0);
  assert.ok(proofBytes <= 1024 * 1024);
  const manifest = { target: graph.key, sourceSha256, badCompositionSha256, modules, components, proofBytes,
    references: edges.length, goal: { module: "solution", reference: "challenge", theorem: "checked_coloring" } };
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  return { vertices, edges: edges.length, colors, sourceSha256, components: components.length, proofBytes };
}

const [mode, path, output] = process.argv.slice(2);
assert.ok(mode && path && output, "Expected --g449, --g449-array or --graph, an input, and an output directory");
const raw = readFileSync(path, "utf8");
if (mode === "--g449" || mode === "--g449-array") {
  const specimen = checkG449(raw);
  console.log(JSON.stringify(emitWitness({ ...specimen.graph, key: "graph-coloring/g449-five-coloring",
    colors: 5, witness: specimen.coordinates.witness }, output, mode === "--g449-array")));
} else if (mode === "--graph") {
  console.log(JSON.stringify(emitWitness(JSON.parse(raw), output)));
} else {
  throw new Error("Unsupported coloring witness input");
}
