import { readFileSync } from "node:fs";
import { rupTerms, sha256 } from "./rup-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";

const models = ["Rup", "Network", "OneStep", "TraceVar", "TraceStep", "GateCnf", "TraceCNF"];
const read = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");
const list = values => `[${values.join(", ")}]`;

export function prepareRawSortingProof(query, dimacs, lrat, encoding = "frame") {
  validateSatQuery(query);
  if (encoding !== "frame" && encoding !== "full") throw new Error("Unknown sorting-network SAT encoding");
  const { wires, prefix, slots, tests = [] } = query;
  const frame = encoding === "frame";
  const width = Math.ceil(Math.log2(1 + wires * (wires - 1) / 2));
  const formulaRef = frame ? `sparseFormula claimedPrefix ${slots} binaryTests ${width}` :
    `traceFormula claimedPrefix ${slots} binaryTests`;
  const boundRef = frame ? `sparse_bound claimedPrefix ${slots} binaryTests ${width}` :
    `trace_bound claimedPrefix ${slots} binaryTests`;
  const sources = frame ? [...models, "SparseNumbering", "SparseCNF"] : models;
  const { formula, proof } = rupTerms(dimacs, lrat);
  const statement = `${sources.map(read).join("\n\n")}

open TruthHarness.Rup TruthHarness.Sorting TruthHarness.Sorting.Trace

def claimedPrefix : Network ${wires} := ${list(prefix.map(([i, j]) => `⟨${i}, ${j}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
def claimedFormula : Formula := ${formula}

set_option maxRecDepth 32768 in
theorem bounded_tail : claimedFormula = ${formulaRef} ∧
    (∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by
`;
  const challenge = `${statement}  sorry\n`;
  const solution = `${statement}  have same : claimedFormula = ${formulaRef} := by decide +kernel
  have unsat : Formula.Unsat claimedFormula := check_sound (proof := ${proof}) (by decide +kernel)
  exact ⟨same, ${boundRef} (same ▸ unsat)⟩
`;
  return { theorem: "bounded_tail", challenge, solution, dimacsSha256: sha256(dimacs), lratSha256: sha256(lrat) };
}
