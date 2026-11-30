import assert from "node:assert/strict";

import { byEndpoints, checkProjection, createPackedModules, list, open, ranges, readPackedWitnesses }
  from "./packed-data.mjs";

const [coordinateFile, scopeFile, witnessFile, output] = process.argv.slice(2);
assert.ok(coordinateFile && scopeFile && witnessFile && output,
  "Expected pinned coordinates, frozen scope, complete witnesses and an empty output directory");
const { scope, cases, vertices, palette, edgeMasks, projected, checkedEdges, witnessesSha256 } =
  readPackedWitnesses(coordinateFile, scopeFile, witnessFile);
const edges = [...edgeMasks.entries()].map(([key, mask]) => ({ ends: key.split(",").map(Number), mask }));
edges.sort((a, b) => byEndpoints(a.ends, b.ends));
checkProjection(edges, projected);
const { components, save, check, saveEdgeWords, finish } = createPackedModules(output, vertices, palette);
const edgeWordId = saveEdgeWords(edges);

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
const { sourceSha256, proofBytes } = finish(theorem, control, checkedEdges);
console.log(JSON.stringify({ cases: cases.length, paddedVertices: vertices, packedEdges: edges.length, checkedEdges,
  distinctEdgeMasks: edgeWordId.size, proofBytes, sourceSha256, casesSha256: scope.orderedCasesSha256,
  witnessesSha256 }));
