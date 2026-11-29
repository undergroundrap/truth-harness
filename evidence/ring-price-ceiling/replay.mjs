import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { replayVertexPriceCeiling } from "../../tools/ring-price-ceiling.mjs";
import { vertexPricePacket } from "../../tools/ring-vertex-prices.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "793f494142d00318c11679667a4e109c5cf4980142608e82e18c8249a463088f");
const suite = JSON.parse(frozen);

function graphOf(problem, includeBypass) {
  const { width, sources, targets, tracks } = problem;
  const paths = includeBypass ? [...tracks, problem.bypass] : tracks;
  const transitions = Array.from({ length: tracks[0].length - 1 }, (_, layer) => {
    const arcs = new Map();
    for (const path of paths) {
      const from = path[layer];
      const to = path[layer + 1];
      const cost = path === problem.bypass && layer === 0 ? problem.bypass_cost : "0";
      arcs.set(`${from},${to}`, [from, to, cost]);
    }
    return [...arcs.values()];
  });
  return { schema_version: "truth-harness.layered-routing-query.v0",
    widths: Array(transitions.length + 1).fill(width), sources, targets, transitions };
}

function mixturePacket(query_sha256, families) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-price-ceiling.v0", query_sha256, families });
}

const cases = suite.cases.map(problem => {
  const graph = graphOf(problem, true);
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, problem.upper_witness);
  const packet = mixturePacket(digest, problem.mixture);
  const frontierRaw = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, frontierRaw);
  const zero_price = replayCyclicOrderRouting(raw, witness, { vertexPricesRaw: vertexPricePacket(digest, []) });
  const ceiling = replayVertexPriceCeiling(raw, packet);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.conclusion, "optimal");
  assert.equal(frontier.objective, problem.expected.optimum);
  assert.equal(zero_price.status, "accepted");
  assert.equal(zero_price.lower_bound, problem.expected.unpriced_lower);
  assert.equal(zero_price.upper_bound, frontier.objective);
  assert.equal(ceiling.status, "accepted");
  assert.equal(ceiling.integer_ceiling, problem.expected.price_ceiling);
  assert.equal(zero_price.lower_bound, ceiling.integer_ceiling);
  const cheap = graphOf(problem, false);
  const cheapRaw = JSON.stringify(cheap);
  const without_bypass = checkLayeredRoutingCertificate(cheapRaw, frontierPacket(cheap, sha256(cheapRaw)));
  assert.equal(without_bypass.status, "accepted");
  assert.equal(without_bypass.conclusion, problem.expected.without_bypass);
  return {
    id: problem.id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(frontierRaw),
    mixture_certificate_bytes: Buffer.byteLength(packet),
    witness_bytes: Buffer.byteLength(witness),
    frontier, zero_price, ceiling, without_bypass
  };
});

const original = suite.cases[0];
const raw = JSON.stringify(graphOf(original, true));
const digest = sha256(raw);
const family = original.mixture[0];
const wrongTarget = structuredClone(family);
wrongTarget.paths[0][wrongTarget.paths[0].length - 1] = original.sources[0];
const prior = JSON.parse(readFileSync(new URL("../ring-vertex-prices/suite.json", import.meta.url)));
const missed = suite.missed_changed_triple;
const changedRaw = JSON.stringify(prior.cases.find(problem => problem.id === missed.case).query);
const controls = {
  wrong_query: [raw, mixturePacket("0".repeat(64), original.mixture), "mixture_query_digest_mismatch"],
  over_capacity: [raw, mixturePacket(digest, [family, family]), "average_vertex_capacity"],
  wrong_path_target: [raw, mixturePacket(digest, [wrongTarget]), "witness_terminals_or_dimensions"],
  missed_changed_triple: [changedRaw, mixturePacket(sha256(changedRaw), [{ weight: "1", paths: missed.paths }]),
    "missed_changed_triple"],
  invalid_weight: [raw, mixturePacket(digest, [{ ...family, weight: "0" }]), "invalid_mixture_shape"]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [query, packet, expected] = controls[name];
  const result = replayVertexPriceCeiling(query, packet);
  if (name === "invalid_weight") {
    assert.equal(result.status, "invalid");
    assert.equal(result.error, expected);
  } else {
    assert.equal(result.status, "rejected");
    assert.equal(result.failure.condition, expected);
  }
  return [name, result];
}));

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, rejections }, null, 2));
