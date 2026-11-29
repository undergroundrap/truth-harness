import { describe, expect, it } from "vitest";
import { parseDimacs, parseRupLrat, prepareRupProof } from "./rup-proof.mjs";
import { checkSortingNetwork, encodeOneStep, prepareOneStepProof, selectOneStepInputs } from "./sorting-network-proof.mjs";
import { searchDeletionNeighborhood } from "./sorting-network-search.mjs";
import { encodeTerminalChoices, prepareReachabilityProof, reachStates } from "./sorting-network-reachability.mjs";

describe("ASCII RUP certificates", () => {
  const cnf = "p cnf 2 3\n1 2 0\n-1 0\n-2 0\n";
  const log = "4 2 0 1 2 0\n4 d 1 2 0\n5 0 4 3 0\n";

  it("preserves original clause order while remapping live learned IDs", () => {
    const parsed = parseDimacs(cnf);
    expect(parseRupLrat(log, parsed)).toEqual([
      { clause: [2], hints: [0, 1] },
      { clause: [], hints: [3, 2] }
    ]);
    expect(prepareRupProof(cnf, log).solution).toContain("⟨[], [3, 2]⟩");
  });

  it("rejects deleted hints, RAT records, and incorrect formula dimensions", () => {
    const parsed = parseDimacs(cnf);
    expect(() => parseRupLrat(log.replace("5 0 4 3 0", "5 0 1 3 0"), parsed)).toThrow(/deleted/);
    expect(() => parseRupLrat(log.replace("5 0 4 3 0", "5 0 -4 3 0"), parsed)).toThrow(/RAT/);
    expect(() => parseDimacs(cnf.replace("p cnf 2 3", "p cnf 1 3"))).toThrow(/integer/);
  });
});

describe("sorting networks", () => {
  const sort3 = [[0, 1], [1, 2], [0, 1]];

  it("returns a binary inversion witness and rejects invalid comparators", () => {
    expect(checkSortingNetwork(3, sort3)).toEqual({ sorts: true, comparators: 3, binaryInputs: 8 });
    expect(checkSortingNetwork(3, sort3.slice(0, 2))).toEqual({
      sorts: false, witness: [1, 1, 0], output: [1, 0, 1]
    });
    expect(() => checkSortingNetwork(3, [[2, 1]])).toThrow(/comparator/);
  });

  it("keeps all suffix choices including zero comparators and binds the bytes", () => {
    const prefix = sort3.slice(0, 2);
    const tests = selectOneStepInputs(3, prefix);
    const formula = parseDimacs(encodeOneStep(3, prefix, tests));
    expect(formula).toEqual({ variableCount: 4, formula: [[1, 2, 3, 4], [-1], [-3], [-4]] });
    expect(() => prepareOneStepProof(3, prefix, tests, "p cnf 0 0\n", "")).toThrow(/DIMACS bytes/);
  });

  it("reports how much of a deletion neighborhood the budget covered", () => {
    expect(searchDeletionNeighborhood(3, sort3, { maxCandidateEvaluations: 1, witnessLimit: 4 })).toMatchObject({
      status: "budget-exhausted", evaluated: 1, scheduled: 15
    });
    expect(searchDeletionNeighborhood(3, sort3, { maxCandidateEvaluations: 15, witnessLimit: 4 })).toMatchObject({
      status: "neighborhood-exhausted", evaluated: 15, solution: null
    });
  });

  it("keeps both the identity and changed successor in a joint reachability layer", () => {
    const query = { wires: 2, prefix: [], slots: 1, tests: [1, 2] };
    const table = reachStates(query);
    expect(table).toEqual({ start: [[1, 2]], levels: [[[1, 2], [2, 2]]], transitions: 2 });
    expect(encodeTerminalChoices(query, table)).toBe("p cnf 2 2\n1 2 0\n-1 0\n");
    expect(() => reachStates(query, 1)).toThrow(/transition budget exhausted/);
  });

  it("rejects mismatched terminal formula bytes before preparing a Lean proof", () => {
    const query = { wires: 2, prefix: [], slots: 0, tests: [1] };
    const table = reachStates(query);
    expect(encodeTerminalChoices(query, table)).toBe("p cnf 1 2\n1 0\n-1 0\n");
    expect(() => prepareReachabilityProof(query, table, "p cnf 1 1\n1 0\n", "")).toThrow(/terminal-state table/);
  });
});
