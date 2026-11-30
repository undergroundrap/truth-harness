import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { rupModelSource, sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
const [coordinateFile, scopeFile, witnessFile, output] = process.argv.slice(2);
assert.ok(coordinateFile && scopeFile && witnessFile && output,
  "Expected pinned coordinates, frozen scope, complete witnesses and an empty output directory");
const { coordinates, graph } = checkG449(read(coordinateFile));
const scope = freezeScope(coordinates, graph);
const { cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopeFile)), descriptor);
const witnessRaw = read(witnessFile);
const certificate = JSON.parse(witnessRaw);
assert.equal(certificate.orderedCasesSha256, scope.orderedCasesSha256);
assert.equal(certificate.witnesses.length, cases.length);
const inserted = graph.vertices;
const vertices = inserted + 1;
const palette = Array.from({ length: vertices }, () => [0n, 0n, 0n, 0n]);
const edgeMasks = new Map();
const projected = [];
let checkedEdges = 0;
for (const [index, edit] of cases.entries()) {
  const bit = 1n << BigInt(index);
  const record = certificate.witnesses[index];
  assert.equal(record.index, index);
  assert.match(record.witness, /^[0-3]{447}$/u);
  const instance = candidate(graph, scope, edit);
  const colors = Array.from(record.witness, Number);
  assert.ok(checkColoring(instance, colors));
  const labels = [...instance.originals, inserted];
  for (const [i, label] of labels.entries()) palette[label][colors[i]] |= bit;
  for (const missing of edit.remove) palette[missing][0] |= bit;
  const keys = instance.edges.map(([u, v]) => `${labels[u]},${labels[v]}`);
  projected.push(keys);
  checkedEdges += keys.length;
  for (const key of keys) edgeMasks.set(key, (edgeMasks.get(key) ?? 0n) | bit);
}

const edges = [...edgeMasks.entries()].map(([key, mask]) => ({ ends: key.split(",").map(Number), mask }));
edges.sort((a, b) => a.ends[0] - b.ends[0] || a.ends[1] - b.ends[1]);
for (const [index, original] of projected.entries()) {
  const bit = 1n << BigInt(index);
  const selected = edges.filter(({ mask }) => (mask & bit) !== 0n).map(({ ends }) => ends.join(","));
  assert.deepEqual(selected, original);
}

const list = terms => `[${terms.join(", ")}]`;
const ranges = (xs, size) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));
const open = "\nopen TruthHarness.Coloring\nset_option Elab.async false\nset_option maxRecDepth 32768\n\n";
const example = path => read(new URL(`../../docs/examples/${path}.lean`, import.meta.url));
const modules = [];
const components = [];
function save(name, imports, body) {
  const source = imports.map(dep => `import ${dep}\n`).join("") + body;
  writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
  modules.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
}

function check(name, imports, claim) {
  const theorem = `${name}.checked`;
  const reference = `Reference${name}`;
  const signature = `${open}theorem ${theorem} : ${claim} := by\n`;
  save(name, imports, signature + "  decide +kernel\n");
  save(reference, imports, signature + "  sorry\n");
  components.push({ module: name, reference, theorem });
}

function lookup(values, start = 0, depth = 1) {
  if (values.length === 1) return String(values[0]);
  const split = Math.floor(values.length / 2);
  const gap = "  ".repeat(depth);
  return `if v.val < ${start + split} then\n${gap}  ${lookup(values.slice(0, split), start, depth + 1)}\n` +
    `${gap}else\n${gap}  ${lookup(values.slice(split), start + split, depth + 1)}`;
}

save("Model", [], [rupModelSource(), example("lean-sorting-network/TraceVar"),
  example("lean-graph-coloring/ColoringCNF"), example("lean-graph-coloring/PackedColoring")]
  .join("\n\n").replaceAll("\r\n", "\n"));
const paletteModules = [0, 1, 2, 3].map(color => {
  const name = `Color${color}`;
  save(name, ["Model"], `${open}noncomputable def bitColors${color} (v : Fin ${vertices}) : Nat :=\n  ` +
    lookup(palette.map(values => values[color])) + "\n");
  return name;
});
save("Palette", paletteModules, `${open}noncomputable def bitColors : PackedColors ${vertices} := fun v c =>\n` +
  "  if c = 0 then bitColors0 v else if c = 1 then bitColors1 v else if c = 2 then bitColors2 v else bitColors3 v\n");

const edgeWords = [...new Set(edges.map(({ mask }) => mask))];
const edgeWordId = new Map(edgeWords.map((mask, index) => [mask, `edgeBits${index}`]));
save("EdgeBits", ["Model"], edgeWords.map(mask => `noncomputable def ${edgeWordId.get(mask)} : Nat := ${mask}\n`).join(""));

