import { readFileSync } from "node:fs";
import { validateNetwork } from "./sorting-network-proof.mjs";

const models = ["Rup", "Network", "OneStep", "PackedConstruction"];

export function prepareConstructionProof(wires, network) {
  validateNetwork(wires, network);
  const model = models.map(name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
    .replaceAll("\r\n", "\n")).join("\n\n");
  const comparators = network.map(([i, j]) => `⟨${i}, ${j}, by decide⟩`).join(", ");
  const common = `${model}
open TruthHarness.Sorting TruthHarness.Sorting.Packed

def claimedNetwork : Network ${wires} := [${comparators}]
set_option maxRecDepth 32768 in
theorem published_network_sorts : Sorts Nat.le claimedNetwork := by
`;
  return {
    theorem: "published_network_sorts",
    challenge: common + "  sorry\n",
    solution: common + "  apply construction\n  apply orderedMasks_of_check\n  decide +kernel\n"
  };
}
