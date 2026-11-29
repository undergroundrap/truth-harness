import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { prepareReachabilityProof, reachStates } from "../../../tools/sorting-network-reachability.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const frozen = read("plan.json");
const suiteSha256 = sha256(frozen);
assert.equal(suiteSha256, "090ae6ad45c68417316c48a679d2b52840f2dc3ce81d3ae567f736a63bac1c43");
const names = ["four-lower", "four-upper", "nine-21", "fourteen-47"];
const { cases, limits } = JSON.parse(frozen);
const published = JSON.parse(read("../frozen.json")).cases;

function solverRun(name) {
  const experiment = cases[names.indexOf(name)];
  assert.ok(experiment, "Unknown frozen sorting run");
  const run = JSON.parse(read(`${name}/solver-run.json`));
  assert.equal(run.key, experiment.key);
  assert.equal(run.slots, experiment.slots);
  const network = published.find(item => item.key === experiment.input);
  if (network) {
    assert.equal(run.wires, network.wires);
    assert.deepEqual(run.prefix, network.layers.flat().slice(0, experiment.prefixComparators));
  } else {
    assert.equal(run.wires, experiment.wires);
    assert.deepEqual(run.prefix, experiment.prefix);
  }
  assert.ok(run.rounds.length <= limits.rounds);
  assert.deepEqual(run.rounds.flatMap(round => round.counterexample === undefined ? [] : [round.counterexample]), run.tests);
  return run;
}

function render(name, omit) {
  const run = solverRun(name);
  const table = JSON.parse(read(`${name}/table.json`));
  assert.deepEqual(reachStates(run), table);
  if (omit) assert.ok(table.levels[0].pop(), "Expected a reachable state to remove");
  return { run, table, sources: prepareReachabilityProof(run, table, read(`${name}/terminal.cnf`), read(`${name}/terminal.lrat`)) };
}

function replay() {
  const proofs = Object.fromEntries(["four-lower", "nine-21", "fourteen-47"].map(name => {
    const { run, table, sources } = render(name, false);
    assert.equal(run.status, "unsat-log");
    assert.equal(run.rounds.at(-1).solverStatus, 20);
    const receipt = JSON.parse(read(`${name}/receipt.json`));
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.theorem, sources.theorem);
    assert.equal(receipt.trust, "proved");
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.equal(receipt.challenge_sha256, sha256(sources.challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(sources.solution));
    return [name, {
      key: run.key, wires: run.wires, prefixComparators: run.prefix.length, maxComparators: run.prefix.length + run.slots,
      tests: run.tests, solver: { rounds: run.rounds.length, clauses: run.rounds.at(-1).clauses, lratBytes: run.lratBytes },
      statesByLevel: [table.start.length, ...table.levels.map(layer => layer.length)], transitions: table.transitions,
      dimacsSha256: sources.dimacsSha256, lratSha256: sources.lratSha256, receipt
    }];
  }));
  const upper = solverRun("four-upper");
  assert.equal(upper.status, "candidate");
  const check = checkSortingNetwork(upper.wires, upper.prefix.concat(upper.tail));
  assert.deepEqual(check, { sorts: true, comparators: 5, binaryInputs: 16 });
  const edited = render("fourteen-47", true).sources;
  assert.equal(edited.dimacsSha256, proofs["fourteen-47"].dimacsSha256);
  assert.equal(edited.lratSha256, proofs["fourteen-47"].lratSha256);
  assert.notEqual(sha256(edited.solution), proofs["fourteen-47"].receipt.submitted_source_sha256);
  return { status: "replayed", suiteSha256, proofs, upper: { key: upper.key, network: upper.tail, ...check } };
}

const [mode, name] = process.argv.slice(2);
if (mode === undefined) console.log(JSON.stringify(replay(), null, 2));
else if (mode === "--sources") {
  const omit = name === "omit-state";
  console.log(JSON.stringify(render(omit ? "fourteen-47" : name, omit).sources));
} else throw new Error("Use --sources CASE or omit the flag for the exact replay");
