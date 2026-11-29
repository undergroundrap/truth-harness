import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "6e659aaadb97ec09a45ce09a7cea75565e70e2a7ba7f0742b14a982b9d93e0d2");
const suite = JSON.parse(frozen);

function pricePacket(query_sha256, prices) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-vertex-prices.v0", query_sha256, prices });
}

function compare(problem) {
  const raw = JSON.stringify(problem.query);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, problem.upper_witness);
  const prices = pricePacket(digest, problem.prices);
  const baseline = frontierPacket(problem.query, digest);
  const frontier = checkLayeredRoutingCertificate(raw, baseline);
  const whole_route = replayCyclicOrderRouting(raw, witness, { routeCostSurcharge: true });
  const priced = replayCyclicOrderRouting(raw, witness, { vertexPricesRaw: prices });
  const expected = problem.expected;
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.objective, expected.objective);
  for (const bound of [whole_route, priced]) {
    assert.equal(bound.status, "accepted");
    assert.equal(bound.query_sha256, frontier.query_sha256);
    assert.equal(bound.upper_bound, frontier.objective);
    assert.equal(bound.joint_states_enumerated, 0);
  }
  assert.equal(whole_route.lower_bound, expected.whole_lower);
  assert.equal(priced.cost_floor, expected.priced_independent_lower);
  assert.equal(priced.weighted_surcharge.deletion_cost, expected.priced_deletion_cost);
  assert.equal(priced.conclusion, "optimal");
  assert.equal(priced.objective, expected.objective);
  return {
    id: problem.id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(baseline),
    witness_bytes: Buffer.byteLength(witness),
    vertex_price_certificate_bytes: Buffer.byteLength(prices),
    frontier, whole_route, priced
  };
}

const cases = suite.cases.map(compare);
const tamper = suite.tampered_witness;
const original = suite.cases.find(problem => problem.id === tamper.case);
const raw = JSON.stringify(original.query);
const digest = sha256(raw);
const [[layer, vertex, amount]] = original.prices;
const controls = {
  wrong_query: [pricePacket("0".repeat(64), original.prices), { condition: "price_query_digest_mismatch" }],
  negative_amount: [pricePacket(digest, [[layer, vertex, "-1"]]), "invalid_vertex_price_shape"],
  duplicate_position: [pricePacket(digest, [...original.prices, ...original.prices]),
    { condition: "duplicate_price_vertex", layer, vertex }],
  source_layer: [pricePacket(digest, [[0, vertex, amount]]), { condition: "price_vertex_out_of_range", layer: 0, vertex }]
};
const rejected_prices = Object.fromEntries(suite.rejected_price_cases.map(name => {
  const [vertexPricesRaw, expected] = controls[name];
  const verdict = replayCyclicOrderRouting(raw, undefined, { vertexPricesRaw });
  if (typeof expected === "string") {
    assert.equal(verdict.status, "invalid");
    assert.equal(verdict.error, expected);
  } else {
    assert.equal(verdict.status, "rejected");
    assert.deepEqual(verdict.failure, expected);
  }
  return [name, verdict];
}));
const badPaths = structuredClone(original.upper_witness);
badPaths[tamper.pair][tamper.layer] = tamper.position;
const rejected_witness = replayCyclicOrderRouting(raw, witnessPacket(digest, badPaths),
  { vertexPricesRaw: pricePacket(digest, original.prices) });
assert.equal(rejected_witness.status, "rejected");
assert.deepEqual(rejected_witness.failure, tamper.expected_failure);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, rejected_prices, rejected_witness }, null, 2));
