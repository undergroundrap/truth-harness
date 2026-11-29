import { readFileSync } from "node:fs";
import { allActions } from "./sorting-network-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";

export function compareWord(code, action) {
  const [low, high] = action;
  return (code & (1 << low)) && !(code & (1 << high)) ? code ^ ((1 << low) | (1 << high)) : code;
}

export function canonicalOutputs(words) {
  return [...new Set(words)].sort((a, b) => a - b);
}

const source = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url),
  "utf8").replaceAll("\r\n", "\n");
const list = values => `[${values.join(", ")}]`;

export function prepareOutputSetProof(query, { raiseStart = false } = {}) {
  validateSatQuery(query);
  const { wires, prefix, slots, tests, states } = query;
  if (!Number.isSafeInteger(states) || states < 1) throw new Error("Expected a frozen reachable-state count");
  const moves = allActions(wires).slice(1);
  const radix = 1n << BigInt(wires);
  const key = set => set.reduce((acc, value) => acc * radix + BigInt(value), 1n);
  const start = canonicalOutputs(tests.map(code => prefix.reduce(compareWord, code)));
  const begin = { state: start, key: key(start), rank: slots + 1 };
  const reached = new Map([[begin.key, begin]]);
  let layer = [begin];
  for (let depth = 1; depth <= slots; depth++) {
    const next = [];
    for (const at of layer) for (const action of moves) {
      const state = canonicalOutputs(at.state.map(code => compareWord(code, action)));
      const id = key(state);
      if (reached.has(id)) continue;
      if (reached.size === states) throw new Error("More states than the frozen count");
      const row = { state, key: id, rank: slots + 1 - depth };
      reached.set(id, row);
      next.push(row);
    }
    layer = next;
  }
  if (reached.size !== states) throw new Error("Proof state count disagrees with the frozen search");
  if (raiseStart) begin.rank++;
  const bound = slots + Number(raiseStart);
  const nodes = [...reached.values()].sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
  const term = node => `⟨${list(node.state)}, ${node.rank}⟩`;
  const definitions = [];
  const checks = [];

  function makeTree(rows, name) {
    if (rows.length === 0) return ".empty";
    const mid = Math.floor(rows.length / 2);
    const node = rows[mid];
    const lower = rows.slice(0, mid);
    const higher = rows.slice(mid + 1);
    if (!name) return `.branch ${node.key} ${term(node)} (${makeTree(lower)}) (${makeTree(higher)})`;
    if (rows.length <= 8) {
      definitions.push(`def ${name} : Index State := ${makeTree(rows)}`);
      checks.push(`private theorem nf_${name} : checkNodes sortModel index ${name} = true := by decide +kernel`);
    } else {
      const left = makeTree(lower, name + "L");
      const right = makeTree(higher, name + "H");
      definitions.push(`def ${name} : Index State := .branch ${node.key} ${term(node)} ${left} ${right}`);
      checks.push(`private theorem row_${name} : checkEntry sortModel index ${term(node)} = true := by decide +kernel
private theorem nf_${name} : checkNodes sortModel index ${name} = true := by
  simp only [${name}, checkNodes, row_${name}, nf_${name}L, nf_${name}H, Bool.true_and]`);
    }
    return name;
  }

  makeTree(nodes, "root");
  const models = ["Rup", "Network", "OneStep", "Reachability", "RankCertificate", "OutputSet"].map(source).join("\n\n");
  const common = `${models}

open TruthHarness.Rank TruthHarness.Sorting TruthHarness.Sorting.Compact TruthHarness.Sorting.OutputSet
set_option Elab.async false
set_option maxRecDepth 32768

def claimedPrefix : Network ${wires} := ${list(prefix.map(([a, b]) => `⟨${a}, ${b}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
def sortModel := model ${wires}
${definitions.join("\n")}
def index : Index State := root
def firstState : State := canonical (binaryTests.map (runWords claimedPrefix))
`;
  const proposition = `theorem output_set_bound :
    (∀ tail : Network ${wires}, tail.length ≤ ${bound} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by\n`;
  const solution = `${common}
${checks.join("\n\n")}
private theorem init : index.find firstState (sortModel.key firstState) = some ${bound + 1} := by decide +kernel

${proposition}  intro tail length
  exact certified_bound claimedPrefix binaryTests index ${bound + 1} nf_root init tail (Nat.lt_succ_of_le length)
`;
  return { theorem: "output_set_bound", challenge: common + "\n" + proposition + "  sorry\n", solution, states };
}