import { readFileSync } from "node:fs";
import { rupModelSource, rupTerms, sha256 } from "./rup-proof.mjs";

const maxWires = 16;
const maxComparators = 512;
export function validateNetwork(wires, network) {
  if (!Number.isInteger(wires) || wires < 1 || wires > maxWires || !Array.isArray(network) ||
      network.length > maxComparators) throw new Error("Invalid sorting-network dimensions");
  for (const pair of network) {
    if (!Array.isArray(pair) || pair.length !== 2 || !Number.isInteger(pair[0]) || !Number.isInteger(pair[1]) ||
        pair[0] < 0 || pair[0] >= pair[1] || pair[1] >= wires) {
      throw new Error("Invalid sorting-network comparator");
    }
  }
  return network;
}

export function binaryBasis(wires) {
  validateNetwork(wires, []);
  const size = 2 ** wires;
  return Array.from({ length: wires }, (_, wire) => {
    const block = 2 ** wire;
    let sequence = ((1n << BigInt(block)) - 1n) << BigInt(block);
    for (let length = block * 2; length < size; length *= 2) sequence |= sequence << BigInt(length);
    return sequence;
  });
}

export function runPacked(input, network) {
  const board = input.slice();
  for (const [low, high] of network) {
    const left = board[low];
    const right = board[high];
    board[low] = left & right;
    board[high] = left | right;
  }
  return board;
}

export function inversionMask(board) {
  let failures = 0n;
  for (let i = 1; i < board.length; i++) failures |= board[i - 1] & ~board[i];
  return failures;
}

const word = (wires, code) => Array.from({ length: wires }, (_, wire) => (code >> wire) & 1);
const firstSetBit = mask => (mask & -mask).toString(2).length - 1;

function runWord(input, network) {
  const board = input.slice();
  for (const [i, j] of network) {
    if (board[i] > board[j]) [board[i], board[j]] = [board[j], board[i]];
  }
  return board;
}

export function checkSortingNetwork(wires, network) {
  validateNetwork(wires, network);
  const mask = inversionMask(runPacked(binaryBasis(wires), network));
  if (mask === 0n) return { sorts: true, comparators: network.length, binaryInputs: 2 ** wires };
  const witness = word(wires, firstSetBit(mask));
  return { sorts: false, witness, output: runWord(witness, network) };
}

export function allActions(wires) {
  const actions = [null];
  for (let i = 0; i < wires; i++) for (let j = i + 1; j < wires; j++) actions.push([i, j]);
  return actions;
}

export function selectOneStepInputs(wires, prefix) {
  validateNetwork(wires, prefix);
  const prefixResult = runPacked(binaryBasis(wires), prefix);
  const failures = allActions(wires).map(pair => inversionMask(pair ? runPacked(prefixResult, [pair]) : prefixResult));
  const tests = [];
  let sampleMask = 0n;
  for (const failure of failures) {
    if ((failure & sampleMask) !== 0n || failure === 0n) continue;
    const code = firstSetBit(failure);
    tests.push(code);
    sampleMask |= 1n << BigInt(code);
  }
  return tests;
}

export function encodeOneStep(wires, prefix, tests) {
  validateNetwork(wires, prefix);
  if (!Array.isArray(tests) || tests.length > 2 ** wires ||
      tests.some(code => !Number.isInteger(code) || code < 0 || code >= 2 ** wires) ||
      new Set(tests).size !== tests.length) throw new Error("Invalid one-step binary test words");
  const actions = allActions(wires);
  const prefixOutputs = tests.map(code => runWord(word(wires, code), prefix));
  const rejected = actions.flatMap((pair, index) => prefixOutputs.some(board => {
    const output = pair ? runWord(board, [pair]) : board;
    return output.some((bit, i) => i > 0 && output[i - 1] > bit);
  }) ? [[-index - 1]] : []);
  const formula = [actions.map((_, i) => i + 1), ...rejected];
  return `p cnf ${actions.length} ${formula.length}\n${formula.map(clause => `${clause.join(" ")} 0\n`).join("")}`;
}

const list = items => `[${items.join(", ")}]`;
const source = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8");

export function prepareOneStepProof(wires, prefix, tests, dimacs, lrat) {
  if (encodeOneStep(wires, prefix, tests) !== dimacs) throw new Error("The DIMACS bytes do not match the scoped query");
  const { formula, proof } = rupTerms(dimacs, lrat);
  const common = [rupModelSource(), source("Network"), source("OneStep"), `
open TruthHarness.Rup TruthHarness.Sorting

def claimedPrefix : Network ${wires} := ${list(prefix.map(([i, j]) => `⟨${i}, ${j}, by decide⟩`))}

def binaryTests : List Nat := ${list(tests)}

def claimedFormula : Formula := ${formula}

theorem one_step_bound :
    claimedFormula = TruthHarness.Sorting.formula claimedPrefix binaryTests ∧
    (∀ tail : Network ${wires}, tail.length ≤ 1 → ¬Sorts Nat.le (claimedPrefix ++ tail)) := by
`].join("\n\n");
  const challenge = `${common}  sorry\n`;
  const solution = `${common}  have same : claimedFormula = TruthHarness.Sorting.formula claimedPrefix binaryTests := by decide +kernel
  have unsat : Formula.Unsat claimedFormula := check_sound (proof := ${proof}) (by decide +kernel)
  refine ⟨same, fun tail hlen hsort => oneStep_lower_bound claimedPrefix binaryTests (same ▸ unsat) tail hlen ?_⟩
  exact sorts_nat_sorts_bits hsort
`;
  return { challenge, solution, dimacsSha256: sha256(dimacs), lratSha256: sha256(lrat) };
}
