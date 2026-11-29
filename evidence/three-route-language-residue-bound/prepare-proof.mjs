import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const hash = raw => createHash("sha256").update(raw).digest("hex");
const int = value => {
  if (typeof value !== "string" || !/^-?(?:0|[1-9][0-9]*)$/u.test(value)) throw new Error("invalid integer literal");
  return value.startsWith("-") ? "(" + value + ")" : value;
};
const list = items => "[" + items.join(", ") + "]";

export function prepareResidueTable(table, expectedRoot, modelSource) {
  const { state_counts: sizes, terminal_offset: offset, bridge_cost: bridge,
    accepting, moves, layers } = table;
  if (!Array.isArray(sizes) || sizes.length !== 3 || sizes.some(size => size !== 3)) {
    throw new Error("expected three mod-three state tables");
  }
  const stateEntry = value => Number.isInteger(value) && value >= 0 && value < 3;
  if (!Array.isArray(accepting) || accepting.length !== 3 ||
      accepting.some(row => !Array.isArray(row) || row.length > 3 || !row.every(stateEntry)) ||
      !Array.isArray(moves) || moves.length > 128 || moves.some(row => !Array.isArray(row) || row.length > 27 ||
        row.some(entry => !Array.isArray(entry) || entry.length !== 2)) ||
      !Array.isArray(layers) || layers.length !== moves.length + 1 ||
      layers.some(row => !Array.isArray(row) || row.length !== 27)) {
    throw new Error("invalid residue table shape");
  }
  const pack = states => {
    if (!Array.isArray(states) || states.length !== 3 || !states.every(stateEntry)) throw new Error("invalid residue triple");
    return states.reduce((packed, state) => packed * 3 + state, 0);
  };
  const offsetCode = pack(offset);
  const moveRows = list(moves.map(entries => list(entries.map(([state, cost]) => "(" + pack(state) + ", " + int(cost) + ")"))));
  const isTerminal = list(accepting.map(list));
  const achieved = int(expectedRoot);
  const step = [
    "abbrev FrozenResidue := Fin 27",
    "def frozenAdvance (a b : FrozenResidue) : FrozenResidue :=",
    "  let first := (a.val / 9 + b.val / 9) % 3",
    "  let second := ((a.val / 3) % 3 + (b.val / 3) % 3) % 3",
    "  let third := (a.val % 3 + b.val % 3) % 3",
    "  ⟨(9 * first + 3 * second + third) % 27, Nat.mod_lt _ (by decide)⟩",
    "def frozenMoves : List (FrozenResidue → List (FrozenResidue × Int)) :=",
    "  (" + moveRows + " : List (List (FrozenResidue × Int))).map fun row state =>",
    "    row.map fun entry => (frozenAdvance state entry.1, entry.2)",
    "def frozenAccepting : List (List Nat) := " + isTerminal,
    "def frozenFinish (state : FrozenResidue) : Option Int :=",
    "  let final := frozenAdvance state " + offsetCode,
    "  if (frozenAccepting[0]?.getD []).contains (final.val / 9) &&",
    "      (frozenAccepting[1]?.getD []).contains ((final.val / 3) % 3) &&",
    "      (frozenAccepting[2]?.getD []).contains (final.val % 3) then some " + int(bridge) + " else none"
  ].join("\n");
  const common = modelSource.replace(/\r\n/gu, "\n").trimEnd() + "\n\n" + step + "\n\n";
  const decoded = layers.map((row, index) => "private def frozenLayer" + index + " (state : FrozenResidue) : Option Int :=\n" +
    "  (" + list(row.map(cost => cost === null ? "none" : "some " + int(cost))) + " : List (Option Int))[state.val]?.getD none");
  const [first, ...later] = layers.map((_, index) => "frozenLayer" + index);
  const tail = list(later);
  const statement = [
    "set_option maxRecDepth 8192 in",
    "set_option maxHeartbeats 1000000 in",
    "theorem rw_concrete_residue_table_optimum :",
    "    RWAcceptedSuffix frozenFinish frozenMoves 0 " + achieved + " ∧",
    "    (∀ cost, RWAcceptedSuffix frozenFinish frozenMoves 0 cost → " + achieved + " ≤ cost) := by"
  ].join("\n");
  const proof = [
    "  have checked : rwBellmanCheck frozenFinish frozenMoves (" + first + " :: " + tail + ") = true := by decide",
    "  have value := rw_checked_bellman_value frozenFinish frozenMoves " + first + " " + tail + " checked 0",
    "  have result : rwMinSuffix frozenFinish frozenMoves 0 = some " + achieved + " := value.symm.trans (by decide)",
    "  have lower (cost : Int) (route : RWAcceptedSuffix frozenFinish frozenMoves 0 cost) : " + achieved + " ≤ cost := by",
    "    have cut := (rw_min_suffix_exact frozenFinish frozenMoves 0 cost).2 ⟨cost, route, Int.le_refl _⟩",
    "    simpa [result, rwCostAtMost] using cut",
    "  have existsOptimal := (rw_min_suffix_exact frozenFinish frozenMoves 0 " + achieved + ").1",
    "    ⟨" + achieved + ", result, Int.le_refl _⟩",
    "  obtain ⟨cost, route, meets⟩ := existsOptimal",
    "  have optimal : cost = " + achieved + " := Int.le_antisymm meets (lower cost route)",
    "  exact ⟨optimal ▸ route, lower⟩"
  ].join("\n");
  const challenge_source = common + statement + "\n  sorry\n";
  const solution_source = common + decoded.join("\n") + "\n\n" + statement + "\n" + proof + "\n";
  return { theorem: "rw_concrete_residue_table_optimum", challenge_sha256: hash(challenge_source),
    solution_sha256: hash(solution_source), challenge_source, solution_source };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const table = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const proof = prepareResidueTable(table, process.argv[3], readFileSync(process.argv[4], "utf8"));
  console.log(JSON.stringify(proof));
}
