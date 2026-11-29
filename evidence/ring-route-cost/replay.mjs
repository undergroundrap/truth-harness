import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { ringQuery, witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "eadad34202143af0d154a16664d662e19f26548afa7b728a9b282664ade96221");
const suite = JSON.parse(frozen);
const wholeRoute = { routeCostSurcharge: true };

function makeGraph(problem) {
  const graph = ringQuery({ ...problem, deviations: [] });
  if (problem.stay_only) {
    graph.transitions = graph.transitions.map(arcs => arcs.filter(([from, to]) => from === to));
  }
  for (const { layer, arc } of problem.repriced_arcs ?? []) {
    const index = graph.transitions[layer].findIndex(([from, to]) => from === arc[0] && to === arc[1]);
    assert(index >= 0);
    graph.transitions[layer][index] = arc;
  }
  for (const { layer, arc } of problem.extra_arcs) graph.transitions[layer].push(arc);
  return graph;
}

function individualOracle(graph, label) {
  const width = graph.widths[0];
  const minima = [null, null];
  let acceptedPaths = 0;
  function explore(layer, from, cost, deviations) {
    if (layer === graph.transitions.length) {
      if (from !== graph.targets[label]) return;
      const mode = Number(deviations > 0);
      if (minima[mode] === null || cost < minima[mode]) minima[mode] = cost;
      acceptedPaths++;
      return;
    }
    for (const [origin, to, amount] of graph.transitions[layer]) {
      if (origin !== from) continue;
      const clockwiseDistance = (to + width - origin) % width;
      explore(layer + 1, to, cost + BigInt(amount), deviations + Number(clockwiseDistance > 1));
    }
  }
  explore(0, graph.sources[label], 0n, 0);
  return { ordinary: minima[0]?.toString() ?? null, deviating: minima[1]?.toString() ?? null, paths: acceptedPaths };
}

function compare(problem) {
  const graph = makeGraph(problem);
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, problem.upper_witness);
  const baseline = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, baseline);
  const weighted_arcs = replayCyclicOrderRouting(raw, witness, { weightedSurcharge: true });
  const whole_route = replayCyclicOrderRouting(raw, witness, wholeRoute);
  const individual_paths = graph.sources.map((_, label) => individualOracle(graph, label));
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.objective, problem.expected.optimum);
  for (const bound of [weighted_arcs, whole_route]) {
    assert.equal(bound.status, "accepted");
    assert.equal(bound.query_sha256, frontier.query_sha256);
    assert.equal(bound.upper_bound, frontier.objective);
    assert.equal(bound.joint_states_enumerated, 0);
  }
  assert.equal(weighted_arcs.lower_bound, problem.expected.weighted_arc_lower);
  assert.equal(whole_route.conclusion, "optimal");
  assert.equal(whole_route.objective, frontier.objective);
  assert.equal(whole_route.cost_floor, problem.expected.whole_independent_floor);
  assert.equal(whole_route.weighted_surcharge.deletion_cost, problem.expected.whole_surcharge);
  assert.deepEqual(whole_route.route_costs.label_minima, individual_paths.map(({ ordinary, deviating }) => ({ ordinary, deviating })));
  return {
    id: problem.id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(baseline),
    upper_witness_bytes: Buffer.byteLength(witness),
    whole_lower_certificate_bytes: 0,
    frontier, individual_paths, weighted_arcs, whole_route
  };
}

const cases = suite.cases.map(compare);
const control = suite.unreachable_control;
const missing = makeGraph(suite.cases.find(problem => problem.id === control.case));
const [from, to] = control.remove_endpoints;
missing.transitions[control.layer] = missing.transitions[control.layer]
  .filter(([origin, destination]) => origin !== from || destination !== to);
const missingRaw = JSON.stringify(missing);
const disconnected = replayCyclicOrderRouting(missingRaw, undefined, wholeRoute);
const disconnectedFrontier = checkLayeredRoutingCertificate(missingRaw, frontierPacket(missing, sha256(missingRaw)));
assert.equal(disconnected.status, "accepted");
assert.equal(disconnected.conclusion, "infeasible");
assert.equal(disconnected.reason, "no_independent_route");
assert.equal(disconnected.label, control.expected_label);
assert.equal(disconnectedFrontier.status, "accepted");
assert.equal(disconnectedFrontier.conclusion, "infeasible");
const disconnected_control = { whole_route: disconnected, frontier: disconnectedFrontier };

const tamper = suite.tampered_witness;
const original = suite.cases.find(problem => problem.id === tamper.case);
const bad = structuredClone(original.upper_witness);
bad[tamper.pair][tamper.layer] = tamper.position;
const raw = JSON.stringify(makeGraph(original));
const rejected_witness = replayCyclicOrderRouting(raw, witnessPacket(sha256(raw), bad), wholeRoute);
assert.equal(rejected_witness.status, "rejected");
assert.deepEqual(rejected_witness.failure, tamper.expected_failure);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, disconnected_control, rejected_witness }, null, 2));
