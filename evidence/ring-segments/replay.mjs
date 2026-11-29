import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { vertexPricePacket } from "../../tools/ring-vertex-prices.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";
import { buildBlock, suite, suite_sha256 } from "./fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function segmentedPacket(query_sha256, cuts, trees) {
  return JSON.stringify({
    schema_version: "truth-harness.layered-routing-segmented-splits.v0", query_sha256, cuts, trees
  });
}

function prepare(problem) {
  const parts = problem.blocks.map(block => buildBlock(block));
  const transitions = parts.flatMap(part => part.query.transitions);
  const graph = { ...parts[0].query, widths: Array(transitions.length + 1).fill(suite.width), transitions };
  const paths = (colliding = false) => graph.sources.map((source, label) =>
    [source, ...parts.flatMap((part, index) => (colliding && index === 0 ? part.colliding : part.witness)[label].slice(1))]);
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, paths());
  const trees = parts.map(part => part.tree);
  return {
    parts, graph, raw, digest, witness, trees, colliding: witnessPacket(digest, paths(true)),
    segmentedRaw: segmentedPacket(digest, problem.cuts, trees)
  };
}

function flatTree(parts) {
  const nodes = [];
  let offset = 0;
  for (const { query, tree } of parts) {
    // Only the final leaf is finite in the reused policy. Replace it with the next block.
    nodes.push(...tree.slice(0, -1).map(node => node && [node[0] + offset, node[1], node[2]]));
    offset += query.transitions.length;
  }
  return [...nodes, null];
}

const prepared = suite.cases.map(prepare);
const cases = suite.cases.map(({ id, cuts, expected }, index) => {
  const { parts, graph, raw, digest, witness, segmentedRaw } = prepared[index];
  const exactRaw = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, exactRaw);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.conclusion, "optimal");
  assert.equal(frontier.objective, expected.optimum);
  const segmented = replayCyclicOrderRouting(raw, witness, { vertexSplitsRaw: segmentedRaw });
  const size = {
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, count) => sum + count, 0),
    frontier_certificate_bytes: Buffer.byteLength(exactRaw),
    segment_certificate_bytes: Buffer.byteLength(segmentedRaw),
    witness_bytes: Buffer.byteLength(witness)
  };
  if (!expected.forced_cuts) {
    assert.equal(segmented.status, "rejected");
    assert.equal(segmented.failure.condition, "split_cut_not_forced");
    assert.equal(segmented.failure.layer, expected.first_ambiguous_layer);
    assert.equal(segmented.failure.label, expected.first_ambiguous_label);
    return { id, ...size, frontier, segmented };
  }
  const unconditioned = replayCyclicOrderRouting(raw, witness, { routeCostSurcharge: true });
  assert.equal(unconditioned.lower_bound, expected.unconditioned_lower);
  const flatRaw = JSON.stringify({
    schema_version: "truth-harness.layered-routing-vertex-splits.v0", query_sha256: digest, tree: flatTree(parts)
  });
  const flat = replayCyclicOrderRouting(raw, witness, { vertexSplitsRaw: flatRaw });
  assert.equal(flat.status, "accepted");
  assert.equal(flat.objective, frontier.objective);
  assert.equal(segmented.status, "accepted");
  assert.equal(segmented.objective, frontier.objective);
  const metrics = segmented.segmented_vertex_splits;
  assert.deepEqual(metrics.cuts.map(cut => cut.layer), cuts);
  assert.deepEqual(metrics.cuts.map(cut => cut.positions), cuts.map(() => suite.permanent_positions));
  assert.deepEqual(metrics.segments.map(part => part.lower_bound), suite.cases[index].blocks.map(block => block.toll));
  assert.equal(segmented.joint_states_enumerated, 0);
  assert.equal(metrics.arc_relaxations < flat.vertex_splits.arc_relaxations,
    expected.segmented_arc_relaxations_less_than_flat);
  return { id, ...size, flat_certificate_bytes: Buffer.byteLength(flatRaw), frontier, unconditioned, flat, segmented };
});

const { raw, digest, witness, trees, colliding, segmentedRaw } = prepared[0];
const { cuts, expected } = suite.cases[0];
const priceAtCut = replayCyclicOrderRouting(raw, witness, {
  vertexSplitsRaw: segmentedRaw, vertexPricesRaw: vertexPricePacket(digest, [[cuts[0], suite.permanent_positions[0], "17"]])
});
assert.equal(priceAtCut.status, "accepted");
assert.equal(priceAtCut.objective, expected.optimum);
const badTrees = [[[cuts[0], 0, 0], null, null], ...trees.slice(1)];
const controls = {
  wrong_digest: [raw, witness, segmentedPacket("0".repeat(64), cuts, trees), "split_query_digest_mismatch"],
  unsorted_cuts: [raw, witness, segmentedPacket(digest, cuts.slice().reverse(), trees), "split_cut_order"],
  endpoint_cut: [raw, witness, segmentedPacket(digest, [0, cuts[1]], trees), "split_interior_cut"],
  nonforced_cut: [prepared[1].raw, prepared[1].witness, prepared[1].segmentedRaw, "split_cut_not_forced"],
  missing_tree: [raw, witness, segmentedPacket(digest, cuts, trees.slice(1)), "split_segment_count"],
  invalid_local_split: [raw, witness, segmentedPacket(digest, cuts, badTrees), "split_interior_layer"],
  colliding_witness: [raw, colliding, segmentedRaw, "witness_positions"]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [query, upper, packet, condition] = controls[name];
  const replay = replayCyclicOrderRouting(query, upper, { vertexSplitsRaw: packet });
  assert.equal(replay.status, "rejected");
  assert.equal(replay.failure.condition, condition);
  return [name, replay];
}));

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, price_at_cut: priceAtCut, rejections }, null, 2));
