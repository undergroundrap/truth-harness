import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { prepareRupProof, sha256 } from "../../tools/rup-proof.mjs";
import { checkSortingNetwork, prepareOneStepProof, selectOneStepInputs } from "../../tools/sorting-network-proof.mjs";
import { searchDeletionNeighborhood } from "../../tools/sorting-network-search.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const frozen = read("frozen.json");
const searchPlan = read("search-plan.json");
const controls = read("controls.json");
assert.equal(sha256(frozen), "d573c71be722ab59a11922526975f19c5825281ece9a1acebf6b9fd616950ddc");
assert.equal(sha256(searchPlan), "45b6224a9cfcac4987da60a361ef020152b54bb0e5dbbdb9b5edc2a5a6ba8946");
assert.equal(sha256(controls), "26a12320f5eb7d57e131970d4a1da9e48028fd386cc87c3c04d5465f5a72cfe8");
const { cases } = JSON.parse(frozen);
const plan = JSON.parse(searchPlan);
const wrongFormula = JSON.parse(controls);
const find = key => {
  const item = cases.find(entry => entry.key === key);
  assert.ok(item, key);
  return item;
};
const nine = find("sorting-network/published-9-size-25");
const ten = find("sorting-network/published-10-size-29");
const baseline = find(plan.baseline);
const nineLower = find("sorting-network/published-9-size-lower-bound");
const units = find("sat/contradictory-units-valid-lrat");
const invalid = find("sat/contradictory-units-invalid-lrat");
const scopes = {
  nine: [nine, nineLower.fallback.prefixComparators],
  ten: [ten, ten.transfer.prefixComparators],
  fourteen: [baseline, plan.proofScope.prefixComparators]
};

function scopeProof(name) {
  const [item, length] = scopes[name];
  const prefix = item.layers.flat().slice(0, length);
  const testedWords = selectOneStepInputs(item.wires, prefix);
  const proof = prepareOneStepProof(item.wires, prefix, testedWords, read(`${name}.cnf`), read(`${name}.lrat`));
  return { theorem: "one_step_bound", ...proof, key: item.key, prefixComparators: length,
    maxComparators: length + 1, testedWords, actions: 1 + item.wires * (item.wires - 1) / 2 };
}

function sources(name) {
  if (Object.hasOwn(scopes, name)) return scopeProof(name);
  if (name === "units") {
    assert.equal(read("units.lrat"), units.lrat);
    return { theorem: "rup_unsat", ...prepareRupProof(units.dimacs, units.lrat) };
  }
  if (name === "invalid") return { theorem: "rup_unsat", ...prepareRupProof(invalid.dimacs, invalid.lrat) };
  if (name === "wrong-formula") return { theorem: "rup_unsat", ...prepareRupProof(wrongFormula.dimacs, units.lrat) };
  throw new Error("Unknown sorting-network proof case");
}

function exactOracle(wires, network) {
  for (let input = 0; input < 2 ** wires; input++) {
    const board = Array.from({ length: wires }, (_, i) => (input >> i) & 1);
    for (const [i, j] of network) if (board[i] > board[j]) [board[i], board[j]] = [board[j], board[i]];
    if (board.some((bit, i) => i > 0 && board[i - 1] > bit)) return false;
  }
  return true;
}

function replaySearch() {
  const result = searchDeletionNeighborhood(baseline.wires, baseline.layers.flat(), plan);
  assert.equal(result.scheduled, plan.deletions * (1 + plan.replacementsPerDeletion));
  assert.equal(result.scheduled, plan.maxCandidateEvaluations);
  if (result.solution) assert.ok(exactOracle(baseline.wires, result.solution));
  return result;
}

function replay() {
  const constructions = cases.filter(item => item.layers).map(item => {
    const network = item.layers.flat();
    const result = checkSortingNetwork(item.wires, network);
    assert.deepEqual(result, item.expected, item.key);
    assert.equal(exactOracle(item.wires, network), result.sorts, item.key);
    return { key: item.key, ...result };
  });
  const recordedProofs = Object.fromEntries(["units", ...Object.keys(scopes)].map(name => {
    const { challenge, solution, theorem, ...scope } = sources(name);
    const receipt = JSON.parse(read(`${name}-receipt.json`));
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.trust, "proved");
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.equal(receipt.theorem, theorem);
    assert.equal(receipt.challenge_sha256, sha256(challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(solution));
    return [name, { ...scope, receipt }];
  }));
  const search = replaySearch();
  assert.deepEqual(search, JSON.parse(read("search-result.json")));
  const recordedFullNine = JSON.parse(read("full-nine/receipt.json"));
  assert.equal(recordedFullNine.key, nineLower.key);
  assert.equal(recordedFullNine.claim.wires, nineLower.wires);
  assert.equal(recordedFullNine.claim.lowerBound, nineLower.maxComparators + 1);
  assert.equal(recordedFullNine.replay.answer, "Just (9,25)");
  const gz = readFileSync(new URL("full-nine/proof.bin.gz", import.meta.url));
  assert.equal(gz.length, recordedFullNine.certificate.gzipBytes);
  assert.equal(sha256(gz), recordedFullNine.certificate.gzipSha256);
  const certificate = gunzipSync(gz, { maxOutputLength: recordedFullNine.certificate.bytes });
  assert.equal(certificate.length, recordedFullNine.certificate.bytes);
  assert.equal(sha256(certificate), recordedFullNine.certificate.sha256);
  return { status: "replayed", constructions, recordedProofs, recordedFullNine, search, research: {
    key: plan.target, status: search.solution ? "candidate" : "unresolved"
  } };
}

const [mode, name] = process.argv.slice(2);
let result;
if (mode === "--sources") result = sources(name);
else if (mode === "--search") result = replaySearch();
else if (mode === undefined) result = replay();
else throw new Error("Use --sources CASE, --search, or omit the flag for the exact replay");
console.log(JSON.stringify(result, null, mode === "--sources" ? 0 : 2));
