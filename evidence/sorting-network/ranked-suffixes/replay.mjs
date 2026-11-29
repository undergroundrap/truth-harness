import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareRankedProof } from "../../../tools/sorting-network-ranked.mjs";
import { prepareReachabilityProof, reachStates } from "../../../tools/sorting-network-reachability.mjs";
import { searchSuffix, stateSearch } from "./search.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
function freeze(name, hash) {
  const text = read(name);
  assert.equal(sha256(text), hash);
  return JSON.parse(text);
}
const plan = freeze("frozen.json", "c1aea9b5fce5a148f23258d7d03bc971518722b83eb91b6cea3626f44294aa6a");
const witnessPlan = freeze("witness-plan.json", "74d045e258ce255e76c70c95868b9243c9f19925121b36f51ab16170f68d30ee");
freeze("control.json", "18312faf820679643e24b264bdcec12656bb7c6b7677a7a18f1b37ba3aec049c");
const published = json("../frozen.json").cases.find(item => item.key === plan.baseline);
const network = published.layers.flat();
const proposal = scope => network.slice(0, scope.prefixComparators);

function queryAt(length) {
  const { query, input, trials, transitions } = json(`witness-${length}.json`);
  const prefix = network.slice(0, length);
  const slots = 50 - length;
  assert.deepEqual({ wires: published.wires, prefix, slots }, {
    wires: query.wires, prefix: query.prefix, slots: query.slots
  });
  assert.deepEqual([input.wires, input.prefix, input.slots], [query.wires, prefix, slots]);
  const tests = input.tests.slice();
  for (const trial of trials) {
    assert.ok(tests.includes(trial.word));
    const smaller = tests.filter(word => word !== trial.word);
    const result = stateSearch(query.wires, slots, prefix, smaller, {
      transitions: witnessPlan.maxTransitionsPerTrial, statesPerRound: witnessPlan.maxStatesPerTrial
    });
    assert.deepEqual([result.status, result.transitions], [trial.status, trial.transitions]);
    if (result.status === "sample-refuted") tests.splice(tests.indexOf(trial.word), 1);
  }
  assert.deepEqual(tests, query.tests);
  const table = reachStates(query);
  assert.equal(table.transitions, transitions);
  return { query, table };
}

function sourceFor(length, kind) {
  const { query, table } = queryAt(length);
  if (kind === "ranked" || kind === "raised") {
    return prepareRankedProof(query, table, { raiseStart: kind === "raised" });
  }
  const source = prepareReachabilityProof(query, table, read(`prefix-${length}/terminal.cnf`),
    read(`prefix-${length}/terminal.lrat`));
  if (length === 44) {
    source.solution = source.solution.replace("set_option maxRecDepth", "set_option Elab.async false\nset_option maxRecDepth");
  }
  return source;
}

function runArm(index, arm) {
  const scope = plan.scopes[index];
  const prefix = proposal(scope);
  const slots = scope.maxComparators - prefix.length;
  return searchSuffix(published.wires, prefix, slots, arm === "reuse" ? plan.reusedWords : [], plan.limits);
}

function checkReceipt(length, kind) {
  const source = sourceFor(length, kind);
  const receipt = json(`prefix-${length}/receipt.json`);
  assert.equal(receipt.status, "accepted");
  assert.equal(receipt.trust, "proved");
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(receipt.theorem, source.theorem);
  assert.equal(receipt.challenge_sha256, sha256(source.challenge));
  assert.equal(receipt.submitted_source_sha256, sha256(source.solution));
  return { maxComparators: 50, entries: source.entries, receipt };
}

function replay() {
  const trials = json("trials.json");
  assert.equal(trials.length, 2 * plan.scopes.length);
  const comparison = trials.map(({ index, arm, result: recorded }, row) => {
    assert.equal(index, Math.floor(row / 2));
    assert.equal(arm, row % 2 === 0 ? "cold" : "reuse");
    const { processMillis, cgroupPeakBytes, reuse, ...deterministic } = recorded;
    assert.equal(reuse, arm === "reuse");
    const reproduced = runArm(index, arm);
    assert.deepEqual(reproduced, deterministic);
    return { ...plan.scopes[index], expected: undefined, arm, status: reproduced.status,
      rounds: reproduced.rounds.length, transitions: reproduced.transitions, processMillis, cgroupPeakBytes };
  });
  const bounds = { "prefix-46": checkReceipt(46, "compact"), "prefix-44": checkReceipt(44, "ranked") };
  const rejected = sourceFor(44, "raised");
  assert.notEqual(sha256(rejected.solution), bounds["prefix-44"].receipt.submitted_source_sha256);
  const tables = [46, 44, 42].map(length => {
    const { query, table } = queryAt(length);
    return { prefixComparators: length, sampleCount: query.tests.length, transitions: table.transitions,
      levelSizes: [table.start, ...table.levels].map(layer => layer.length) };
  });
  return { status: "replayed", comparison, bounds, tables, metrics: json("metrics.json") };
}

const [mode, key, arm] = process.argv.slice(2);
if (mode === "--sources") {
  const cases = { "46": [46, "compact"], "44": [44, "ranked"], "raised": [44, "raised"],
    "compact-44": [44, "compact"], "ranked-42": [42, "ranked"] };
  assert.ok(Object.hasOwn(cases, key), "Unknown ranked suffix case");
  console.log(JSON.stringify(sourceFor(...cases[key])));
} else if (mode === "--trial") {
  assert.ok(Number.isInteger(Number(key)) && key >= 0 && key < plan.scopes.length && ["cold", "reuse"].includes(arm));
  console.log(JSON.stringify(runArm(Number(key), arm), null, 2));
} else if (mode === undefined) {
  console.log(JSON.stringify(replay(), null, 2));
} else throw new Error("Use --sources CASE, --trial INDEX ARM, or omit the option for evidence replay");