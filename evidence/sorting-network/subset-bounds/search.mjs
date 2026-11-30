import { allActions } from "../../../tools/sorting-network-proof.mjs";
import { canonicalOutputs, compareWord } from "../../../tools/sorting-network-output-set-proof.mjs";
import { isSubset } from "../../../tools/sorting-network-subset-proof.mjs";

function minimize(states) {
  const retained = [];
  for (const state of states.sort((a, b) => a.length - b.length)) {
    if (!retained.some(small => small.length < state.length && isSubset(small, state))) retained.push(state);
  }
  return retained;
}

function passing(wires, word) {
  return word === 0 || (word | (word - 1)) === (1 << wires) - 1;
}

export function projectedLayers(wires, original) {
  return original.map(layer => {
    const unique = new Map();
    for (const state of layer) {
      const unsorted = state.filter(word => !passing(wires, word));
      unique.set(unsorted.join(","), unsorted);
    }
    return minimize([...unique.values()]);
  });
}

export function outputLayers(query, mode, limits) {
  const { wires, prefix, slots, tests } = query;
  const actions = allActions(wires);
  let current = [canonicalOutputs(tests.map(word => prefix.reduce(compareWord, word)))];
  const levels = [current], counts = [];
  let transitions = 0, testsOfSubsets = 0;
  let status = "sample-refuted";
  outer: for (let stage = 0; stage < slots; stage++) {
    const unique = new Map();
    for (const state of current) {
      for (const action of actions) {
        if (transitions >= limits.transitions || unique.size >= limits.nextRows) {
          status = "unresolved";
          break outer;
        }
        transitions++;
        const next = action ? canonicalOutputs(state.map(word => compareWord(word, action))) : state;
        const key = next.join(",");
        if (!unique.has(key)) unique.set(key, next);
      }
    }
    const exact = [...unique.values()];
    if (mode === "exact") current = exact;
    else {
      const retained = [];
      for (const state of exact.sort((a, b) => a.length - b.length)) {
        let covered = false;
        for (const small of retained) {
          if (small.length === state.length) break;
          if (++testsOfSubsets > limits.subsetChecks) {
            status = "unresolved";
            break outer;
          }
          if (isSubset(small, state)) {
            covered = true;
            break;
          }
        }
        if (!covered) retained.push(state);
      }
      current = retained;
    }
    levels.push(current);
    counts.push({ depth: stage + 1, exactImages: exact.length, retained: current.length });
    if (current.some(row => row.every(word => passing(wires, word)))) {
      status = "sample-model";
      break;
    }
  }
  return { levels, status, counts, transitions, testsOfSubsets };
}