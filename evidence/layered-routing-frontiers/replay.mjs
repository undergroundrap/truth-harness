import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";

const { cases: [problem] } = JSON.parse(readFileSync(new URL("suite.json", import.meta.url), "utf8"));
const { query, detour, expected } = problem;
const { widths, sources, targets, transitions } = query;
const stepCount = transitions.length;
const arcCosts = transitions.map(arcs => new Map(arcs.map(([from, to, cost]) => [`${from},${to}`, BigInt(cost)])));
assert(arcCosts.every(layer => [...layer.values()].every(cost => cost >= 1n)));

function pathCost(path, row) {
  assert.equal(path.length, widths.length);
  assert.equal(path[0], sources[row]);
  assert.equal(path.at(-1), targets[row]);
  return path.slice(1).reduce((sum, to, step) => sum + arcCosts[step].get(`${path[step]},${to}`), 0n);
}

function disjoint(paths, start, end) {
  for (let layer = start; layer <= end; layer++) {
    assert.equal(new Set(paths.map(path => path[layer])).size, sources.length);
  }
}

// Extend each window's stationary positions to separate full shortest paths.
// The pairs need to be disjoint only over the claimed window.
const windowSize = 3;
assert.equal(problem.window_positions.length, stepCount - windowSize + 1);
const windows = problem.window_positions.map((positions, start) => {
  const end = start + windowSize;
  const paths = sources.map((source, row) => {
    const middle = positions[row];
    const before = (middle - source + 3) % 3, after = (targets[row] - middle + 3) % 3;
    assert(before <= start && after <= stepCount - end);
    return widths.map((_, layer) => layer <= start
      ? (source + Math.min(layer, before)) % 3
      : (middle + Math.min(Math.max(0, layer - end), after)) % 3);
  });
  disjoint(paths, start, end);
  assert.deepEqual(paths.map(pathCost), sources.map(() => BigInt(stepCount)));
  return { start, end, positions, shortest_paths: paths };
});
const independentBound = String(sources.length * stepCount);
assert.equal(independentBound, expected.independent_bound);
disjoint(problem.upper_witness, 0, stepCount);
const witnessCost = String(problem.upper_witness.map(pathCost).reduce((sum, cost) => sum + cost, 0n));

// Without the swap, each full transition is identity or a simultaneous rotation.
// The detour permits one transposition, which maps the rotations onto the other
// three permutations. Their only extra charge is the detour surcharge.
function certificate(model, detourCost) {
  const rotations = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
  const reflections = [[1, 0, 2], [2, 1, 0], [0, 2, 1]];
  return {
    schema_version: "truth-harness.layered-routing-certificate.v0",
    query_sha256: createHash("sha256").update(JSON.stringify(model)).digest("hex"),
    frontiers: widths.map((_, layer) => [
      ...rotations.slice(0, layer + 1).map(state => [state, String(3 * layer)]),
      ...(layer > detour.layer && detourCost !== null
        ? reflections.map(state => [state, String(3 * layer + detourCost - 1)])
        : [])
    ])
  };
}

const variants = [2, 1, null].map(detourCost => {
  const model = structuredClone(query);
  const arcs = model.transitions[detour.layer];
  const index = arcs.findIndex(arc => JSON.stringify(arc) === JSON.stringify(detour.arc));
  assert(index >= 0);
  if (detourCost === null) arcs.splice(index, 1);
  else arcs[index][2] = String(detourCost);
  const packet = certificate(model, detourCost);
  const receipt = checkLayeredRoutingCertificate(JSON.stringify(model), JSON.stringify(packet));
  assert.equal(receipt.status, "accepted");
  return { detour_cost: detourCost, receipt };
});
const [weighted, discounted, unitOnly] = variants.map(variant => variant.receipt);
assert.equal(weighted.objective, expected.weighted_optimum);
assert.equal(weighted.objective, witnessCost);
assert.equal(discounted.objective, expected.discounted_optimum);
assert.equal(unitOnly.conclusion, expected.unit_only);

const packet = certificate(query, 2);
const missing = structuredClone(packet);
missing.frontiers[detour.layer + 1].pop();
const rejected = checkLayeredRoutingCertificate(JSON.stringify(query), JSON.stringify(missing));
assert.equal(rejected.failure?.condition, "incomplete_frontier");

console.log(JSON.stringify({
  case: problem.id,
  status: "replayed",
  independent_lower_bound: independentBound,
  window_witnesses: windows,
  weighted_frontiers: packet.frontiers,
  weighted,
  discounted,
  unit_only: unitOnly,
  missing_state_control: rejected
}, null, 2));
