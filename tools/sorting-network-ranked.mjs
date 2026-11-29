import { readFileSync } from "node:fs";

const models = ["Rup", "Network", "OneStep", "Reachability", "RankedTrace"];
const read = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");
const list = values => `[${values.join(", ")}]`;
const entry = node => `⟨${list(node.state)}, ${node.bound}⟩`;

export function prepareRankedProof({ wires, prefix, slots, tests }, table, { raiseStart = false } = {}) {
  const radix = 1n << BigInt(wires);
  const key = state => state.reduce((acc, code) => acc * radix + BigInt(code), 0n);
  const firstReach = new Map();
  for (const [depth, layer] of [table.start, ...table.levels].entries()) {
    for (const state of layer) {
      const code = key(state);
      if (!firstReach.has(code)) firstReach.set(code, { state, code, bound: slots + 1 - depth });
    }
  }
  if (raiseStart) firstReach.get(key(table.start[0])).bound++;
  const ordered = [...firstReach.values()].sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  const claimSlots = slots + Number(raiseStart);
  const definitions = [];
  const checks = [];

  function inlineTree(nodes) {
    if (nodes.length === 0) return ".empty";
    const m = Math.floor(nodes.length / 2);
    const center = nodes[m];
    return `.branch ${center.code} ${entry(center)} (${inlineTree(nodes.slice(0, m))}) (${inlineTree(nodes.slice(m + 1))})`;
  }

  function namedTree(nodes, name) {
    if (nodes.length <= 8) {
      definitions.push(`def ${name} : Index := ${inlineTree(nodes)}`);
      checks.push(`private theorem check_${name} : checkNodes ${wires} certificate ${name} = true := by decide +kernel`);
      return;
    }
    const m = Math.floor(nodes.length / 2);
    const center = nodes[m];
    const low = `${name}L`, high = `${name}H`;
    namedTree(nodes.slice(0, m), low);
    namedTree(nodes.slice(m + 1), high);
    definitions.push(`def ${name} : Index := .branch ${center.code} ${entry(center)} ${low} ${high}`);
    checks.push(`private theorem entry_${name} : checkEntry ${wires} certificate ${entry(center)} = true := by decide +kernel
private theorem check_${name} : checkNodes ${wires} certificate ${name} = true := by
  simp only [${name}, checkNodes, entry_${name}, check_${low}, check_${high}, Bool.true_and]`);
  }

  namedTree(ordered, "root");
  const common = `${models.map(read).join("\n\n")}

open TruthHarness.Sorting TruthHarness.Sorting.Compact TruthHarness.Sorting.Ranked

set_option Elab.async false
set_option maxRecDepth 32768

def claimedPrefix : Network ${wires} := ${list(prefix.map(([a, b]) => `⟨${a}, ${b}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
${definitions.join("\n")}
def certificate : Index := root
def initial : State := binaryTests.map (runWords claimedPrefix)

`;
  const statement = `theorem ranked_bound :
    checkNodes ${wires} certificate certificate = true ∧
    (∀ tail : Network ${wires}, tail.length ≤ ${claimSlots} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by
`;
  const challenge = `${common}${statement}  sorry\n`;
  const solution = `${common}${checks.join("\n\n")}

private theorem start : certificate.find initial (key ${wires} initial) = some ${claimSlots + 1} := by decide +kernel

${statement}  refine ⟨check_root, fun tail hlen => suffix_bound claimedPrefix binaryTests certificate ${claimSlots + 1} check_root start tail ?_⟩
  exact Nat.lt_succ_of_le hlen
`;
  return { theorem: "ranked_bound", challenge, solution, entries: ordered.length };
}