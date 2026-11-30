import { readFileSync } from "node:fs";

import { parseDimacs, rupModelSource, rupTerms, sha256 } from "./rup-proof.mjs";

const boundedInteger = (value, from, through) =>
  Number.isSafeInteger(value) && from <= value && value <= through;

function validateGraph({ vertices, edges, colors }) {
  if (!boundedInteger(vertices, 0, 10_000) || !boundedInteger(colors, 0, 64) || !Array.isArray(edges)) {
    throw new Error("Expected a graph with bounded vertex and color counts");
  }
  let previous = -1;
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2 ||
        !boundedInteger(edge[0], 0, vertices - 1) || !boundedInteger(edge[1], edge[0] + 1, vertices - 1)) {
      throw new Error("Expected a pair of distinct vertices in increasing order");
    }
    const ordinal = edge[0] * vertices + edge[1];
    if (ordinal <= previous) throw new Error("Expected unique edges in lexicographic order");
    previous = ordinal;
  }
}

export function coloringDimacs(query) {
  validateGraph(query);
  const { vertices, edges, colors } = query;
  const rows = [`p cnf ${vertices * colors} ${vertices + edges.length * colors}`];
  for (let vertex = 0; vertex < vertices; vertex++) {
    const choices = Array.from({ length: colors }, (_, i) => vertex * colors + i + 1);
    rows.push([...choices, 0].join(" "));
  }
  for (const [left, right] of edges) {
    for (let c = 1; c <= colors; c++) rows.push(`${-(left * colors + c)} ${-(right * colors + c)} 0`);
  }
  return rows.join("\n") + "\n";
}

function witnessMatches({ vertices, edges }, colors, witness) {
  return Array.isArray(witness) && witness.length === vertices &&
    Array.from(witness).every(color => boundedInteger(color, 0, colors - 1)) &&
    edges.every(([left, right]) => witness[left] !== witness[right]);
}

export function checkColoring(query, witness) {
  validateGraph(query);
  return witnessMatches(query, query.colors, witness);
}

const list = values => `[${values.join(", ")}]`;
const model = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");

export function prepareColoringProof(query, dimacs, lrat) {
  const { vertices, edges, colors, upperWitness } = query;
  validateGraph(query);
  if (parseDimacs(dimacs).variableCount !== vertices * colors) {
    throw new Error("DIMACS variable count differs from the graph and palette size");
  }
  if (!witnessMatches(query, colors + 1, upperWitness)) {
    throw new Error("Expected a proper coloring with one more color");
  }
  const { formula, proof } = rupTerms(dimacs, lrat);
  const common = `${rupModelSource().replaceAll("\r\n", "\n")}
${model("../docs/examples/lean-sorting-network/TraceVar.lean")}
${model("../docs/examples/lean-graph-coloring/ColoringCNF.lean")}
open TruthHarness.Rup TruthHarness.Coloring

set_option Elab.async false
set_option maxRecDepth 32768

def claimedEdges : List (Edge ${vertices}) := ${list(edges.map(([u, v]) => `(${u}, ${v})`))}
def originalClauses : Formula := ${formula}
`;
  const claim = `theorem chromatic_exact : originalClauses = encoding claimedEdges ${colors} ∧
    ¬Colorable claimedEdges ${colors} ∧ Colorable claimedEdges ${colors + 1} := by
`;
  const definitions = `def claimedSteps : List Step := ${proof}
def witnessColors : List (Fin ${colors + 1}) := ${list(upperWitness)}
def upperColor (v : Fin ${vertices}) : Fin ${colors + 1} :=
  witnessColors[v.val]'(by exact v.isLt)

`;
  return {
    theorem: "chromatic_exact",
    challenge: common + claim + "  sorry\n",
    solution: common + definitions + claim +
      `  have binding : originalClauses = encoding claimedEdges ${colors} := by decide +kernel
  have unsat : Formula.Unsat originalClauses := check_sound (proof := claimedSteps) (by decide +kernel)
  have valid : properCheck claimedEdges upperColor = true := by decide +kernel
  exact ⟨binding, no_coloring (binding ▸ unsat), ⟨upperColor, properCheck_sound valid⟩⟩
`,
    dimacsSha256: sha256(dimacs),
    lratSha256: sha256(lrat)
  };
}
