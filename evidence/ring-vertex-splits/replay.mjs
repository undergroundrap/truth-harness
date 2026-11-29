import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { vertexPricePacket } from "../../tools/ring-vertex-prices.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const frozen = read("suite.json");
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "2bb85d2097f4c01338eb6a6c9f266b0b4de2c9e72f3ed3926213edb1f6e54459");
const suite = JSON.parse(frozen);
const precedent = read(suite.continuation.source);
assert.equal(sha256(precedent), suite.continuation.source_sha256);
const original = JSON.parse(precedent).cases.find(problem => problem.id === suite.continuation.id);
const policies = new Map(JSON.parse(read("policies.json")).cases.map(({ id, tree }) => [id, tree]));

function trackTransitions(tracks) {
  return Array.from({ length: tracks[0].path.length - 1 }, (_, layer) => {
    const byEndpoints = new Map();
    for (const { path, cost } of tracks) {
      const key = [path[layer], path[layer + 1]].join(",");
      const arc = [path[layer], path[layer + 1], layer === 0 ? cost : "0"];
      if (byEndpoints.has(key)) assert.deepEqual(byEndpoints.get(key), arc);
      byEndpoints.set(key, arc);
    }
    return [...byEndpoints.values()];
  });
}

function graphOf(holdout, includeBypass = true) {
  const { width, sources, targets, tracks, bypass, bypass_cost } = structuredClone(original);
  const paths = tracks.map(path => ({ path, cost: "0" }));
  if (includeBypass) paths.push({ path: bypass, cost: bypass_cost });
  if (holdout) {
    paths.push({ path: holdout.third_prefix, cost: "0" });
    sources.push(holdout.third_prefix[0]);
    targets.push(holdout.third_prefix.at(-1));
  }
  const transitions = trackTransitions(paths);
  if (holdout) transitions.push(...trackTransitions(holdout.suffixes));
  return { schema_version: "truth-harness.layered-routing-query.v0",
    widths: Array(transitions.length + 1).fill(width), sources, targets, transitions };
}

function splitPacket(query_sha256, tree) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-vertex-splits.v0", query_sha256, tree });
}

function singleSplitMaximum(graph, replay) {
  let count = 0;
  let maximum;
  for (let layer = 1; layer < graph.widths.length - 1; layer++) {
    for (let vertex = 0; vertex < graph.widths[layer]; vertex++) {
      for (const label of graph.sources.keys()) {
        const checked = replay([[layer, vertex, label], null, null]);
        assert.equal(checked.status, "accepted");
        const lower = BigInt(checked.lower_bound);
        if (maximum === undefined || lower > maximum) maximum = lower;
        count++;
      }
    }
  }
  return { checks: count, lower_bound: String(maximum) };
}

function evaluate(graph, { id, expected, single_split }, paths) {
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = paths && witnessPacket(digest, paths);
  const certificate = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, certificate);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.conclusion, expected.optimal === undefined ? "infeasible" : "optimal");
  assert.equal(frontier.objective, expected.optimal);

  const unconditioned = replayCyclicOrderRouting(raw, witness, { routeCostSurcharge: true });
  assert.equal(unconditioned.status, "accepted");
  assert.equal(unconditioned.lower_bound, expected.unconditioned_lower);
  const packet = splitPacket(digest, policies.get(id));
  const split = replayCyclicOrderRouting(raw, witness, { vertexSplitsRaw: packet });
  assert.equal(split.status, "accepted");
  assert.equal(split.joint_states_enumerated, 0);
  assert.equal(split.conclusion, frontier.conclusion);
  assert.equal(split.objective, frontier.objective);

  let strongest_single_split;
  if (single_split) {
    const replay = tree => replayCyclicOrderRouting(raw, undefined, { vertexSplitsRaw: splitPacket(digest, tree) });
    assert.equal(replay([single_split, null, null]).lower_bound, expected.single_split_lower);
    strongest_single_split = singleSplitMaximum(graph, replay);
    assert.equal(strongest_single_split.lower_bound, expected.single_split_lower);
  }
  return {
    id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(certificate),
    split_certificate_bytes: Buffer.byteLength(packet),
    witness_bytes: witness ? Buffer.byteLength(witness) : 0,
    frontier, unconditioned, strongest_single_split, split
  };
}

const continuation = graphOf(undefined);
const holdout = graphOf(suite.holdout);
const holdoutWitness = [...original.upper_witness, suite.holdout.third_prefix]
  .map((prefix, label) => prefix.concat(suite.holdout.witness_suffixes[label]));
const cases = [
  evaluate(continuation, suite.continuation, original.upper_witness),
  evaluate(graphOf(undefined, false), {
    id: "four-crossing-without-bypass", expected: { unconditioned_lower: "0" }
  }),
  evaluate(holdout, suite.holdout, holdoutWitness)
];

const holdoutRaw = JSON.stringify(holdout);
const holdoutDigest = sha256(holdoutRaw);
const priced = replayCyclicOrderRouting(holdoutRaw, witnessPacket(holdoutDigest, holdoutWitness), {
  vertexSplitsRaw: splitPacket(holdoutDigest, policies.get(suite.holdout.id)),
  vertexPricesRaw: vertexPricePacket(holdoutDigest, [[7, 1, "3"]])
});
assert.equal(priced.status, "accepted");
assert.equal(priced.objective, suite.holdout.expected.optimal);
assert.deepEqual(priced.vertex_splits.leaves, cases.at(-1).split.vertex_splits.leaves);

const raw = JSON.stringify(continuation);
const digest = sha256(raw);
const full = policies.get(suite.continuation.id);
const controls = {
  wrong_digest: [splitPacket("0".repeat(64), full), "split_query_digest_mismatch"],
  missing_branch: [splitPacket(digest, full.slice(0, -1)), "missing_split_branch"],
  extra_branch: [splitPacket(digest, [null, null]), "extra_split_branch"],
  endpoint_split: [splitPacket(digest, [[0, 0, 0], null, null]), "split_interior_layer"],
  wrong_label: [splitPacket(digest, [[2, 0, 2], null, null]), "split_vertex_or_label"],
  colliding_witness: [splitPacket(digest, full), "witness_positions",
    witnessPacket(digest, original.mixture[0].paths)]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [packet, condition, witness] = controls[name];
  const checked = replayCyclicOrderRouting(raw, witness, { vertexSplitsRaw: packet });
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, condition);
  return [name, checked];
}));

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, priced, rejections }, null, 2));
