import assert from "node:assert/strict";

import { checkProjection, createPackedModules, list, lookup, open, ranges, readPackedWitnesses }
  from "./packed-data.mjs";

const args = process.argv.slice(2);
const sparse = args[0] === "--sparse";
const striped = args[0] === "--striped";
const [coordinateFile, scopeFile, witnessFile, output] = sparse || striped ? args.slice(1) : args;
assert.ok(coordinateFile && scopeFile && witnessFile && output,
  "Expected pinned coordinates, frozen scope, complete witnesses and an empty output directory");
const { graph, scope, cases, inserted, vertices, palette, edgeMasks, projected, checkedEdges, witnessesSha256 } =
  readPackedWitnesses(coordinateFile, scopeFile, witnessFile);
const buildEdge = ends => ({ ends, mask: edgeMasks.get(ends.join(",")) ?? 0n });
const oldEdges = graph.edges.map(buildEdge);
const newEdges = Array.from({ length: inserted }, (_, i) => buildEdge([i, inserted]));
const edges = [...oldEdges, ...newEdges];
checkProjection(edges, projected);

const packLabels = labels => labels.reduce((word, v) => word | (1n << BigInt(v)), 0n);
const neighbors = scope.insertions.map(item => packLabels(item.neighbors));
const kept = palette.map(() => 0n);
const adjacent = palette.map(() => 0n);
for (const [i, edit] of cases.entries()) {
  const active = 1n << BigInt(i);
  const removed = packLabels(edit.remove);
  const newNeighbors = neighbors[edit.insertion];
  for (let v = 0; v < vertices; v++) {
    const bit = 1n << BigInt(v);
    if ((removed & bit) === 0n) kept[v] |= active;
    if ((newNeighbors & bit) !== 0n) adjacent[v] |= active;
  }
}

const editModels = ["lean-graph-coloring/EditSchedule"];
if (sparse || striped) editModels.push("lean-graph-coloring/SparseEditSchedule");
if (striped) editModels.push("lean-graph-coloring/StripedEditSchedule");
const { components, save, check, saveEdgeWords, finish } = createPackedModules(output, vertices, palette, editModels);

function caseDefinitions() {
  if (striped) {
    const rows = ranges(cases, neighbors.length);
    const insertionOrder = neighbors.map((_, i) => i);
    for (const row of rows) assert.deepEqual(row.map(({ insertion }) => insertion), insertionOrder);
    return `def insertionNeighbors : List Nat := ${list(neighbors)}\n` +
      `def deletionRows : List (List Nat) := ${list(rows.map(row => list(row.map(({ remove }) => packLabels(remove)))))}\n` +
      `def totalCases : Nat := ${cases.length}\n` +
      "def caseSchedule : List EditCase := stripedEdits insertionNeighbors deletionRows\n";
  }
  const parts = ranges(cases, 56);
  const names = parts.map((_, i) => `casePart${i}`);
  return neighbors.map((mask, i) => `def neighbors${i} : Nat := ${mask}\n`).join("") +
    parts.map((part, i) => `def ${names[i]} : List EditCase := ${list(part.map(({ remove, insertion }) =>
      `⟨${packLabels(remove)}, neighbors${insertion}⟩`))}\n`).join("") +
    `def caseSchedule : List EditCase := (${list(names)} : List (List EditCase)).flatten\n`;
}
save("CaseSchedule", ["Model"], open + caseDefinitions() +
  `def inserted : Fin ${vertices} := ${inserted}\n`);

const words = [...new Set([...kept, ...adjacent])];
const wordName = new Map(words.map((mask, index) => [mask, `scheduleWord${index}`]));
const removalUnion = sparse || striped ?
  `def removedLabels : Nat := ${packLabels(cases.flatMap(({ remove }) => remove))}\n` : "";
const neighborUnion = sparse ? `def insertedNeighbors : Nat := ${neighbors.reduce((all, mask) => all | mask, 0n)}\n` : "";
save("Schedules", ["CaseSchedule"], open +
  words.map(mask => `def ${wordName.get(mask)} : Nat := ${mask}\n`).join("") +
  `def retained (v : Fin ${vertices}) : Nat :=\n  ${lookup(kept.map(mask => wordName.get(mask)))}\n` +
  `def adjoining (v : Fin ${vertices}) : Nat :=\n  ${lookup(adjacent.map(mask => wordName.get(mask)))}\n` +
  removalUnion + neighborUnion);

const edgeWordId = saveEdgeWords(edges);

