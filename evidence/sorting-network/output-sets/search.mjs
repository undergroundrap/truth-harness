import { allActions, checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { canonicalOutputs, compareWord } from "../../../tools/sorting-network-output-set-proof.mjs";

export function stateSearch(wires, slots, prefix, tests, limits) {
  const maxWord = (1 << wires) - 1;
  const actions = allActions(wires).slice(1);
  const sorted = code => code === 0 || (code | (code - 1)) === maxWord;
  const words = canonicalOutputs(tests.map(code => prefix.reduce(compareWord, code)));
  const nodes = [{ words, parent: -1, action: null }];
  const seen = new Set([String.fromCharCode(...words)]);
  const counts = [1];
  let transitions = 0;
  if (words.every(sorted)) return { status: "model", tail: [], counts, transitions };
  let first = 0;
  for (let depth = 1; depth <= slots && first < nodes.length; depth++) {
    const end = nodes.length;
    for (let i = first; i < end; i++) {
      for (const action of actions) {
        if (transitions >= limits.transitions || nodes.length >= limits.statesPerRound) {
          return { status: "unresolved", depth, states: nodes.length, counts, transitions };
        }
        transitions++;
        const words = canonicalOutputs(nodes[i].words.map(code => compareWord(code, action)));
        const key = String.fromCharCode(...words);
        if (seen.has(key)) continue;
        seen.add(key);
        nodes.push({ words, parent: i, action });
        if (words.every(sorted)) {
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

export function counterexampleSearch(wires, prefix, slots, seed, limits) {
  const tests = seed.slice();
  const rounds = [];
  let transitions = 0;
  let status = "unresolved";
  let network;
  const started = Date.now();
  for (let round = 0; round < limits.rounds && Date.now() - started < 1000 * limits.seconds; round++) {
    const found = stateSearch(wires, slots, prefix, tests, { ...limits, transitions: limits.transitions - transitions });
    transitions += found.transitions;
    rounds.push(found);
    if (found.status !== "model") {
      status = found.status;
      break;
    }
    const attempted = prefix.concat(found.tail);
    const checked = checkSortingNetwork(wires, attempted);
    if (checked.sorts) {
      status = "candidate";
      network = attempted;
      break;
    }
    const word = checked.witness.reduce((value, bit, i) => value | (bit << i), 0);
    if (tests.includes(word)) throw new Error("Model failed an encoded sample");
    tests.push(word);
    found.counterexample = word;
  }
  return { status, tests, rounds, transitions, ...(network ? { network } : {}) };
}