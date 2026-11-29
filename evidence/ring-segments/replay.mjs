import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { vertexPricePacket } from "../../tools/ring-vertex-prices.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const strictRead = (path, expected) => {
  const bytes = read(path);
  assert.equal(sha256(bytes), expected);
  return JSON.parse(bytes);
};
const suite_sha256 = "5ca46adf276316a9e02cb0b8644c206503fd5ca52b423dbf8fddf6ef1e459b94";
const suite = strictRead("suite.json", suite_sha256);
const base = strictRead(suite.base_source, suite.base_sha256).cases.find(({ id }) => id === suite.base_case);
const priorTree = strictRead("../ring-vertex-splits/policies.json",
  "7c075fc5d44076a69a2cc1f5158a6f883a43aea8e059ef887c964361004577da").cases.find(({ id }) => id === base.id).tree;

function buildBlock(block) {
  const { labels, toll } = block;
  const positions = suite.permanent_positions;
  const hold = base.bypass.slice();
  const tollLayer = suite.bypass_reuses_first_cheap_arrival ? 1 : 0;
  if (tollLayer === 1) hold[1] = base.tracks[0][1];
  const tracks = [...base.tracks, hold];
  const length = hold.length - 1;
  const active = labels.map(label => positions[label]);
  const lanes = [...active, ...suite.vacant_positions];
  const maps = [new Map(base.sources.map((position, i) => [position, active[i]]))];
  for (let layer = 1; layer < length; layer++) {
    const used = [...new Set(tracks.map(path => path[layer]))].sort((a, b) => a - b);
    assert.ok(used.length <= lanes.length);
    maps.push(new Map(used.map((position, i) => [position, lanes[i]])));
  }
  maps.push(new Map(base.targets.map((position, i) => [position, active[i]])));
  const inactive = positions.filter((_, label) => !labels.includes(label));
  const transitions = Array.from({ length }, (_, layer) => {
    const byEndpoints = new Map(inactive.map(position => [position + "," + position, [position, position, "0"]]));
    for (const path of tracks) {
      const from = maps[layer].get(path[layer]);
      const to = maps[layer + 1].get(path[layer + 1]);
      const cost = path === hold && layer === tollLayer ? toll : "0";
      const key = [from, to].join(",");
      const arc = [from, to, cost];
      if (byEndpoints.has(key)) assert.deepEqual(byEndpoints.get(key), arc);
      byEndpoints.set(key, arc);
    }
    return [...byEndpoints.values()];
  });
  const query = {
    schema_version: "truth-harness.layered-routing-query.v0",
    widths: Array(length + 1).fill(suite.width), sources: positions, targets: positions, transitions
  };
  const paths = activePaths => positions.map((position, label) => {
    const rank = labels.indexOf(label);
    if (rank === -1) return Array(length + 1).fill(position);
    const path = activePaths[rank];
    return path.map((position, layer) => maps[layer].get(position));
  });
  const witness = paths([hold, base.upper_witness[1]]);
  const colliding = paths(base.mixture[0].paths);
  const tree = priorTree.map(node => node && [node[0], maps[node[0]].get(node[1]), labels[node[2]]]);
  return { query, witness, colliding, tree };
}


function segmentedPacket(query_sha256, cuts, trees) {
  return JSON.stringify({
    schema_version: "truth-harness.layered-routing-segmented-splits.v0", query_sha256, cuts, trees
  });
}

function prepare(problem) {
  const parts = problem.blocks.map(buildBlock);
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
