import { readFileSync } from "node:fs";
import { allActions, validateNetwork } from "./sorting-network-proof.mjs";
import { rupTerms, sha256 } from "./rup-proof.mjs";

function validateQuery({ wires, prefix, slots, tests }) {
  validateNetwork(wires, prefix);
  if (!Number.isInteger(slots) || slots < 0 || prefix.length + slots > 512 || !Array.isArray(tests) ||
      Array.from(tests).some(code => !Number.isInteger(code) || code < 0 || code >= 2 ** wires) ||
      new Set(tests).size !== tests.length) throw new Error("Invalid fixed-prefix reachability query");
}

function advance(code, comparator) {
  if (comparator === null) return code;
  const [i, j] = comparator;
  return ((code >> i) & 1) > ((code >> j) & 1) ? code ^ ((1 << i) | (1 << j)) : code;
}

export function reachStates(query, maxTransitions = 1_000_000) {
  validateQuery(query);
  if (!Number.isSafeInteger(maxTransitions) || maxTransitions < 0) throw new Error("Invalid transition budget");
  const { wires, prefix, slots, tests } = query;
  const actions = allActions(wires);
  const start = [tests.map(input => prefix.reduce(advance, input))];
  const levels = [];
  let current = start;
  let transitions = 0;
  for (let slot = 0; slot < slots; slot++) {
    if (transitions + current.length * actions.length > maxTransitions) throw new Error("Reachability transition budget exhausted");
    const next = new Map();
    for (const codes of current) {
      for (const action of actions) {
        const output = codes.map(code => advance(code, action));
        next.set(output.join(","), output);
        transitions++;
      }
    }
    current = [...next.values()];
    levels.push(current);
  }
  return { start, levels, transitions };
}

function validateTable(query, table) {
  const { wires, slots, tests } = query;
  const { start, levels } = table;
  if (!Array.isArray(start) || start.length !== 1 || !Array.isArray(levels) || levels.length !== slots) {
    throw new Error("Reachability table does not have the expected layers");
  }
  for (const layer of [start, ...levels]) {
    if (!Array.isArray(layer)) throw new Error("Invalid reachability layer");
    for (const row of layer) {
      if (!Array.isArray(row) || row.length !== tests.length || Array.from(row).some(code =>
        !Number.isInteger(code) || code < 0 || code >= 2 ** wires)) throw new Error("Invalid reachable-state tuple");
    }
  }
}

export function encodeTerminalChoices(query, table) {
  validateQuery(query);
  validateTable(query, table);
  const states = table.levels.at(-1) ?? table.start;
  const passing = code => {
    for (let i = 1; i < query.wires; i++) if (((code >> (i - 1)) & 1) > ((code >> i) & 1)) return false;
    return true;
  };
  const clauses = [states.map((_, i) => i + 1), ...states.flatMap((row, i) => row.every(passing) ? [] : [[-i - 1]])];
  return `p cnf ${states.length} ${clauses.length}\n${clauses.map(c => `${c.join(" ")} 0\n`).join("")}`;
}

const list = values => `[${values.join(", ")}]`;
const models = ["Rup", "Network", "OneStep", "Reachability"];
const source = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");

export function prepareReachabilityProof(query, table, dimacs, lrat) {
  if (encodeTerminalChoices(query, table) !== dimacs) throw new Error("The DIMACS bytes do not match the terminal-state table");
  const { wires, prefix, slots, tests } = query;
  const terms = rupTerms(dimacs, lrat);
  const chunkSize = 8;
  const definitions = [];
  const perLayerProofs = [];
  const layers = [table.start, ...table.levels];
  for (let l = 0; l < layers.length; l++) {
    const names = [];
    for (let offset = 0; offset < layers[l].length; offset += chunkSize) {
      const chunkName = `layer${l}chunk${names.length}`;
      names.push(chunkName);
      definitions.push(`def ${chunkName} : Layer := ${list(layers[l].slice(offset, offset + chunkSize).map(list))}`);
    }
    definitions.push(`def layer${l} : Layer := ${names.join(" ++ ") || "[]"}`);
    if (l >= slots) continue;
    const checks = names.map((name, c) => `cover${l}chunk${c}`);
    names.forEach((name, c) => perLayerProofs.push(`private theorem ${checks[c]} :
    covered ${wires} ${name} layer${l + 1} = true := by decide +kernel`));
    const steps = names.length > 1 ? ["covered_append", "Bool.true_and", ...checks] : checks;
    perLayerProofs.push(`private theorem cover${l} : covered ${wires} layer${l} layer${l + 1} = true := by
  ${steps.length ? `simp only [layer${l}, ${steps.join(", ")}]` : "rfl"}`);
  }

  const common = `${models.map(source).join("\n\n")}

open TruthHarness.Sorting TruthHarness.Sorting.Compact
open TruthHarness.Rup

def claimedPrefix : Network ${wires} := ${list(prefix.map(([i, j]) => `⟨${i}, ${j}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
${definitions.join("\n")}
def levels : List Layer := ${list(table.levels.map((_, i) => `layer${i + 1}`))}
def claimedFormula : Formula := ${terms.formula}

set_option maxRecDepth 32768
`;
  const initial = "[binaryTests.map (runWords claimedPrefix)]";
  const statement = `
theorem compact_bound :
    closedLayers ${wires} ${initial} levels = true ∧
    claimedFormula = terminalFormula ${wires} (terminal ${initial} levels) ∧
    (∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by
`;
  const challenge = `${common}${statement}  sorry\n`;
  const proof = `
private theorem validStart : ${initial} = layer0 := by decide +kernel
${perLayerProofs.join("\n\n")}
`;
  const chain = ["levels", "closedLayers", "Bool.true_and", ...table.levels.map((_, i) => `cover${i}`)];
  const solution = `${common}${proof}${statement}  have checked : closedLayers ${wires} ${initial} levels = true := by
    rw [validStart]
    simp only [${chain.join(", ")}]
  have same : claimedFormula = terminalFormula ${wires} (terminal ${initial} levels) := by
    rw [validStart]
    change claimedFormula = terminalFormula ${wires} layer${slots}
    decide +kernel
  have unsat : Formula.Unsat claimedFormula := check_sound (proof := ${terms.proof}) (by decide +kernel)
  refine ⟨checked, same, fun tail lengthBound => lower_bound claimedPrefix binaryTests levels checked (same ▸ unsat) tail ?_⟩
  exact lengthBound
`;
  return { theorem: "compact_bound", challenge, solution, dimacsSha256: sha256(dimacs), lratSha256: sha256(lrat) };
}
