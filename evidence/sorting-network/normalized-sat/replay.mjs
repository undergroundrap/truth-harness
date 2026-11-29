import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDimacs, sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { prepareRawSortingProof } from "../../../tools/sorting-network-sat-proof.mjs";
import { runCase } from "../../../tools/sorting-network-sat.mjs";
import * as frame from "../../../tools/sorting-network-sat-frame.mjs";
import { finalAdjacent, normalized } from "../../../tools/sorting-network-sat-pruning.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
function freeze(name, hash) {
  const raw = read(name);
  assert.equal(sha256(raw), hash);
  return JSON.parse(raw);
}
const finalPlan = freeze("endgame-plan.json", "32e51c475326615fbf60b68f8c28a95190697fb47538d51090371b325bac0455");
const normalizedPlan = freeze("normalized-plan.json", "e3f85a5c7aeba07b24ca21f0067607d34aee521f97e6cb8a925cfbaa88314ff8");
const modes = { frame, final: finalAdjacent, normalized };
const known = finalPlan.knownCases.concat(normalizedPlan.extraKnown);
const caseFiles = {
  "three-final": ["final", 0],
  "three-normalized": ["normalized", 0],
  "three-upper-final": ["final", 1],
  "three-upper-normalized": ["normalized", 1],
  "four-upper-final": ["final", 2],
  "four-upper-normalized": ["normalized", 2],
  "four-batch": ["normalized", 3]
};
const evidenceModes = {
  "three-final": ["final", "list"],
  "four-batch": ["normalized", "batch"]
};

function readRun(file, query, limits, encoding) {
  const saved = json(file);
  assert.deepEqual([saved.key, saved.wires, saved.prefix, saved.slots], [query.key, query.wires, query.prefix, query.slots]);
  assert.ok(saved.rounds.length <= limits.rounds);
  const seen = [];
  for (const round of saved.rounds) {
    assert.deepEqual({ vars: round.vars, clauses: round.clauses }, modes[encoding].dimensions(query.wires, query.slots, seen));
    if (round.counterexample !== undefined) {
      assert.ok(!seen.includes(round.counterexample));
      seen.push(round.counterexample);
    }
  }
  assert.deepEqual(saved.tests, seen);
  if (saved.status === "candidate") assert.deepEqual(checkSortingNetwork(saved.wires, saved.prefix.concat(saved.tail)), saved.checked);
  return saved;
}

function readKnown(name) {
  const [encoding, index] = caseFiles[name];
  const trial = readRun(`known/${name}.json`, known[index], finalPlan.knownLimits, encoding);
  assert.equal(trial.status, known[index].expected);
  return trial;
}

function sourceFor(name) {
  const control = name === "self-hint";
  if (control) name = "four-batch";
  assert.ok(Object.hasOwn(evidenceModes, name), "Unknown sorting certificate case");
  const [encoding, checker] = evidenceModes[name];
  const trial = readKnown(name);
  const dimacs = read(`${name}/query.cnf`);
  const lrat = read(`${name}/proof.lrat`);
  const rows = [...modes[encoding].clauses(trial.wires, trial.prefix, trial.slots, trial.tests)];
  const { vars, clauses } = modes[encoding].dimensions(trial.wires, trial.slots, trial.tests);
  assert.equal(dimacs, `p cnf ${vars} ${clauses}\n${rows.map(row => row.concat(0).join(" ") + "\n").join("")}`);
  const proof = prepareRawSortingProof(trial, dimacs, lrat, encoding, checker);
  if (control) {
    const cutoff = parseDimacs(dimacs).formula.length;
    const changed = proof.solution.replace(/(def hintPart0 : HintBlock := \[\[)\d+/u,
      (_match, first) => first + cutoff);
    assert.notEqual(changed, proof.solution, "The self-reference mutation must change the proof");
    proof.solution = changed;
  }
  return proof;
}

function replay() {
  const paired = {};
  for (const [label, index] of [["nine", 0], ["fourteen", 1]]) {
    paired[label] = Object.fromEntries(Object.keys(modes).map(encoding => {
      const run = readRun(`global/${label}-${encoding}.json`, finalPlan.cases[index], finalPlan.limits, encoding);
      assert.equal(run.status, "unresolved");
      return [encoding, { status: run.status, rounds: run.rounds.length, tests: run.tests.length,
        lastClauses: run.rounds.at(-1).clauses, cgroupPeakBytes: run.cgroupPeakBytes, processMillis: run.processMillis }];
    }));
  }
  const controls = json("control.json");
  const changed = sourceFor("self-hint");
  const receipts = Object.fromEntries(Object.keys(evidenceModes).map(name => {
    const source = sourceFor(name);
    const receipt = json(`${name}/receipt.json`);
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.theorem, source.theorem);
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.equal(receipt.challenge_sha256, sha256(source.challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(source.solution));
    return [name, { dimacsSha256: source.dimacsSha256, lratSha256: source.lratSha256, work: source.work, receipt }];
  }));
  const four = receipts["four-batch"];
  assert.equal(changed.dimacsSha256, four.dimacsSha256);
  assert.equal(changed.lratSha256, four.lratSha256);
  assert.equal(sha256(changed.challenge), four.receipt.challenge_sha256);
  assert.notEqual(sha256(changed.solution), four.receipt.submitted_source_sha256);
  const knownTrials = Object.fromEntries(Object.keys(caseFiles).map(name => {
    const run = readKnown(name);
    return [name, { status: run.status, rounds: run.rounds.length, variables: run.rounds.at(-1).vars,
      clauses: run.rounds.at(-1).clauses, lratBytes: run.lratBytes, construction: run.tail }];
  }));
  return { status: "replayed", knownTrials, paired, receipts, controls, profiles: json("profiles.json") };
}

const [mode, group, name, encoding, out] = process.argv.slice(2);
if (mode === "--sources") console.log(JSON.stringify(sourceFor(group)));
else if (mode === "--search") {
  assert.ok(Object.hasOwn(modes, encoding) && typeof out === "string");
  const cases = group === "known" ? known : finalPlan.cases;
  const limits = group === "known" ? finalPlan.knownLimits : finalPlan.limits;
  assert.ok(group === "known" || group === "global");
  assert.ok(Number.isInteger(Number(name)) && Object.hasOwn(cases, name));
  console.log(JSON.stringify(runCase(cases[name], limits, { out, encoding: modes[encoding] }), null, 2));
} else if (mode === undefined) console.log(JSON.stringify(replay(), null, 2));
else throw new Error("Use --sources CASE, --search GROUP INDEX ENCODING OUTPUT_DIRECTORY, or omit the option for evidence replay");