const vBlocks = ranges(Array.from({ length: vertices }, (_, i) => i), 64);
const eBlocks = ranges(edges, 64);
const vNames = vBlocks.map((_, i) => `vertexPart${i}`);
const eNames = eBlocks.map((_, i) => `edgePart${i}`);
const eModules = eBlocks.map((block, i) => {
  const name = `Edges${i}`;
  const terms = block.map(({ ends: [u, v], mask }) => `⟨(${u}, ${v}), ${edgeWordId.get(mask)}⟩`);
  save(name, ["EdgeBits"], `${open}noncomputable def ${eNames[i]} : List (PackedEdge ${vertices}) := ${list(terms)}\n`);
  return name;
});
save("Specimen", ["Palette", ...eModules], open + vBlocks.map((block, i) =>
  `def ${vNames[i]} : List (Fin ${vertices}) := ${list(block)}\n`).join("\n") + `
def vertexParts : List (List (Fin ${vertices})) := ${list(vNames)}
noncomputable def edgeParts : List (List (PackedEdge ${vertices})) := ${list(eNames)}
noncomputable def packedEdges : List (PackedEdge ${vertices}) := edgeParts.flatten
`);

const vClaims = vNames.map(name => `${name}.all (packedCoverage ${cases.length} bitColors) = true`);
const eClaims = eNames.map(name => `${name}.all (packedEdgeCheck bitColors) = true`);
const coverClaim = `vertexParts.flatten = List.finRange ${vertices}`;
check("Cover", ["Specimen"], coverClaim);
for (const [i, claim] of vClaims.entries()) check(`V${i}`, ["Specimen"], claim);
for (const [i, claim] of eClaims.entries()) check(`E${i}`, ["Palette", eModules[i]], claim);

const parameters = [...vClaims.map((claim, i) => `    (v${i} : ${claim})`),
  ...eClaims.map((claim, i) => `    (e${i} : ${claim})`)].join("\n");
const conclusion = `∀ caseId : Fin ${cases.length}, Colorable (edgesInCase packedEdges caseId.val) 4`;
const closing = `${open}namespace Closing\n\ntheorem checked\n    (allVertices : ${coverClaim})\n${parameters}\n` +
  `    : ${conclusion} := by\n`;
const disj = count => Array(count).fill("present").join(" | ");
const assumptions = components.map(({ theorem }) => theorem).join("\n    ");
save("Closing", ["Specimen"], closing + `  intro caseId
  apply packed_coloring_sound (colors := bitColors) (cases := ${cases.length}) _ _ caseId
  · intro vertex
    have member : vertex ∈ vertexParts.flatten := allVertices.symm ▸ List.mem_finRange vertex
    simp only [vertexParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(vNames.length)}
${vNames.map((_, i) => `    · exact packedCoverage_mem v${i} present`).join("\n")}
  · intro edge member
    simp only [packedEdges, edgeParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(eNames.length)}
${eNames.map((_, i) => `    · exact packedEdge_mem e${i} present`).join("\n")}

end Closing
`);
save("ReferenceClosing", ["Specimen"], closing + "  sorry\n\nend Closing\n");
components.push({ module: "Closing", reference: "ReferenceClosing", theorem: "Closing.checked" });
const theorem = "all_frozen_edits_colorable";
const claim = `${open}theorem ${theorem} : ${conclusion} := by\n`;
save("challenge", ["Specimen"], claim + "  sorry\n");
save("solution", ["Specimen", ...components.map(({ module }) => module)], claim +
  `  exact Closing.checked\n    ${assumptions}\n`);

const firstActive = edges.findIndex(({ mask }) => (mask & 1n) !== 0n);
const { ends: [u, v], mask } = edges[firstActive];
const color = palette[u].findIndex(word => (word & 1n) !== 0n);
const control = `import Palette\nimport EdgeBits\n${open}noncomputable def changed : PackedColors ${vertices} := fun x c =>
  if x.val = ${v} ∧ c.val = ${color} then bitColors x c ||| 1 else bitColors x c
theorem changed_witness : packedEdgeCheck changed ⟨(${u}, ${v}), ${edgeWordId.get(mask)}⟩ = true := by decide +kernel\n`;
writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
const badCompositionSha256 = sha256(control);
const sourceSha256 = sha256(modules.map(({ name, sha256: hash }) => `${name} ${hash}\n`).join("") +
  `BridgeBad ${badCompositionSha256}\n`);
const proofBytes = modules.filter(({ name }) => !name.startsWith("Reference") && name !== "challenge")
  .reduce((total, module) => total + module.sourceBytes, 0);
assert.ok(proofBytes <= 1024 * 1024);
const manifest = { target: "graph-coloring-neighborhood/g449-672-edits", sourceSha256, badCompositionSha256,
  modules, components, proofBytes, references: checkedEdges,
  goal: { module: "solution", reference: "challenge", theorem } };
writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ cases: cases.length, paddedVertices: vertices, packedEdges: edges.length, checkedEdges,
  distinctEdgeMasks: edgeWords.length, proofBytes, sourceSha256, casesSha256: scope.orderedCasesSha256,
  witnessesSha256: sha256(witnessRaw) }));
