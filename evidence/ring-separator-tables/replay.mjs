import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { buildBlock, suite as baseSuite, suite_sha256 as baseDigest } from "../ring-segments/fixtures.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "5fb335d7e00ade4990ac5122f93bd689f6dbc3b831cfe49d658b9be93d77795b");
const suite = JSON.parse(frozen);
assert.equal(suite.base_sha256, baseDigest);
assert.equal(sha256(readFileSync(new URL(suite.base_source, import.meta.url))), baseDigest);
const continuation = baseSuite.cases.find(problem => problem.id === suite.cases[0].id);
const holdout = suite.cases.find(problem => problem.kind === "holdout");
const positions = baseSuite.permanent_positions;
const leaf = [null];

function packet(query_sha256, cuts, matrices) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-separator-table.v0",
    query_sha256, cuts, matrices });
}

function setup(problem) {
  if (problem.kind === "continuation") {
    const parts = continuation.blocks.map(block => buildBlock(block));
    const paths = positions.map((source, label) => [source, ...parts.flatMap(part => part.witness[label].slice(1))]);
    return {
      query: parts[0].query, paths, cuts: continuation.cuts,
      transitions: parts.flatMap(part => part.query.transitions),
      matrices: parts.map(part => [part.tree])
    };
  }
  const first = buildBlock(holdout.blocks[0], holdout.cheap_flip_tracks);
  const suffix = problem.flip_costs.map(([forward, backward]) =>
    [...positions.map(vertex => [vertex, vertex, "0"]), [0, 1, forward], [1, 0, backward]]);
  const prefix = problem.kind === "signed-control" ? first.flip : first.witness;
  const finish = paths => positions.map((source, label) => [...paths[label], source, source]);
  return {
    query: first.query, paths: finish(prefix), colliding: finish(first.colliding),
    cuts: holdout.cuts, transitions: [...first.query.transitions, ...suffix],
    matrices: [[first.tree, leaf], [leaf, leaf, leaf, leaf], [leaf, leaf]]
  };
}

function prepare(problem) {
  const { query, paths, colliding, cuts, transitions, matrices } = setup(problem);
  const graph = { ...query, widths: Array(transitions.length + 1).fill(baseSuite.width), transitions };
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  return {
    graph, raw, digest, cuts, matrices, matrixRaw: packet(digest, cuts, matrices),
    witness: witnessPacket(digest, paths),
    colliding: colliding && witnessPacket(digest, colliding)
  };
}

function checkLocalOracle(graph, { interfaces, segment_costs }) {
  let total = 0;
  for (const [index, from] of interfaces.slice(0, -1).entries()) {
    const to = interfaces[index + 1];
    const values = from.states.flatMap(sources => to.states.map(targets => {
      const subgraph = {
        ...graph, widths: graph.widths.slice(from.layer, to.layer + 1), sources, targets,
        transitions: graph.transitions.slice(from.layer, to.layer)
      };
      const raw = JSON.stringify(subgraph);
      const exact = checkLayeredRoutingCertificate(raw, frontierPacket(subgraph, sha256(raw)));
      assert.equal(exact.status, "accepted");
      return exact.objective ?? null;
    }));
    assert.deepEqual(values, segment_costs[index]);
    total += values.length;
  }
  return total;
}

const prepared = suite.cases.map(prepare);
const cases = suite.cases.map(({ id, expected }, index) => {
  const { graph, raw, digest, witness, matrixRaw } = prepared[index];
  const completeRaw = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, completeRaw);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.conclusion, "optimal");
  assert.equal(frontier.objective, expected.optimum);
  const replay = replayCyclicOrderRouting(raw, witness, { vertexSplitsRaw: matrixRaw });
  assert.equal(replay.status, "accepted");
  assert.equal(replay.conclusion, "optimal");
  assert.equal(replay.objective, frontier.objective);

  const { interfaces, segment_costs } = replay.interface_tables;
  assert.deepEqual(interfaces.map(cut => cut.states.length), expected.interface_sizes);
  if (expected.segment_tables) assert.deepEqual(segment_costs, expected.segment_tables);
  const separate_minima_sum = segment_costs.reduce((sum, row) => {
    const min = row.map(BigInt).reduce((lowest, next) => next < lowest ? next : lowest);
    return sum + min;
  }, 0n).toString();
  if (expected.separate_minima_sum !== undefined) assert.equal(separate_minima_sum, expected.separate_minima_sum);
  const local_frontier_checks = checkLocalOracle(graph, replay.interface_tables);
  return {
    id, separate_minima_sum, local_frontier_checks,
    certificate_bytes: Buffer.byteLength(matrixRaw),
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, count) => sum + count, 0),
    frontier_certificate_bytes: Buffer.byteLength(completeRaw),
    frontier, replay
  };
});

const { raw, digest, witness, colliding, cuts, matrices, matrixRaw } = prepared[1];
const bad = first => [first, ...matrices.slice(1)];
const controls = {
  missing_interface_pair: [packet(digest, cuts, bad([matrices[0][0]])), "split_interface_matrix_size"],
  extra_interface_pair: [packet(digest, cuts, bad([...matrices[0], leaf])), "split_interface_matrix_size"],
  wrong_digest: [packet("0".repeat(64), cuts, matrices), "split_query_digest_mismatch"],
  invalid_tree: [packet(digest, cuts, bad([matrices[0][0], [[0, 0, 0], null, null]])), "split_interior_layer"],
  invalid_cut: [packet(digest, [0, cuts[1]], matrices), "split_interior_cut"],
  colliding_witness: [matrixRaw, "witness_positions", colliding]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [policy, condition, upper = witness] = controls[name];
  const checked = replayCyclicOrderRouting(raw, upper, { vertexSplitsRaw: policy });
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, condition);
  return [name, checked];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, rejections }, null, 2));