const vBlocks = ranges(Array.from({ length: vertices }, (_, i) => i), 64);
const oldBlocks = ranges(oldEdges, 64);
const eBlocks = [...oldBlocks, ...ranges(newEdges, 64)];
const vNames = vBlocks.map((_, i) => `vertexPart${i}`);
const eNames = eBlocks.map((_, i) => `edgePart${i}`);
const eModules = eBlocks.map((block, i) => {
  const name = `Edges${i}`;
  const terms = block.map(({ ends: [u, v], mask }) => `⟨(${u}, ${v}), ${edgeWordId.get(mask)}⟩`);
  save(name, ["EdgeBits"], `${open}noncomputable def ${eNames[i]} : List (PackedEdge ${vertices}) := ${list(terms)}\n`);
  return name;
});
const endpointLists = oldBlocks.map((_, i) => `originalPart${i}`);
save("OriginalEdges", ["Model"], open +
  oldBlocks.map((block, i) => `def ${endpointLists[i]} : List (Edge ${vertices}) := ` +
    `${list(block.map(({ ends: [u, v] }) => `(${u}, ${v})`))}\n`).join("") +
  `def originalEdges : List (Edge ${vertices}) := (${list(endpointLists)} : List (List (Edge ${vertices}))).flatten\n`);
const scheduleBlocks = ranges(Array.from({ length: vertices }, (_, i) => i), 12);
const scheduleNames = scheduleBlocks.map((_, i) => `scheduledVertices${i}`);
save("Specimen", ["Palette", "Schedules", "OriginalEdges", ...eModules], open + vBlocks.map((block, i) =>
  `def ${vNames[i]} : List (Fin ${vertices}) := ${list(block)}\n`).join("\n") + `
def vertexParts : List (List (Fin ${vertices})) := ${list(vNames)}
noncomputable def edgeParts : List (List (PackedEdge ${vertices})) := ${list(eNames)}
noncomputable def packedEdges : List (PackedEdge ${vertices}) := edgeParts.flatten
` + scheduleBlocks.map((block, i) =>
  `def ${scheduleNames[i]} : List (Fin ${vertices}) := ${list(block)}\n`).join("") +
  `def scheduledParts : List (List (Fin ${vertices})) := ${list(scheduleNames)}\n`);

const vClaims = vNames.map(name => `${name}.all (packedCoverage caseSchedule.length bitColors) = true`);
let scheduleCheck = "checkedVertexSchedule caseSchedule retained adjoining";
if (sparse) scheduleCheck = "checkedSparseSchedule caseSchedule removedLabels insertedNeighbors retained adjoining";
if (striped) scheduleCheck = "checkedStripedSchedule insertionNeighbors deletionRows removedLabels totalCases retained adjoining";
const sClaims = scheduleNames.map(name => `${name}.all (${scheduleCheck}) = true`);
const eClaims = eNames.map(name => `${name}.all (packedEdgeCheck bitColors) = true ∧
       ${name}.all (checkedSchedule inserted retained adjoining) = true`);
const coverClaim = `vertexParts.flatten = List.finRange ${vertices} ∧
      scheduledParts.flatten = List.finRange ${vertices}`;
const endpoints = "originalEdges ++ insertionCandidates inserted";
const edgeClaim = `packedEdges.map PackedEdge.ends = ${endpoints}`;
const unionClaim = striped ? "removedLabels = removedUnion caseSchedule ∧ totalCases = caseSchedule.length ∧\n" +
  "      deletionRows.all (fun row => decide (row.length = insertionNeighbors.length)) = true" :
  "removedLabels = removedUnion caseSchedule ∧ insertedNeighbors = insertedUnion caseSchedule";
check("Cover", ["Specimen"], coverClaim);
check("Endpoints", ["Specimen"], edgeClaim);
if (sparse || striped) check("Unions", ["Schedules"], unionClaim);
for (const [i, claim] of vClaims.entries()) check(`V${i}`, ["Specimen"], claim);
for (const [i, claim] of sClaims.entries()) check(`S${i}`, ["Specimen"], claim);
for (const [i, claim] of eClaims.entries()) check(`E${i}`, ["Palette", "Schedules", eModules[i]], claim);

const parameters = [...vClaims.map((claim, i) => `    (v${i} : ${claim})`),
  ...sClaims.map((claim, i) => `    (s${i} : ${claim})`),
  ...eClaims.map((claim, i) => `    (e${i} : ${claim})`)].join("\n");
const conclusion = `∀ caseId : Fin caseSchedule.length,
      Colorable (editGraph (${endpoints}) inserted caseSchedule[caseId.val]) 4`;
const unionPremise = sparse || striped ? `    (unionsExact : ${unionClaim})\n` : "";
const closing = `${open}namespace Closing\n\ntheorem checked\n    (allVertices : ${coverClaim})\n${unionPremise}${parameters}\n` +
  `    (exactEndpoints : ${edgeClaim})\n    : ${conclusion} := by\n`;
