import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "./frontier-packet.mjs";

const { cases: [problem] } = JSON.parse(readFileSync(new URL("suite.json", import.meta.url), "utf8"));
const { width, steps, sources, targets, ordinary_cost, swap, unreachable_deviation, expected } = problem;
const spots = Array.from({ length: width }, (_, position) => position);
const base = {
  schema_version: "truth-harness.layered-routing-query.v0",
  widths: Array(steps + 1).fill(width),
  sources,
  targets,
  transitions: Array.from({ length: steps }, () => spots.flatMap(from => [
    [from, from, ordinary_cost], [from, (from + 1) % width, ordinary_cost]
  ]))
};

function addArc(query, { layer, arc }) {
  const extended = structuredClone(query);
  extended.transitions[layer].push(arc);
  return extended;
}

function compare(query, paths) {
  const raw = JSON.stringify(query);
  const query_sha256 = createHash("sha256").update(raw).digest("hex");
  const witness = paths && JSON.stringify({
    schema_version: "truth-harness.layered-routing-witness.v0", query_sha256, paths
  });
  const certificate = frontierPacket(query, query_sha256);
  const frontier = checkLayeredRoutingCertificate(raw, certificate);
  const invariant = replayCyclicOrderRouting(raw, witness);
  assert.equal(frontier.status, "accepted");
  assert.equal(invariant.status, "accepted");
  assert.equal(frontier.query_sha256, invariant.query_sha256);
  return {
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    peak_layer_states: Math.max(...frontier.frontier_sizes),
    frontier_certificate_bytes: Buffer.byteLength(certificate),
    invariant_witness_bytes: witness ? Buffer.byteLength(witness) : 0,
    frontier,
    invariant
  };
}

const weighted = addArc(base, swap);
const primary = compare(weighted, problem.upper_witness);
assert.equal(primary.frontier.objective, expected.optimum);
assert.equal(primary.invariant.objective, expected.optimum);
assert.equal(primary.invariant.cost_floor, expected.independent_lower_bound);
assert(primary.frontier_state_entries > primary.invariant.joint_states_enumerated);

const withoutSwap = compare(base);
assert.equal(withoutSwap.frontier.conclusion, expected.without_swap);
assert.equal(withoutSwap.invariant.conclusion, expected.without_swap);

assert(!sources.includes(unreachable_deviation.arc[0]) && unreachable_deviation.layer === 0);
const cheaperDeviation = compare(addArc(weighted, unreachable_deviation), problem.upper_witness);
assert.equal(cheaperDeviation.frontier.objective, expected.optimum);
assert.equal(cheaperDeviation.invariant.conclusion, "bounded");
assert.equal(cheaperDeviation.invariant.lower_bound, expected.unreachable_deviation_lower_bound);
assert.equal(cheaperDeviation.invariant.upper_bound, expected.optimum);

console.log(JSON.stringify({
  case: problem.id,
  status: "replayed",
  primary,
  without_swap: withoutSwap,
  unreachable_deviation: cheaperDeviation
}, null, 2));
