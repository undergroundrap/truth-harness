import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { runCase, traceDimensions } from "../../../tools/sorting-network-sat.mjs";
import * as frame from "../../../tools/sorting-network-sat-frame.mjs";
import { prepareRawSortingProof } from "../../../tools/sorting-network-sat-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
function frozen(name, digest) {
  const raw = read(name);
  assert.equal(sha256(raw), digest);
  return JSON.parse(raw);
}
const known = frozen("known-plan.json", "a45dc09ba0fb805c106d555cfdf9f4d7881d33b3be020acc9b434cc9002a6c10");
const global = frozen("global-plan.json", "4e8bda9a27ea7b283def6e1f51c2654af7c5bfcd44addb112debc0fc8ca05693");
frozen("sparse-plan.json", "f29d53aa6c4a3a34664619f9eaf4c1bab8433736798e48a82da44d6a90797eef");
const proofRun = JSON.parse(read("three-lower-sparse.json"));

function makeSources(caseName) {
  const raw = read("query.cnf");
  const proofLog = read("proof.lrat");
  if (caseName === "three") return prepareRawSortingProof(proofRun, raw, proofLog);
  if (caseName !== "wrong-formula") throw new Error("Unknown raw SAT proof case");
  const control = JSON.parse(read("controls.json"));
  const lines = raw.split("\n");
  const index = control.dimacsLine - 1;
  assert.equal(lines[index], control.original);
  lines[index] = control.edited;
  return prepareRawSortingProof(proofRun, lines.join("\n"), proofLog);
}

function recorded(file, plan, index, encoding) {
  const saved = JSON.parse(read(`${file}.json`));
  const query = plan.cases[index];
  for (const field of ["key", "wires", "prefix", "slots"]) assert.deepEqual(saved[field], query[field]);
  assert.ok(saved.rounds.length <= plan.limits.rounds);
  const tests = [];
  for (const round of saved.rounds) {
    assert.deepEqual({ vars: round.vars, clauses: round.clauses }, encoding(saved.wires, saved.slots, tests));
    if (round.counterexample !== undefined) tests.push(round.counterexample);
  }
  assert.deepEqual(tests, saved.tests);
  return saved;
}

function replay() {
  const lower = recorded("three-lower-sparse", known, 0, frame.dimensions);
  const upper = recorded("three-upper-sparse", known, 1, frame.dimensions);
  const source = makeSources("three");
  const { vars, clauses } = frame.dimensions(lower.wires, lower.slots, lower.tests);
  const materialized = [...frame.clauses(lower.wires, lower.prefix, lower.slots, lower.tests)];
  assert.equal(materialized.length, clauses);
  const formula = `p cnf ${vars} ${clauses}\n${materialized.map(row => `${row.join(" ")} 0\n`).join("")}`;
  assert.equal(read("query.cnf"), formula);
  assert.equal(lower.status, "unsat-log");
  assert.equal(lower.rounds.at(-1).solverStatus, 20);
  assert.equal(upper.status, "candidate");
  const upperCheck = checkSortingNetwork(upper.wires, upper.prefix.concat(upper.tail));
  assert.deepEqual(upperCheck, { sorts: true, comparators: 3, binaryInputs: 8 });
  const receipt = JSON.parse(read("receipt.json"));
  assert.equal(receipt.status, "accepted");
  assert.equal(receipt.theorem, source.theorem);
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(sha256(source.challenge), receipt.challenge_sha256);
  assert.equal(sha256(source.solution), receipt.submitted_source_sha256);
  const edited = makeSources("wrong-formula");
  assert.notEqual(edited.dimacsSha256, source.dimacsSha256);
  assert.equal(edited.lratSha256, source.lratSha256);
  const summary = saved => ({ status: saved.status, claimedSlots: saved.slots, rounds: saved.rounds.length,
    tests: saved.tests.length, last: saved.rounds.at(-1), outcome: saved.reason,
    processMillis: saved.processMillis, cgroupPeakBytes: saved.cgroupPeakBytes });
  const trials = {};
  for (const [name, index] of [["nine", 0], ["fourteen", 1]]) {
    trials[name] = Object.fromEntries([["stream", traceDimensions], ["sparse", frame.dimensions]].map(([kind, dim]) => {
      const saved = recorded(`${name}-global-${kind}`, global, index, dim);
      assert.equal(saved.status, "unresolved");
      return [kind, summary(saved)];
    }));
  }
  const monolithic = recorded("nine-global-monolithic", global, 0, traceDimensions);
  assert.deepEqual(monolithic.rounds, recorded("nine-global-stream", global, 0, traceDimensions).rounds);
  return { status: "replayed", lower: { ...summary(lower), dimacsSha256: source.dimacsSha256,
    lratSha256: source.lratSha256, receipt }, upper: upperCheck, unrestricted: trials,
    originalNineAllocator: summary(monolithic) };
}

const [mode, name, kind, output] = process.argv.slice(2);
if (mode === "--sources") console.log(JSON.stringify(makeSources(name)));
else if (mode === "--search") {
  const cases = { three: [known, 0], "three-upper": [known, 1], nine: [global, 0], fourteen: [global, 1] };
  assert.ok(Object.hasOwn(cases, name) && (kind === "frame" || kind === "full") && output,
    "Use --search CASE frame|full OUTPUT_DIRECTORY");
  const [plan, index] = cases[name];
  const result = runCase(plan.cases[index], plan.limits, { out: output, encoding: kind === "frame" ? frame : undefined });
  console.log(JSON.stringify(result, null, 2));
} else if (mode === undefined) console.log(JSON.stringify(replay(), null, 2));
else throw new Error("Use --sources, --search, or omit the flag for the exact evidence replay");
