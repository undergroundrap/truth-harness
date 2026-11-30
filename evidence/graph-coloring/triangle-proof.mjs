import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { triangleColoringDimacs } from "../../tools/graph-coloring-proof.mjs";
import { parseDimacs, sha256 } from "../../tools/rup-proof.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const model = [
  "../../docs/examples/lean-sorting-network/Rup.lean",
  "../../docs/examples/lean-sorting-network/TraceVar.lean",
  "../../docs/examples/lean-graph-coloring/ColoringCNF.lean",
  "../../docs/examples/lean-graph-coloring/ColoringNormalization.lean",
  "../../docs/examples/lean-graph-coloring/TriangleColors.lean"
].map(read).join("\n\n");
const plan = read("./plan.json");
assert.equal(sha256(plan), "74e7d8ddf28fb90b5f498fe92de145bbd2c68605a1e210aeb979a7a26b26f49f");
const graph = JSON.parse(plan).cases.find(entry => entry.key === "graph-coloring/moser-spindle");
const { anchor, triangles, dimacs } = triangleColoringDimacs({ ...graph, colors: 4 });
const { formula } = parseDimacs(dimacs);
const list = items => `[${items.join(", ")}]`;
const clauses = list(formula.map(row => list(row.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`))));
const preamble = `${model}
open TruthHarness.Rup TruthHarness.Coloring
set_option Elab.async false
set_option maxRecDepth 32768

def sampleEdges : List (Edge ${graph.vertices}) := ${list(graph.edges.map(([a, b]) => `(${a}, ${b})`))}
def sampleTriangles : List (Triangle ${graph.vertices}) := ${list(triangles.map(([a, b, c]) => `(${a}, ${b}, ${c})`))}
def importedRows : Formula := ${clauses}
`;
const claim = `
theorem triangle_clauses {vertices : Nat} (edges : List (Edge vertices))
    (a b c : Fin vertices) (ab : Adjacent edges a b) (ac : Adjacent edges a c)
    (bc : Adjacent edges b c) (triangles : List (Triangle vertices))
    (actual : ∀ t ∈ triangles, RealTriangle edges t) :
    importedRows = triangleEncoding sampleEdges ${anchor.join(" ")} sampleTriangles ∧
      (∀ t ∈ sampleTriangles, RealTriangle sampleEdges t) ∧
      ((∃ data : Nat → Bool, Formula.Holds data (triangleEncoding edges a b c triangles)) ↔ Colorable edges 4) := by
`;
const solution = preamble + claim + `  refine ⟨by decide +kernel, ?_, triangleEncoding_satisfiable_iff edges a b c ab ac bc triangles actual⟩
  intro t member
  simp [sampleTriangles] at member
  rcases member with ${triangles.map(() => "rfl").join(" | ")} <;>
    simp [RealTriangle, Adjacent, sampleEdges]
`;
const challenge = preamble + claim + "  sorry\n";
const control = preamble + claim.replace("    (actual : ∀ t ∈ triangles, RealTriangle edges t) :",
  "    :") + "  sorry\n";
assert.notEqual(control, challenge);
const [output] = process.argv.slice(2);
assert.ok(output);
for (const [name, text] of Object.entries({ "solution.lean": solution, "challenge.lean": challenge,
  "badChallenge.lean": control, "query.cnf": dimacs })) {
  writeFileSync(join(output, name), text, { flag: "wx" });
}
console.log(JSON.stringify({ triangleCount: triangles.length, clauses: formula.length, dimacsSha256: sha256(dimacs) }));
