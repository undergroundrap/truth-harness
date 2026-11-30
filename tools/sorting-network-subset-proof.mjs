import { readFileSync } from "node:fs";
import { allActions } from "./sorting-network-proof.mjs";
import { compareWord } from "./sorting-network-output-set-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";

const list = values => `[${values.join(", ")}]`;
const modelSource = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url),
  "utf8").replaceAll("\r\n", "\n");
const inverted = (word, [low, high]) => (word & (1 << low)) !== 0 && (word & (1 << high)) === 0;
export const isSubset = (small, large) => small.every(word => large.includes(word));

export function prepareSubsetSortingProof(query, levels, { badReference = false } = {}) {
  validateSatQuery(query);
  const { wires, prefix, slots, tests } = query;
  if (!Array.isArray(levels) || levels.length !== slots + 1 || levels[0].length !== 1) {
    throw new Error("Expected a complete layered certificate with one initial state");
  }
  const actions = allActions(wires);
  let references = 0;
  const tables = levels.map((layer, stage) => layer.map((state, index) => {
    const refs = [];
    if (stage < slots) {
      for (const action of actions) {
        if (action && !state.some(word => inverted(word, action))) continue;
        const next = action ? state.map(word => compareWord(word, action)) : state;
        const witness = levels[stage + 1].findIndex(small => isSubset(small, next));
        if (witness < 0) throw new Error(`No successor witness at layer ${stage}, row ${index}`);
        refs.push(witness);
      }
    }
    references += refs.length;
    return { index, state, refs };
  }));

  if (badReference) tables[0][0].refs[0] = levels[1].length;
  const definitions = [];
  const checks = [];
  const rowTerm = row => `⟨${list(row.state)}, ${list(row.refs)}⟩`;
  function tree(rows, name, next) {
    if (rows.length === 0) return ".empty";
    const middle = Math.floor(rows.length / 2);
    const row = rows[middle];
    const low = rows.slice(0, middle);
    const high = rows.slice(middle + 1);
    if (!name) return `.node ${row.index} ${rowTerm(row)} (${tree(low)}) (${tree(high)})`;
    if (rows.length <= 8) {
      definitions.push(`def ${name} : Table := ${tree(rows)}`);
      if (next) checks.push(`private theorem checked_${name} : tabCheck ${wires} ${next} ${name} = true := by decide +kernel`);
    } else {
      const left = tree(low, name + "L", next);
      const right = tree(high, name + "H", next);
      definitions.push(`def ${name} : Table := .node ${row.index} ${rowTerm(row)} ${left} ${right}`);
      if (next) checks.push(`private theorem checked_row_${name} : rowCheck ${wires} ${next} ${rowTerm(row)} = true := by decide +kernel
private theorem checked_${name} : tabCheck ${wires} ${next} ${name} = true := by
  simp only [${name}, tabCheck, checked_row_${name}, checked_${left}, checked_${right}, Bool.true_and]`);
    }
    return name;
  }
  for (const [i, rows] of tables.entries()) tree(rows, "layer" + i, i < slots ? "layer" + (i + 1) : undefined);
  const model = ["Rup", "Network", "OneStep", "Reachability", "SubsetReachability"].map(modelSource).join("\n\n");
  const common = `${model}

open TruthHarness.Sorting TruthHarness.Sorting.Compact TruthHarness.Sorting.SubsetReachability
set_option Elab.async false
set_option maxRecDepth 32768

def claimedPrefix : Network ${wires} := ${list(prefix.map(([a, b]) => `⟨${a}, ${b}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
def initial : State := ${list(levels[0][0])}
${definitions.join("\n")}
def levels : List Table := ${list(tables.slice(1).map((_, i) => "layer" + (i + 1)))}
`;
  const statement = `theorem subset_bound :
    (∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by\n`;
  const solution = `${common}
${checks.join("\n\n")}
private theorem initial_lookup : layer0.atKey 0 = some initial := by decide +kernel
private theorem initial_members : contained initial (binaryTests.map (runWords claimedPrefix)) = true := by decide +kernel
private theorem closed : chainCheck ${wires} layer0 levels = true := by
  simp only [levels, chainCheck, Bool.true_and, ${tables.slice(0, -1).map((_, i) => "checked_layer" + i).join(", ")}]
private theorem unpassable : (endTable layer0 levels).states.all (fun state => !passingState ${wires} state) = true := by
  decide +kernel

${statement}  intro tail within
  have init : ∃ state ∈ layer0.states, SubsetReachability.Subset state (binaryTests.map (runWords claimedPrefix)) :=
    ⟨initial, Table.lookup_mem initial_lookup, contained_sound initial_members⟩
  exact SubsetReachability.lower_bound claimedPrefix binaryTests layer0 levels init closed unpassable tail within
`;
  return { theorem: "subset_bound", challenge: common + "\n" + statement + "  sorry\n", solution,
    references, layerSizes: levels.map(layer => layer.length) };
}