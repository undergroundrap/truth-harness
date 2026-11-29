import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { prepareOutputSetProof } from "../../../tools/sorting-network-output-set-proof.mjs";
import { prepareConstructionProof } from "../../../tools/sorting-network-construction.mjs";
import { runCase } from "../../../tools/sorting-network-sat.mjs";
import * as frame from "../../../tools/sorting-network-sat-frame.mjs";
import { normalized } from "../../../tools/sorting-network-sat-pruning.mjs";
import { stateSearch as ordered } from "../ranked-suffixes/search.mjs";
import { counterexampleSearch, stateSearch as sets } from "./search.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
function freeze(name, digest) {
  const source = read(name);
  assert.equal(sha256(source), digest);
  return JSON.parse(source);
}
const plan = freeze("output-set-plan.json", "06bf32cd80f2ba04b0d7a940f5fb1d29210f81b608ad623818eb9bcf25dba34d");
const reusePlan = freeze("set-reuse-plan.json", "1e2fa45bcc88e9995b3a63ba8d211946340dadf76884cc34cdb8cf9fc473edd9");
const satPlan = freeze("holdout-five-plan.json", "ac02ce3117aacceddb73b8a60d331b4f90b67772bc18f92819f0ab249b647ba1");
freeze("output-set-control.json", "50e957eecb863b3caa5ad0100e90cfd36a5509b8973dd7502b4e2a1af7f4a30b");
const baseline = json("../frozen.json").cases.find(item => item.key === "sorting-network/published-14-size-51");
const reusedWords = json("../ranked-suffixes/frozen.json").reusedWords;
const oldRuns = json("../ranked-suffixes/trials.json");

function trials() {
  return plan.scopes.flatMap((scope, index) => ["ordered", "sets"].map(mode => {
    const { key, wires, slots, prefix, tests, mode: recordedMode, checked, peakBytes, processMillis, ...recorded } =
      json(`cases/${index}-${mode}.json`);
    assert.deepEqual([key, wires, slots, prefix, recordedMode],
      [scope.key, scope.wires, scope.slots, baseline.layers.flat().slice(0, scope.prefixComparators), mode]);
    let expectedTests;
    if (scope.tests === "all") expectedTests = Array.from({ length: 2 ** wires }, (_, i) => i);
    else if (scope.tests.startsWith("short-")) expectedTests = json(`../ranked-suffixes/witness-${prefix.length}.json`).query.tests;
    else expectedTests = oldRuns.find(run => run.arm === "cold" && run.index === (prefix.length === 40 ? 4 : 5)).result.tests;
    assert.deepEqual(tests, expectedTests);
    const fresh = (mode === "sets" ? sets : ordered)(wires, slots, prefix, tests, plan.limits);
    assert.deepEqual(fresh, recorded);
    if (recorded.tail) assert.deepEqual(checkSortingNetwork(wires, prefix.concat(recorded.tail)), checked);
    return { key, wires, prefixComparators: prefix.length, slots, mode, status: fresh.status,
      states: fresh.states, transitions: fresh.transitions, peakBytes, processMillis };
  }));
}

function continuations() {
  return [42, 40, 38].flatMap(length => ["cold", "reuse"].map(arm => {
    const { wires, prefix, slots, variant, peakBytes, processMillis, ...recorded } = json(`continuations/${length}-${arm}.json`);
    assert.deepEqual([wires, prefix, slots, variant], [14, baseline.layers.flat().slice(0, length), 50 - length, arm]);
    const fresh = counterexampleSearch(wires, prefix, slots, arm === "reuse" ? reusedWords : [], reusePlan.limits);
    assert.deepEqual(fresh, recorded);
    return { prefixComparators: length, arm, status: fresh.status, transitions: fresh.transitions,
      rounds: fresh.rounds.length, tests: fresh.tests, peakBytes, processMillis };
  }));
}

function sources(name) {
  if (name === "five-upper") {
    const upper = json("five-upper.json");
    return prepareConstructionProof(upper.wires, upper.tail);
  }
  assert.ok(["five-lower", "five-raised", "fourteen-42"].includes(name), "Unknown output-set proof");
  return prepareOutputSetProof(json(`cases/${name === "fourteen-42" ? 2 : 0}-sets.json`), { raiseStart: name === "five-raised" });
}

function receipt(name) {
  const proof = sources(name);
  const accepted = json(`${name}-receipt.json`);
  assert.equal(accepted.status, "accepted");
  assert.equal(accepted.theorem, proof.theorem);
  assert.deepEqual(accepted.kernels, ["lean", "nanoda"]);
  assert.equal(accepted.challenge_sha256, sha256(proof.challenge));
  assert.equal(accepted.submitted_source_sha256, sha256(proof.solution));
  return accepted;
}

function score() {
  const upper = json("five-upper.json");
  const checks = checkSortingNetwork(upper.wires, upper.tail);
  assert.deepEqual(checks, { sorts: true, comparators: 9, binaryInputs: 32 });
  const lower = json("cases/0-sets.json");
  assert.deepEqual([lower.wires, lower.slots, lower.prefix, lower.status], [5, 8, [], "sample-refuted"]);
  const five = { key: "sorting-network/published-5-size-9", ...checks,
    excludedSlots: lower.slots, lower: receipt("five-lower"), upper: receipt("five-upper") };
  assert.notEqual(sha256(sources("five-raised").solution), five.lower.submitted_source_sha256);
  const sat = ["five-frame-lower.json", "five-raw-lower.json"].map(name => {
    const run = json(name);
    assert.deepEqual([run.key, run.status, run.wires, run.slots], [satPlan.cases[0].key, "unsat-log", 5, 8]);
    assert.ok(run.lratBytes > 4 * 1024 * 1024, "Expected a raw LRAT log above the parser limit");
    return { clauses: run.rounds.at(-1).clauses, lratBytes: run.lratBytes, rounds: run.rounds.length };
  });
  return { status: "replayed", five, trials: trials(), continuations: continuations(),
    rawSat: sat, metrics: json("metrics.json") };
}

const [mode, name, technique, out] = process.argv.slice(2);
if (mode === "--sources") console.log(JSON.stringify(sources(name)));
else if (mode === "--search-sat") {
  assert.ok(["lower", "upper"].includes(name) && ["frame", "normalized"].includes(technique) && out);
  const index = name === "lower" ? 0 : 1;
  console.log(JSON.stringify(runCase(satPlan.cases[index], satPlan.limits,
    { out, encoding: technique === "frame" ? frame : normalized }), null, 2));
} else if (mode === undefined) console.log(JSON.stringify(score(), null, 2));
else throw new Error("Use --sources CASE, --search-sat lower|upper frame|normalized OUTPUT_DIRECTORY, or omit the option");