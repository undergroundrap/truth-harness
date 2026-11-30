import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pointKey, subtractPoints } from "../../../tools/cyclotomic-unit-distance.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "./geometry.mjs";

const modulus = 100003n;
const root = 3304n;
const inverse = 24123n;
const parameters = `${root} ${inverse} ${modulus}`;
const list = values => `[${values.join(", ")}]`;
const header = "\nopen TruthHarness.Cyclotomic\nset_option Elab.async false\nset_option maxRecDepth 32768\n\n";
const text = path => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const evaluate = (point, at) => point.reduceRight((total, term) => term + at * total, 0n);
const residue = (point, at) => (evaluate(point, at) % modulus + modulus) % modulus;
const phi42 = [1n, 1n, 0n, -1n, -1n, 0n, 1n, 0n, -1n, -1n, 0n, 1n, 1n];
const inverse42 = phi42.slice(1).map(c => -c);

function multiply(left, right) {
  if (!left.length || !right.length) return [];
  const product = Array(left.length + right.length - 1).fill(0n);
  for (const [i, a] of left.entries()) {
    for (const [j, b] of right.entries()) product[i + j] += a * b;
  }
  return product;
}

function normQuotient(delta, denominator) {
  const conjugate = delta.reduceRight((tail, coefficient) => {
    const product = multiply(inverse42, tail);
    product[0] = (product[0] ?? 0n) + coefficient;
    return product;
  }, []);
  const norm = multiply(delta, conjugate);
  norm[0] -= denominator * denominator;
  const degree = phi42.length - 1;
  const quotient = Array(Math.max(0, norm.length - degree)).fill(0n);
  for (let i = norm.length - 1; i >= degree; i--) {
    const leading = norm[i];
    quotient[i - degree] = leading;
    for (const [j, c] of phi42.entries()) norm[i - degree + j] -= leading * c;
  }
  assert.ok(norm.every(term => term === 0n), "Claimed edge has a nonunit polynomial remainder");
  while (quotient.at(-1) === 0n) quotient.pop();
  return quotient;
}

const [coordinateFile, output] = process.argv.slice(2);
assert.ok(coordinateFile && output, "Expected the pinned G449 coordinate file and an empty output directory");
const { coordinates, graph } = checkG449(readFileSync(coordinateFile, "utf8"));
const den = coordinates.denominator;
const modules = [];
const components = [];

function save(name, imports, body) {
  const source = imports.map(dep => `import ${dep}\n`).join("") + body;
  writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
  modules.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
}

function check(name, statement, proof) {
  const reference = `Reference${name}`;
  const theorem = `${name}.checked`;
  const claim = `${header}theorem ${theorem} : ${statement} := by\n`;
  save(name, ["Data"], claim + proof);
  save(reference, ["Data"], claim + "  sorry\n");
  components.push({ module: name, reference, theorem });
}

