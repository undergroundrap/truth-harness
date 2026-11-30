import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allActions, checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { canonicalOutputs, compareWord } from "../../../tools/sorting-network-output-set-proof.mjs";

export function transferSearch(query, initialTests, limits) {
  const { wires, prefix, slots } = query;
  const moves = allActions(wires);
  const tests = initialTests.slice();
  const started = Date.now();
  const maxWord = 2 ** wires - 1;
  const sorted = word => word === 0 || (word | (word - 1)) === maxWord;
  let transitions = 0;
  let subsetChecks = 0;

  function subsetBasis(images) {
    const root = { children: new Map(), terminal: false };
    const retained = [];
    function covers(node, words, start) {
      if (node.terminal) return true;
      for (let i = start; i < words.length; i += 1) {
        if (subsetChecks === limits.subsetChecks) return undefined;
        subsetChecks += 1;
        const child = node.children.get(words[i]);
        if (child) {
          const found = covers(child, words, i + 1);
          if (found !== false) return found;
        }
      }
      return false;
    }
    for (const image of images.sort((a, b) => a.words.length - b.words.length)) {
      const covered = covers(root, image.words, 0);
      if (covered === undefined) return undefined;
      if (covered) continue;
      retained.push(image);
      let at = root;
      for (const word of image.words) {
        if (!at.children.has(word)) at.children.set(word, { children: new Map(), terminal: false });
        at = at.children.get(word);
      }
      at.terminal = true;
    }
    return retained;
  }

  function trial() {
    const ordinals = new Map();
    function state(image, parent, action) {
      const words = canonicalOutputs(image.filter(word => !sorted(word)));
      let key = 0n;
      for (const word of words) {
        if (!ordinals.has(word)) ordinals.set(word, ordinals.size);
        key |= 1n << BigInt(ordinals.get(word));
      }
      return { words, key, parent, action };
    }
    function path(end) {
      const actions = [];
      for (let at = end; at.parent; at = at.parent) {
        if (at.action) actions.push(at.action);
      }
      return actions.reverse();
    }
    const root = state(tests.map(word => prefix.reduce(compareWord, word)));
    let layer = [root];
    const counts = [1];
    if (root.words.length === 0) return { status: "model", tail: [], counts };

    for (let depth = 0; depth < slots; depth += 1) {
      const next = new Map();
      for (const row of layer) {
        for (const action of moves) {
          if (transitions >= limits.transitions || next.size >= limits.statesPerRound) {
            return { status: "unresolved", reason: "transition-or-state-cap", counts };
          }
          transitions += 1;
          const image = action ? row.words.map(word => compareWord(word, action)) : row.words;
          const result = state(image, row, action);
          if (result.words.length === 0) return { status: "model", tail: path(result), counts };
          if (!next.has(result.key)) next.set(result.key, result);
        }
      }
      layer = subsetBasis([...next.values()]);
      if (layer === undefined) return { status: "unresolved", reason: "subset-cap", counts };
      counts.push(layer.length);
    }
    return { status: "sample-refuted", counts };
  }

  const rounds = [];
  let status = "unresolved";
  let candidate;
  while (rounds.length < limits.rounds && Date.now() - started < limits.seconds * 1000) {
    const result = trial();
    const scored = { ...result, transitions, subsetChecks };
    rounds.push(scored);
    if (result.status !== "model") {
      status = result.status;
      break;
    }
    const attempted = prefix.concat(result.tail);
    const checked = checkSortingNetwork(wires, attempted);
    if (checked.sorts) {
      candidate = attempted;
      status = "candidate";
      break;
    }
    const word = checked.witness.reduce((value, bit, i) => value | (bit << i), 0);
    assert.ok(!tests.includes(word));
    tests.push(word);
    scored.counterexample = word;
  }
  return { status, initialTests, tests, rounds, candidate, transitions, subsetChecks };
}

const json = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const [prefix, arm] = process.argv.slice(2);
if (prefix !== undefined) {
  assert.ok(["36", "38"].includes(prefix) && arm);
  const plan = json(`transfer/plan-${prefix}.json`);
  const recorded = json(`transfer/${prefix}-${arm}.json`);
  assert.ok(plan.starts.includes(arm));
  const query = json("thirty-eight/query.json");
  const prefixSize = Number(prefix);
  const baseline = json("../frozen.json").cases.find(c => c.key === "sorting-network/published-14-size-51");
  const initialTests = arm === "cold" ? [] : arm === "near-miss" ?
    json("../deep-neighborhood/beam-counterexamples.json").failedWords :
    prefixSize === 38 ? json("../composed-bounds/forty/query.json").tests : query.tests;
  const fresh = transferSearch({ wires: query.wires, prefix: baseline.layers.flat().slice(0, prefixSize), slots: 50 - prefixSize },
    initialTests, plan.limits);
  const { status, tests, rounds, transitions, subsetChecks } = recorded;
  assert.deepEqual(fresh, { status, tests, initialTests, rounds, transitions, subsetChecks, candidate: undefined });
  console.log(JSON.stringify({ status: "replayed", prefix: prefixSize, arm, outcome: fresh.status,
    transitions, subsetChecks }, null, 2));
}
