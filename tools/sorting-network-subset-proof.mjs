import { readFileSync } from "node:fs";
import { allActions } from "./sorting-network-proof.mjs";
import { compareWord } from "./sorting-network-output-set-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";

const list = values => `[${values.join(", ")}]`;
const modelSource = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url),
  "utf8").replaceAll("\r\n", "\n");
const inverted = (word, [low, high]) => (word & (1 << low)) !== 0 && (word & (1 << high)) === 0;
export const isSubset = (small, large) => small.every(word => large.includes(word));

export const subsetOpenings = `
open TruthHarness.Sorting TruthHarness.Sorting.Compact TruthHarness.Sorting.SubsetReachability
set_option Elab.async false
set_option maxRecDepth 32768

`;

function rowTables(query, levels, badReference) {
  validateSatQuery(query);
  const { wires, slots } = query;
  if (!Array.isArray(levels) || levels.length !== slots + 1 || levels[0].length !== 1) {
    throw new Error("Expected a complete layered certificate with one initial state");
  }
  const actions = allActions(wires);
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
    return { index, state, refs };
  }));
  if (badReference) tables[0][0].refs[0] = levels[1].length;
  return tables;
}

function renderTable(rows, name, wires, next) {
  const rowTerm = row => `⟨${list(row.state)}, ${list(row.refs)}⟩`;
  function unnamed(items) {
    if (items.length === 0) return ".empty";
    const middle = Math.floor(items.length / 2);
    const row = items[middle];
    return `.node ${row.index} ${rowTerm(row)} (${unnamed(items.slice(0, middle))}) (${unnamed(items.slice(middle + 1))})`;
  }
  const count = rows.length;
  if (!count) {
    return { name, count, declarations: [`def ${name} : Table := .empty`],
      checks: next ? [`private theorem checked_${name} : tabCheck ${wires} ${next} ${name} = true := by decide +kernel`] : [] };
  }
  if (count <= 8) {
    return { name, count, declarations: [`def ${name} : Table := ${unnamed(rows)}`],
      checks: next ? [`private theorem checked_${name} : tabCheck ${wires} ${next} ${name} = true := by decide +kernel`] : [] };
  }
  const middle = Math.floor(count / 2);
  const row = rows[middle];
  const left = renderTable(rows.slice(0, middle), name + "L", wires, next);
  const right = renderTable(rows.slice(middle + 1), name + "H", wires, next);
  const declaration = `def ${name} : Table := .node ${row.index} ${rowTerm(row)} ${left.name} ${right.name}`;
  const rootCheck = `private theorem checked_row_${name} : rowCheck ${wires} ${next} ${rowTerm(row)} = true := by decide +kernel`;
  const check = `${rootCheck}
private theorem checked_${name} : tabCheck ${wires} ${next} ${name} = true := by
  simp only [${name}, tabCheck, checked_row_${name}, checked_${left.name}, checked_${right.name}, Bool.true_and]`;
  return { name, count, rootCheck, left, right, declarations: [...left.declarations, ...right.declarations, declaration],
    checks: next ? [...left.checks, ...right.checks, check] : [] };
}

export function prepareSubsetProofParts(query, levels, { badReference = false } = {}) {
  const { wires, prefix, slots, tests } = query;
  const rows = rowTables(query, levels, badReference);
  const layers = rows.map((layer, i) => renderTable(layer, "layer" + i, wires, i < slots ? "layer" + (i + 1) : undefined));
  const model = ["Rup", "Network", "OneStep", "Reachability", "SubsetReachability"].map(modelSource).join("\n\n");
  const context = `${model}\n${subsetOpenings}def claimedPrefix : Network ${wires} := ${list(prefix.map(([a, b]) => `⟨${a}, ${b}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
def initial : State := ${list(levels[0][0])}
`;
  const levelList = `def levels : List Table := ${list(layers.slice(1).map(layer => layer.name))}\n`;
  const goal = `∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail)`;
  const initialChecks = `private theorem initial_lookup : layer0.atKey 0 = some initial := by decide +kernel
private theorem initial_members : contained initial (binaryTests.map (runWords claimedPrefix)) = true := by decide +kernel`;
  const terminalCheck = `private theorem unpassable : (endTable layer0 levels).states.all (fun state => !passingState ${wires} state) = true := by
  decide +kernel`;
  const application = `  have init : ∃ state ∈ layer0.states, SubsetReachability.Subset state (binaryTests.map (runWords claimedPrefix)) :=
    ⟨initial, Table.lookup_mem initial_lookup, contained_sound initial_members⟩
  exact SubsetReachability.lower_bound claimedPrefix binaryTests layer0 levels init closed unpassable tail within
`;
  const references = rows.flat().reduce((n, row) => n + row.refs.length, 0);
  return { wires, slots, context, goal, levelList, layers, rows, initialChecks, terminalCheck, application,
    references, layerSizes: levels.map(layer => layer.length) };
}

export function prepareSubsetSortingProof(query, levels, options = {}) {
  const { wires, context, goal, layers, levelList, initialChecks, terminalCheck, application, references, layerSizes } =
    prepareSubsetProofParts(query, levels, options);
  const definitions = layers.flatMap(layer => layer.declarations);
  const checks = layers.flatMap(layer => layer.checks);
  const common = `${context}${definitions.join("\n")}\n${levelList}`;
  const statement = `theorem subset_bound :\n    (${goal}) := by\n`;
  const solution = `${common}
${checks.join("\n\n")}
${initialChecks}
private theorem closed : chainCheck ${wires} layer0 levels = true := by
  simp only [levels, chainCheck, Bool.true_and, ${layers.slice(0, -1).map(layer => "checked_" + layer.name).join(", ")}]
${terminalCheck}

${statement}  intro tail within
${application}`;
  return { theorem: "subset_bound", challenge: common + "\n" + statement + "  sorry\n", solution, references, layerSizes };
}