const parts = [];
const labelPart = [];
for (let start = 0; start < graph.vertices;) {
  const size = Math.min(48, Math.max(8, Math.floor(3600 / (graph.vertices - start))));
  const stop = Math.min(start + size, graph.vertices);
  const original = coordinates.points.slice(start, stop);
  const ids = original.map((_, index) => index + start);
  for (const id of ids) labelPart[id] = parts.length;
  const labelResidues = original.map((point, index) => `(${ids[index]}, (${residue(point, root)}, ${residue(point, inverse)}))`);
  const edges = graph.edges.filter(([u]) => u >= start && u < stop);
  parts.push({ original: original.map((point, index) => `(${ids[index]}, ${list(point)})`), labelResidues, edges });
  start = stop;
}
const points = parts.map((_, i) => `points${i}`);
const residues = parts.map((_, i) => `residues${i}`);
const edgeLists = parts.map((_, i) => `edges${i}`);
const coverage = parts.map((_, i) => `coverage${i}`);
const grouped = new Map();
const edgeReferences = new Map();
for (const [u, v] of graph.edges) {
  const delta = subtractPoints(coordinates.points[u], coordinates.points[v]);
  const key = pointKey(delta);
  if (!grouped.has(key)) grouped.set(key, { delta, edges: [], index: grouped.size });
  const group = grouped.get(key);
  edgeReferences.set(`${u},${v}`, `(${group.index}, ${group.edges.length})`);
  group.edges.push(`⟨(${u}, ${v}), ${labelPart[u]}, ${labelPart[v]}⟩`);
}
const directions = [...grouped.values()];
const directionNames = directions.map((_, i) => `directionEdges${i}`);
save("Model", [], text(new URL("../../../docs/examples/lean-graph-coloring/CyclotomicResidues.lean", import.meta.url)));
save("Data", ["Model"], header + parts.map(({ original, labelResidues, edges }, i) =>
  `noncomputable def ${points[i]} : List (Nat × List Int) := ${list(original)}\n` +
  `noncomputable def ${residues[i]} : List (Nat × Residue) := ${list(labelResidues)}\n` +
  `noncomputable def ${edgeLists[i]} : List (Nat × Nat) := ${list(edges.map(([u, v]) => `(${u}, ${v})`))}\n` +
  `noncomputable def ${coverage[i]} : List (Nat × Nat) := ${list(edges.map(([u, v]) => edgeReferences.get(`${u},${v}`)))}\n`).join("\n") + `
noncomputable def pointParts : List (List (Nat × List Int)) := ${list(points)}
noncomputable def residueParts : List (List (Nat × Residue)) := ${list(residues)}
noncomputable def originalPoints : List (Nat × List Int) := pointParts.flatten
noncomputable def suppliedResidues : List (Nat × Residue) := residueParts.flatten
noncomputable def orderedEdges : List (Nat × Nat) := (${list(edgeLists)} : List (List (Nat × Nat))).flatten
` + directions.map(({ delta, edges }, i) => `noncomputable def direction${i} : List Int := ${list(delta)}\n` +
  `noncomputable def ${directionNames[i]} : List LocatedEdge := ${list(edges)}\n`).join("\n") + `
noncomputable def byDirection : List (List (Nat × Nat)) :=
  ${list(directionNames.map(name => `${name}.map LocatedEdge.endpoints`))}
`);

const rowClaims = parts.map((_, i) => `pointResidues ${parameters} ${points[i]} = ${residues[i]} ∧
    residueRows ${modulus} ${den} ${residues[i]} suppliedResidues = ${edgeLists[i]} ∧
    checkEdgeCoverage byDirection ${edgeLists[i]} ${coverage[i]} = true`);
for (const [i, claim] of rowClaims.entries()) {
  check(`Rows${i}`, claim, "  exact ⟨by decide +kernel, by rfl, by decide +kernel⟩\n");
}

const rowProofs = rowClaims.map((_, i) => `row${i}`);
const directionProofs = directions.map((_, i) => `unit${i}`);
const listClaim = part => list(rowProofs.map(name => `${name}.${part}`));
const residueProof = `  have checkedResidueGraph :
    let image := pointResidues ${parameters} originalPoints
    residueRows ${modulus} ${den} image image = orderedEdges := by
    have allProjections : pointResidues ${parameters} originalPoints = suppliedResidues := by
      unfold originalPoints
      rw [pointResidues_flatten]
      change (${list(points.map(name => `pointResidues ${parameters} ${name}`))} : List (List (Nat × Residue))).flatten = suppliedResidues
      rw ${listClaim(1)}
      rfl
    dsimp
    rw [allProjections]
    unfold suppliedResidues
    rw [residueRows_flatten]
    change (${list(residues.map(name => `residueRows ${modulus} ${den} ${name} suppliedResidues`))} : List (List (Nat × Nat))).flatten = orderedEdges
    rw ${listClaim("2.1")}
    rfl
  have noMissing (unit : exactUnitPair ${den} originalPoints edge) : edge ∈ orderedEdges := by
    have found := exact_unit_pair_in_scan root_100003 inverse_100003 unit
    change edge ∈ residueRows ${modulus} ${den} (pointResidues ${parameters} originalPoints)
      (pointResidues ${parameters} originalPoints) at found
    rw [checkedResidueGraph] at found
    exact found
`;

