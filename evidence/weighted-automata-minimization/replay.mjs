import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataMinimum, replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";

const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "c4b86b4faff808f23289b98ce1f9dfbbc66a1e1925ba22e035c636da50fd172f");
const suite = JSON.parse(frozen);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const version = "truth-harness.weighted-automata-minimization.v0";
const first = { schema_version: version, alphabet: suite.alphabet, model: suite.cases[0].model };
const next = structuredClone(first);
const { initial_index, new_value } = suite.cases[1].edit;
next.model.initial[initial_index] = new_value;
const queries = [first, next].map(query => JSON.stringify(query));

function checked(query) {
  const found = findWeightedAutomataMinimum(query);
  assert.equal(found.status, "accepted");
  const certificate = JSON.stringify(found.certificate);
  const replay = replayWeightedAutomataMinimum(query, certificate);
  assert.deepEqual(replay, found.verification);
  return { certificate: found.certificate, certificate_bytes: Buffer.byteLength(certificate),
    discovery_work: found.work, equivalence_discovery_work: found.equivalence_discovery_work, replay };
}

const cases = suite.cases.map(({ id, expected }, index) => {
  const result = checked(queries[index]);
  const original = JSON.parse(queries[index]).model;
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8",
    input: JSON.stringify({ alphabet: suite.alphabet, original, minimized: result.certificate.minimized,
      minor_words: expected.minor_words }) }));
  assert.equal(oracle.first_mismatch, null);
  assert.equal(oracle.minor_determinant, expected.minor_determinant);
  assert.equal(oracle.reachable_rank, expected.reachable_rank);
  assert.equal(oracle.observable_rank, expected.observable_rank);
  assert.equal(result.discovery_work.forward_rows, oracle.reachable_rank);
  assert.equal(result.discovery_work.backward_columns, oracle.observable_rank);
  assert.equal(result.replay.original_states, expected.original_states);
  assert.equal(result.replay.minimum_states, expected.minimum_states);
  return { id, ...result, oracle };
});

const baseline = cases[0].certificate;
const wrong = structuredClone(baseline);
wrong.minimized.final[0] = "0";
const pair = JSON.stringify({ schema_version: "truth-harness.weighted-automata-equivalence.v0",
  alphabet: suite.alphabet, left: first.model, right: wrong.minimized });
wrong.equivalence.query_sha256 = sha256(pair);
const singular = structuredClone(baseline);
singular.prefixes[1] = singular.prefixes[0];
const tooSmall = structuredClone(baseline);
tooSmall.minimized.initial.pop();
const stale = baseline;
const rejectedCases = {
  wrong_equivalent_model: [queries[0], wrong, "minimized_model_equivalence"],
  singular_minor: [queries[0], singular, "hankel_inverse"],
  claimed_smaller_dimension: [queries[0], tooSmall, "minor_dimensions"],
  stale_query_binding: [queries[1], stale, "query_digest_mismatch"]
};
const rejections = Object.fromEntries(Object.keys(suite.controls).filter(key => key !== "zero_series").map(name => {
  const [query, certificate, condition] = rejectedCases[name];
  const result = replayWeightedAutomataMinimum(query, JSON.stringify(certificate));
  assert.equal(result.status, suite.controls[name] + "ed");
  assert.equal(result.failure.condition, condition);
  return [name, result];
}));
const zero = structuredClone(first);
zero.model.final.fill("0");
const zeroSeries = checked(JSON.stringify(zero));
assert.equal(zeroSeries.replay.minimum_states, 1);
assert.equal(zeroSeries.replay.hankel_minor_order, 0);
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, zero_series: zeroSeries, rejections }, null, 2));
