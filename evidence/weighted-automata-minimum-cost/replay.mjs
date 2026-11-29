import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const suiteBytes = readFileSync(new URL("suite.json", import.meta.url));
const cancellationBytes = readFileSync(new URL("cancelling-case.json", import.meta.url));
assert.equal(sha256(suiteBytes), "b711881614838d87902fdc01429fe63872ae2abe67febb63e1fcae017db11454");
assert.equal(sha256(cancellationBytes), "1dfe8cc9f859daa8c17cdfcd6ba4da90fbd47e25d8cd0241f637a82918c8ea3c");
const suite = JSON.parse(suiteBytes);
const cancellation = JSON.parse(cancellationBytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));

function queryFor({ alphabet, letter_costs, left, right }) {
  return structuredClone({ schema_version: "truth-harness.weighted-automata-equivalence.v0",
    alphabet, letter_costs, left, right });
}

function measure(query, oracle, expected) {
  const queryRaw = JSON.stringify(query);
  const found = findWeightedAutomataCertificate(queryRaw);
  assert.equal(found.status, "accepted");
  const certificateRaw = JSON.stringify(found.certificate);
  const replay = replayWeightedAutomata(queryRaw, certificateRaw);
  assert.deepEqual(replay, found.verification);
  assert.equal(replay.conclusion, "inequivalent");
  const independent = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8",
    input: JSON.stringify({ query, oracle, cap: expected.minimum_cost }) }));
  for (const [property, value] of Object.entries(expected)) {
    assert.deepEqual(independent[property], value, property);
    if (["minimum_cost", "word", "left_value", "right_value"].includes(property)) {
      assert.deepEqual(replay[property], value, property);
    }
  }
  return { certificate: found.certificate, certificate_bytes: Buffer.byteLength(certificateRaw),
    discovery_work: found.work, replay, oracle: independent };
}

const cases = [...suite.cases, cancellation].map(frozen => ({
  id: frozen.id,
  ...measure(queryFor(frozen), frozen === cancellation ? "exhaustive-walks" : "support-dijkstra", frozen.expected)
}));
const [shorter, free] = suite.cases;
const query = queryFor(shorter);
const zeroCase = queryFor(free);
const zero = suite.controls.zero_minimum;
zeroCase.left.transitions[zeroCase.alphabet.indexOf(zero.letter)][zero.row] = zero.values;
const largeCase = queryFor(shorter);
const large = suite.controls.large_letter;
largeCase.letter_costs[largeCase.alphabet.indexOf(large.letter)] = large.cost;
const controls = {
  zero_minimum: measure(zeroCase, "support-dijkstra",
    { minimum_cost: zero.minimum_cost, word: ["z"], left_value: "1", right_value: "0" }),
  large_letter: measure(largeCase, "support-dijkstra", shorter.expected)
};
assert.equal(controls.zero_minimum.replay.basis_rows, 0);

const baseline = cases[0].certificate;
const noClosure = structuredClone(baseline);
noClosure.transition_coordinates[1][0] = null;
const badSupport = structuredClone(baseline);
badSupport.tags[1] = "3";
const negative = queryFor(shorter);
negative.letter_costs[0] = "-1";
const rejectedCases = {
  wrong_cost: [query, { ...baseline, cost: "5" }, "rejected", "word_cost"],
  missing_low_transition: [query, noClosure, "rejected", "missing_cost_transition"],
  excessive_coordinate_cost: [query, badSupport, "rejected", "transition_cost_support"],
  negative_letter_cost: [negative, baseline, "invalid", "invalid_query_shape"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [model, certificate, status, condition] = rejectedCases[name];
  const receipt = replayWeightedAutomata(JSON.stringify(model), JSON.stringify(certificate));
  assert.equal(receipt.status, status);
  assert.equal(receipt.failure?.condition ?? receipt.error, condition);
  return [name, receipt];
}));
const ordinary = queryFor(shorter);
delete ordinary.letter_costs;
const lengthOnly = findWeightedAutomataCertificate(JSON.stringify(ordinary));
assert.equal(lengthOnly.status, "accepted");
assert.deepEqual(lengthOnly.certificate.word, shorter.expected.shortest_word);
assert.equal(lengthOnly.verification.minimum_cost, undefined);

console.log(JSON.stringify({ status: "replayed", suite_sha256: sha256(suiteBytes),
  cancellation_sha256: sha256(cancellationBytes), cases, controls, rejections,
  length_only: { word: lengthOnly.certificate.word, discovery_work: lengthOnly.work } }, null, 2));