const directionClaims = directionNames.map(name =>
  `∀ edge ∈ ${name}.map LocatedEdge.endpoints, exactUnitPair ${den} originalPoints edge`);
for (const [i, { delta }] of directions.entries()) {
  const quotient = normQuotient(delta, den);
  check(`Direction${i}`, directionClaims[i],
    `  apply checked_edges_use_unit_direction (delta := direction${i})\n` +
    `  · apply checked_unit_direction (quotient := ${list(quotient)})\n    decide +kernel\n` +
    "  · decide +kernel\n");
}
const conclusion = `edge ∈ orderedEdges ↔ exactUnitPair ${den} originalPoints edge`;
const assumptions = [...rowClaims.map((claim, i) => `    (${rowProofs[i]} : ${claim})`),
  ...directionClaims.map((claim, i) => `    (${directionProofs[i]} : ${claim})`)].join("\n");
const closing = `${header}namespace Closing\n\ntheorem checked\n${assumptions}\n` +
  `    (edge : Nat × Nat) : ${conclusion} := by\n`;
const end = "\nend Closing\n";
save("Closing", ["Data"], closing + residueProof + `  refine ⟨?_, noMissing⟩
  intro present
  have inDirections : edge ∈ byDirection.flatten := by
    simp only [orderedEdges, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at present
    rcases present with ${parts.map(() => "member").join(" | ")}
${rowProofs.map(name => `    · exact checked_edge_coverage ${name}.2.2 member`).join("\n")}
  simp only [byDirection, List.flatten_cons, List.flatten_nil, List.append_nil, List.mem_append] at inDirections
  rcases inDirections with ${directions.map(() => "member").join(" | ")}
${directionProofs.map(name => `  · exact ${name} edge member`).join("\n")}
` + end);
save("ReferenceClosing", ["Data"], closing + "  sorry\n" + end);

const mainProofs = components.map(({ theorem }) => theorem).join("\n    ");
components.push({ module: "Closing", reference: "ReferenceClosing", theorem: "Closing.checked" });
const exactClaim = `${header}theorem exact_unit_pairs (edge : Nat × Nat) : ${conclusion} := by\n`;
save("challenge", ["Data"], exactClaim + "  sorry\n");
save("solution", ["Data", ...components.map(({ module }) => module)], exactClaim +
  `  exact Closing.checked\n    ${mainProofs} edge\n`);

const invalidDirection = directions[0].edges[0].replace(/, \d+, \d+⟩$/u, ", 1000, 1000⟩");
const control = `import Data\n${header}theorem wrong_projection :
  pointResidues ${root + 1n} ${inverse} ${modulus} points0 = residues0 := by decide +kernel
theorem wrong_direction : matchesDirection pointParts direction0 ${invalidDirection} = true := by decide +kernel\n`;
writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
const badCompositionSha256 = sha256(control);
const sourceSha256 = sha256(modules.map(({ name, sha256: hash }) => `${name} ${hash}\n`).join("") +
  `BridgeBad ${badCompositionSha256}\n`);
const proofBytes = modules.filter(({ name }) => !name.startsWith("Reference") && name !== "challenge")
  .reduce((total, module) => total + module.sourceBytes, 0);
const pairs = graph.vertices * (graph.vertices - 1) / 2;
const manifest = { target: "graph-coloring/g449-algebraic-unit-distance-graph", sourceSha256, badCompositionSha256,
  modules, components, proofBytes, references: pairs,
  goal: { module: "solution", reference: "challenge", theorem: "exact_unit_pairs" } };
writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ pairs, edges: graph.edges.length, sections: parts.length, directions: directions.length,
  proofBytes, sourceSha256 }));