const disj = count => Array(count).fill("present").join(" | ");
const assumptions = components.filter(({ module }) => module !== "Endpoints")
  .map(({ theorem }) => theorem).join("\n    ");
let scheduleSound = "simpa [checkedVertexSchedule] using schedules v";
if (sparse) {
  scheduleSound = "exact checked_sparse_schedule_sound caseSchedule removedLabels insertedNeighbors retained adjoining v\n" +
    "      unionsExact.1 unionsExact.2 (schedules v)";
}
if (striped) {
  scheduleSound = "exact checked_striped_schedule_sound insertionNeighbors deletionRows removedLabels totalCases retained adjoining v\n" +
    "      unionsExact.1 unionsExact.2.1 (fun row mem => of_decide_eq_true (List.all_eq_true.mp unionsExact.2.2 row mem)) (schedules v)";
}
save("Closing", ["Specimen"], closing + `  intro caseId
  have schedules (v : Fin ${vertices}) :
      ${scheduleCheck} v = true := by
    have member : v ∈ scheduledParts.flatten := allVertices.2.symm ▸ List.mem_finRange v
    simp only [scheduledParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(scheduleNames.length)}
${scheduleNames.map((_, i) => `    · exact List.all_eq_true.mp s${i} v present`).join("\n")}
  have scheduleSpec (v : Fin ${vertices}) :
      retained v = keeps caseSchedule v ∧ adjoining v = newNeighbor caseSchedule v := by
    ${scheduleSound}
  have properSchedules (edge : PackedEdge ${vertices}) (member : edge ∈ packedEdges) :
      edge.enabled = edgeSchedule inserted retained adjoining edge.ends := by
    simp only [packedEdges, edgeParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(eNames.length)}
${eNames.map((_, i) => `    · exact of_decide_eq_true (List.all_eq_true.mp e${i}.2 edge present)`).join("\n")}
  rw [← exact_edit_graph inserted _ _ packedEdges retained adjoining exactEndpoints
    (fun v => (scheduleSpec v).1) (fun v => (scheduleSpec v).2) properSchedules caseId]
  apply packed_coloring_sound (colors := bitColors) (cases := caseSchedule.length) _ _ caseId
  · intro vertex
    have member : vertex ∈ vertexParts.flatten := allVertices.1.symm ▸ List.mem_finRange vertex
    simp only [vertexParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(vNames.length)}
${vNames.map((_, i) => `    · exact packedCoverage_mem v${i} present`).join("\n")}
  · intro edge member
    simp only [packedEdges, edgeParts, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at member
    rcases member with ${disj(eNames.length)}
${eNames.map((_, i) => `    · exact packedEdge_mem e${i}.1 present`).join("\n")}

end Closing
`);
save("ReferenceClosing", ["Specimen"], closing + "  sorry\n\nend Closing\n");
components.push({ module: "Closing", reference: "ReferenceClosing", theorem: "Closing.checked" });
const theorem = "all_frozen_edits_colorable";
const claim = `${open}theorem ${theorem} : ${conclusion} := by\n`;
save("challenge", ["Specimen"], claim + "  sorry\n");
save("solution", ["Specimen", ...components.map(({ module }) => module)], claim +
  `  exact Closing.checked\n    ${assumptions}\n    Endpoints.checked\n`);

const firstActive = edges.findIndex(({ mask }) => (mask & 1n) !== 0n);
const { ends: [u, v], mask } = edges[firstActive];
const color = palette[u].findIndex(word => (word & 1n) !== 0n);
const control = `import Palette\nimport EdgeBits\n${open}noncomputable def changed : PackedColors ${vertices} := fun x c =>
  if x.val = ${v} ∧ c.val = ${color} then bitColors x c ||| 1 else bitColors x c
theorem changed_witness : packedEdgeCheck changed ⟨(${u}, ${v}), ${edgeWordId.get(mask)}⟩ = true := by decide +kernel\n`;
const invalidControl = "import Schedules\n" + control + `
theorem changed_schedule : checkedSchedule inserted retained adjoining
    ⟨(${u}, ${v}), ${mask ^ 1n}⟩ = true := by decide +kernel
` + (sparse || striped ? "theorem changed_union : removedLabels + 1 = removedUnion caseSchedule := by decide +kernel\n" : "");
const { sourceSha256, proofBytes } = finish(theorem, invalidControl, checkedEdges);
console.log(JSON.stringify({ cases: cases.length, paddedVertices: vertices, packedEdges: edges.length, checkedEdges,
  distinctEdgeMasks: edgeWordId.size, proofBytes, sourceSha256, casesSha256: scope.orderedCasesSha256,
  witnessesSha256 }));
