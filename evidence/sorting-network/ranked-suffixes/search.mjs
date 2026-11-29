import { allActions, checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";

function isSorted(code, maxWord) {
  return code === 0 || (code | (code - 1)) === maxWord;
}

function compare(code, action) {
  const [low, high] = action;
  return (code & (1 << low)) && !(code & (1 << high)) ? code ^ ((1 << low) | (1 << high)) : code;
}

export function stateSearch(wires, slots, prefix, tests, limits) {
  const maxWord = (1 << wires) - 1;
  const pairs = allActions(wires).slice(1);
  const start = tests.map(code => prefix.reduce(compare, code));
  const nodes = [{ codes: start, parent: -1, action: null }];
  const seen = new Set([String.fromCharCode(...start)]);
  const counts = [1];
  let transitions = 0;
  if (start.every(code => isSorted(code, maxWord))) return { status: "model", tail: [], counts, transitions };
  let first = 0;
  for (let depth = 1; depth <= slots && first < nodes.length; depth++) {
    const end = nodes.length;
    for (let index = first; index < end; index++) {
      const node = nodes[index];
      for (const action of pairs) {
        if (transitions >= limits.transitions || nodes.length >= limits.statesPerRound) {
          return { status: "unresolved", depth, states: nodes.length, counts, transitions };
        }
        transitions++;
        const codes = node.codes.map(code => compare(code, action));
        const key = String.fromCharCode(...codes);
        if (seen.has(key)) continue;
        seen.add(key);
        nodes.push({ codes, parent: index, action });
        if (codes.every(code => isSorted(code, maxWord))) {
          const tail = [];
          let cursor = nodes.at(-1);
          while (cursor.parent >= 0) {
            tail.push(cursor.action);
            cursor = nodes[cursor.parent];
          }
          return { status: "model", tail: tail.reverse(), depth, states: nodes.length, counts, transitions };
        }
      }
    }
    counts.push(nodes.length - end);
    first = end;
  }
  return { status: "sample-refuted", states: nodes.length, counts, transitions };
}

export function searchSuffix(wires, prefix, slots, seed, limits, observe = () => {}) {
  const tests = seed.slice();
  const rounds = [];
  let transitions = 0;
  const started = Date.now();
  const common = { wires, prefix, slots, tests, rounds };
  for (let round = 0; round < limits.rounds && Date.now() - started < limits.seconds * 1000; round++) {
    const result = stateSearch(wires, slots, prefix, tests, { ...limits, transitions: limits.transitions - transitions });
    rounds.push(result);
    transitions += result.transitions;
    if (result.status !== "model") {
      observe(round + 1, result);
      return { ...common, status: result.status, transitions };
    }
    const checked = checkSortingNetwork(wires, prefix.concat(result.tail));
    if (checked.sorts) {
      observe(round + 1, result);
      return { ...common, status: "candidate", tail: result.tail, checked, transitions };
    }
    const failed = checked.witness.reduce((acc, bit, i) => acc | (bit << i), 0);
    if (tests.includes(failed)) throw new Error("A shortest representative failed an existing sample");
    result.counterexample = failed;
    tests.push(failed);
    observe(round + 1, result);
  }
  return { ...common, status: "unresolved", transitions };
}
