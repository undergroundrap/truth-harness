import { readFileSync } from "node:fs";
import { compileBatchedRup } from "./rup-batch-proof.mjs";
import { rupTerms, sha256 } from "./rup-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";

const models = ["Rup", "Network", "OneStep", "TraceVar", "TraceStep", "GateCnf", "TraceCNF"];
const read = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");
const list = values => `[${values.join(", ")}]`;

export function prepareRawSortingProof(query, dimacs, lrat, encoding = "frame", checker = "list") {
  validateSatQuery(query);
  if (!["full", "frame", "final", "normalized"].includes(encoding)) {
    throw new Error("Unknown sorting-network SAT encoding");
  }
  if (checker !== "list" && checker !== "batch") throw new Error("Unknown RUP checker");
  const { wires, prefix, slots, tests = [] } = query;
  const width = Math.ceil(Math.log2(1 + wires * (wires - 1) / 2));
  const args = `claimedPrefix ${slots} binaryTests${encoding === "full" ? "" : ` ${width}`}`;
  const family = { full: "trace", frame: "sparse", final: "final", normalized: "normalized" }[encoding];
  const formulaRef = `${family}Formula ${args}`;
  const boundRef = `${family}_bound ${args}`;
  let sources = models;
  if (encoding === "frame") sources = [...sources, "SparseNumbering", "SparseCNF"];
  if (encoding === "final") {
    sources = [...models.slice(0, 3), "PackedConstruction", ...models.slice(3),
      "SparseNumbering", "SparseCNF", "EndGame", "EndGameCNF"];
  }
  if (encoding === "normalized") {
    sources = [...sources, "SparseNumbering", "PackedConstruction", "SparseCNF",
      "EndGame", "Normalization", "NormalizedCNF"];
  }
  const variables = `def claimedPrefix : Network ${wires} := ${list(prefix.map(([i, j]) => `⟨${i}, ${j}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
`;
  const claim = `theorem bounded_tail : claimedFormula = ${formulaRef} ∧
    (∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by
`;
  const result = { theorem: "bounded_tail", dimacsSha256: sha256(dimacs), lratSha256: sha256(lrat) };
  if (checker === "batch") {
    const { formulaSource, proofSource, ...work } = compileBatchedRup(dimacs, lrat);
    const common = `${[...sources, "RupIndexed", "RupBatch"].map(read).join("\n\n")}

open TruthHarness.Rup TruthHarness.Sorting TruthHarness.Sorting.Trace
set_option Elab.async false
set_option maxRecDepth 32768

${variables}${formulaSource}`;
    return {
      ...result, challenge: common + claim + "  sorry\n", work,
      solution: `${common}${proofSource}${claim}  have matchFormula : claimedFormula = ${formulaRef} := by decide +kernel
  exact ⟨matchFormula, ${boundRef} (matchFormula ▸ rawUnsat)⟩
`
    };
  }

  const { formula, proof } = rupTerms(dimacs, lrat);
  const common = `${sources.map(read).join("\n\n")}

open TruthHarness.Rup TruthHarness.Sorting TruthHarness.Sorting.Trace

`;
  const data = `${variables}def claimedFormula : Formula := ${formula}\n\n`;
  const statement = encoding === "frame" || encoding === "full" ?
    `${common}${data}set_option maxRecDepth 32768 in\n${claim}` :
    `${common}set_option Elab.async false\nset_option maxRecDepth 32768\n\n${data}${claim}`;
  return {
    ...result, challenge: `${statement}  sorry\n`,
    solution: `${statement}  have same : claimedFormula = ${formulaRef} := by decide +kernel
  have unsat : Formula.Unsat claimedFormula := check_sound (proof := ${proof}) (by decide +kernel)
  exact ⟨same, ${boundRef} (same ▸ unsat)⟩
`
  };
}