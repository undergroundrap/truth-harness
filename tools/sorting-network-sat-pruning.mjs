import { allActions } from "./sorting-network-proof.mjs";
import { pickId } from "./sorting-network-sat.mjs";
import * as frame from "./sorting-network-sat-frame.mjs";

function nonadjacent(action) {
  return action !== null && action[0] + 1 < action[1];
}

function badNeighbors(a, b) {
  if (a === null) return b !== null;
  if (b === null) return nonadjacent(a);
  if (a[0] === b[0] && a[1] === b[1]) return true;
  return (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) &&
    a[0] !== b[0] && a[0] !== b[1] && a[1] !== b[0] && a[1] !== b[1];
}

function constraints(wires, normalize) {
  const actions = allActions(wires);
  const ending = [];
  const neighbors = [];
  for (const [i, a] of actions.entries()) {
    if (nonadjacent(a)) ending.push(i);
    if (normalize) {
      for (const [j, b] of actions.entries()) {
        if (badNeighbors(a, b)) neighbors.push([i, j]);
      }
    }
  }
  return { count: actions.length, ending, neighbors };
}

function encoding(normalize) {
  return {
    dimensions(wires, slots, tests) {
      const base = frame.dimensions(wires, slots, tests);
      if (slots === 0) return base;
      const { ending, neighbors } = constraints(wires, normalize);
      return { ...base, clauses: base.clauses + (slots - 1) * neighbors.length + ending.length };
    },
    *clauses(wires, prefix, slots, tests) {
      yield* frame.clauses(wires, prefix, slots, tests);
      if (slots === 0) return;
      const { count, ending, neighbors } = constraints(wires, normalize);
      for (let stage = 0; stage + 1 < slots; stage++) {
        for (const [a, b] of neighbors) yield [-pickId(stage, count, a), -pickId(stage + 1, count, b)];
      }
      for (const a of ending) yield [-pickId(slots - 1, count, a)];
    }
  };
}

export const finalAdjacent = encoding(false);
export const normalized = encoding(true);