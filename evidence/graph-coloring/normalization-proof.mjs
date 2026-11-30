import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { normalizedColoringDimacs } from "../../tools/graph-coloring-proof.mjs";
import { parseDimacs, sha256 } from "../../tools/rup-proof.mjs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const model = [
  "../../docs/examples/lean-sorting-network/Rup.lean",
  "../../docs/examples/lean-sorting-network/TraceVar.lean",
  "../../docs/examples/lean-graph-coloring/ColoringCNF.lean",
  "../../docs/examples/lean-graph-coloring/ColoringNormalization.lean"
].map(source).join("\n\n");

const frozen = source("./plan.json");
assert.equal(sha256(frozen), "74e7d8ddf28fb90b5f498fe92de145bbd2c68605a1e210aeb979a7a26b26f49f");
const graph = JSON.parse(frozen).cases.find(entry => entry.key === "graph-coloring/moser-spindle");
const { anchor, dimacs } = normalizedColoringDimacs({ ...graph, colors: 4 });
const { formula } = parseDimacs(dimacs);
const list = items => `[${items.join(", ")}]`;
const clauses = list(formula.map(row => list(row.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`))));

const example = `
open TruthHarness.Rup TruthHarness.Coloring
set_option Elab.async false
set_option maxRecDepth 32768

def sampleEdges : List (Edge ${graph.vertices}) := ${list(graph.edges.map(([u, v]) => `(${u}, ${v})`))}
def importedRows : Formula := ${clauses}
`;
const claim = `
theorem graph_normalization {vertices : Nat} (edges : List (Edge vertices))
    (a b c : Fin vertices) (ab : Adjacent edges a b) (ac : Adjacent edges a c)
    (bc : Adjacent edges b c) :
    importedRows = normalizedEncoding sampleEdges ${anchor.join(" ")} ∧
      ((∃ data : Nat → Bool, Formula.Holds data (normalizedEncoding edges a b c)) ↔ Colorable edges 4) := by
`;
const prefix = model + example;
const challenge = prefix + claim + "  sorry\n";
const solution = prefix + claim +
  "  exact ⟨by decide +kernel, normalized_satisfiable_iff edges a b c ab ac bc⟩\n";
const control = prefix + claim.replace(" (ac : Adjacent edges a c)", "") + "  sorry\n";
assert.notEqual(control, challenge);
const [output] = process.argv.slice(2);
assert.ok(output);
for (const [file, contents] of Object.entries({ "query.cnf": dimacs, "challenge.lean": challenge,
  "solution.lean": solution, "badChallenge.lean": control })) {
  writeFileSync(join(output, file), contents, { flag: "wx" });
}
