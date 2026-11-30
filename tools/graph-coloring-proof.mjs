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

function* orderedTriangles(vertices, edges) {
  const forward = Array.from({ length: vertices }, () => new Set());
  for (const [u, v] of edges) forward[u].add(v);
  for (const [u, v] of edges) {
    for (const w of forward[v]) if (forward[u].has(w)) yield [u, v, w];
  }
}

export function normalizedColoringDimacs(query) {
  const { vertices, edges, colors } = query;
  if (colors !== 4) throw new Error("Triangle anchoring uses a four-color palette");
  const base = coloringDimacs(query);
  const anchor = orderedTriangles(vertices, edges).next().value;
  if (!anchor) throw new Error("Palette anchoring requires a triangle");
  const added = [];
  for (let v = 0; v < vertices; v++) {
    for (let a = 1; a <= colors; a++) {
      for (let b = a + 1; b <= colors; b++) added.push(`${-(v * colors + a)} ${-(v * colors + b)} 0`);
    }
  }
  for (const [i, v] of anchor.entries()) added.push(`${v * colors + i + 1} 0`);
  const total = vertices + edges.length * colors + added.length;
  const body = base.slice(base.indexOf("\n") + 1);
  return { anchor, dimacs: `p cnf ${vertices * colors} ${total}\n${body}${added.join("\n")}\n` };
}

export function triangleColoringDimacs(query) {
  const { vertices, edges, colors } = query;
  const base = normalizedColoringDimacs(query);
  const { variableCount, formula } = parseDimacs(base.dimacs);
  const triangles = [...orderedTriangles(vertices, edges)];
  for (const triangle of triangles) {
    for (let a = 1; a <= colors; a++) {
      for (let b = a + 1; b <= colors; b++) formula.push(triangle.flatMap(v => [v * colors + a, v * colors + b]));
    }
  }
  const dimacs = `p cnf ${variableCount} ${formula.length}\n` +
    formula.map(clause => clause.join(" ") + " 0\n").join("");
  return { anchor: base.anchor, triangles, dimacs };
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

export function completePartialColoring(query, partial) {
  validateGraph(query);
  const { vertices, edges, colors } = query;
  if (!Array.isArray(partial) || partial.length !== vertices) return null;
  const witness = Array.from(partial);
  if (!witness.every(color => boundedInteger(color, -1, colors - 1))) return null;
  const missing = witness.flatMap((color, vertex) => color === -1 ? [vertex] : []);
  if (missing.length > 4) throw new Error("Expected at most four uncolored vertices");
  const neighbors = Array.from({ length: vertices }, () => []);
  for (const [u, v] of edges) {
    if (witness[u] !== -1 && witness[u] === witness[v]) return null;
    neighbors[u].push(v);
    neighbors[v].push(u);
  }

  const palette = Array.from({ length: colors }, (_, color) => color);
  function extend(remaining) {
    if (remaining.length === 0) return true;
    const domains = remaining.map(vertex => {
      const excluded = new Set(neighbors[vertex].map(other => witness[other]));
      return { vertex, available: palette.filter(color => !excluded.has(color)) };
    });
    domains.sort((a, b) => a.available.length - b.available.length || a.vertex - b.vertex);
    const [{ vertex, available }] = domains;
    const later = remaining.filter(other => other !== vertex);
    for (const color of available) {
      witness[vertex] = color;
      if (extend(later)) return true;
    }
    witness[vertex] = -1;
    return false;
  }
  return extend(missing) && witnessMatches(query, colors, witness) ? witness : null;
}

export function completeColorNeighborhood(query, partial, nodeLimit, radius = 1) {
  validateGraph(query);
  const { vertices, edges, colors } = query;
  if (colors !== 4 || !boundedInteger(nodeLimit, 1, Number.MAX_SAFE_INTEGER) ||
      !boundedInteger(radius, 1, Number.MAX_SAFE_INTEGER)) {
    throw new Error("Expected four colors, a positive search node limit, and a positive radius");
  }
  if (!Array.isArray(partial) || partial.length !== vertices) return null;
  const witness = Array.from(partial);
  if (!witness.every(color => boundedInteger(color, -1, colors - 1))) return null;
  let released = new Set(witness.flatMap((color, vertex) => color === -1 ? [vertex] : []));
  for (let distance = 0; distance < radius; distance++) {
    const next = new Set(released);
    for (const [u, v] of edges) {
      if (released.has(u)) next.add(v);
      if (released.has(v)) next.add(u);
    }
    if (next.size === released.size) break;
    released = next;
  }
  const free = [...released].sort((a, b) => a - b);
  const index = new Map(free.map((vertex, i) => [vertex, i]));
  const adjacent = free.map(() => []);
  const domains = new Uint8Array(free.length).fill(15);
  for (const [u, v] of edges) {
    const a = index.get(u);
    const b = index.get(v);
    if (a !== undefined && b !== undefined) {
      adjacent[a].push(b);
      adjacent[b].push(a);
    } else if (a !== undefined) domains[a] &= ~(1 << witness[v]);
    else if (b !== undefined) domains[b] &= ~(1 << witness[u]);
    else if (witness[u] === witness[v]) return null;
  }

  const singleton = mask => mask !== 0 && (mask & (mask - 1)) === 0;
  const bits = [1, 2, 4, 8];
  let nodes = 0;
  function search(current) {
    if (nodes >= nodeLimit || current.includes(0)) return null;
    nodes++;
    const queue = [];
    for (const [i, mask] of current.entries()) if (singleton(mask)) queue.push(i);
    for (let next = 0; next < queue.length; next++) {
      const from = queue[next];
      for (const to of adjacent[from]) {
        if (!(current[from] & current[to])) continue;
        current[to] &= ~current[from];
        if (current[to] === 0) return null;
        if (singleton(current[to])) queue.push(to);
      }
    }
    let best;
    for (const [i, mask] of current.entries()) {
      if (singleton(mask)) continue;
      const choices = bits.filter(bit => (mask & bit) !== 0);
      if (!best || choices.length < best.choices.length) best = { i, choices };
    }
    if (!best) return current;
    for (const bit of best.choices) {
      const child = current.slice();
      child[best.i] = bit;
      const found = search(child);
      if (found) return found;
    }
    return null;
  }
  const found = search(domains);
  if (!found) return null;
  for (const [i, vertex] of free.entries()) witness[vertex] = bits.indexOf(found[i]);
  return witnessMatches(query, colors, witness) ? { witness, nodes, neighborhoodVertices: free.length } : null;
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
