import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkAssignmentCertificate } from "../../tools/assignment-certificate.mjs";
import { checkWeightedPathCertificate } from "../../tools/weighted-path-certificate.mjs";

const { cases: [problem] } = JSON.parse(readFileSync(new URL("suite.json", import.meta.url), "utf8"));
const { layers, edges, distances } = problem;
const [sources, firstLayer, secondLayer, targets] = layers;
assert.deepEqual(layers.map(layer => layer.length), [3, 3, 3, 3]);
const vertices = layers.flat();
assert.deepEqual(vertices, [...vertices.keys()]);
const edgeCosts = new Map();
for (const [from, to, weight] of edges) {
  assert.equal(layers.findIndex(layer => layer.includes(to)), 1 + layers.findIndex(layer => layer.includes(from)));
  assert(vertices.includes(from) && vertices.includes(to));
  assert(!edgeCosts.has(`${from},${to}`) && /^[1-9][0-9]*$/u.test(weight));
  edgeCosts.set(`${from},${to}`, BigInt(weight));
}
const cost = (from, to) => edgeCosts.get(`${from},${to}`);
const json = JSON.stringify;

const distanceReceipts = sources.map((source, row) => checkWeightedPathCertificate(json({
  schema_version: "truth-harness.weighted-path-certificate.v0",
  vertex_count: vertices.length,
  source,
  edges,
  labels: distances[row].map((distance, rank) => distance === null ? null : { distance: String(distance), rank })
})));
assert(distanceReceipts.every(receipt => receipt.status === "accepted"));
const minima = targets.map((target, row) => BigInt(distances[row][target]));

// A middle arc can occur on a shortest route exactly when the two terminal arcs
// exist and the three weights sum to the checked minimum for that pair.
const transitions = sources.map((source, row) => edges
  .filter(([from, to]) => {
    if (!firstLayer.includes(from) || !secondLayer.includes(to)) return false;
    const prefix = cost(source, from), suffix = cost(to, targets[row]);
    return prefix !== undefined && suffix !== undefined && prefix + cost(from, to) + suffix === minima[row];
  })
  .map(([from, to]) => [from, to]));

function assignment(layer, choices, certificate) {
  const allowed = choices.flatMap((vertices, row) =>
    [...new Set(vertices)].map(vertex => [row, layer.indexOf(vertex), "0"]));
  return checkAssignmentCertificate(
    json({ schema_version: "truth-harness.assignment-problem.v0", size: layer.length, edges: allowed }),
    json(certificate)
  );
}
const independent = [firstLayer, secondLayer].map((layer, index) => assignment(
  layer, transitions.map(row => row.map(edge => edge[index])), {
    schema_version: "truth-harness.assignment-certificate.v0",
    columns: problem.layer_matchings[index],
    row_potentials: ["0", "0", "0"],
    column_potentials: ["0", "0", "0"]
  }
));
assert(independent.every(receipt => receipt.status === "accepted"));

const [a, b, c] = firstLayer;
const leftChoices = transitions.map(row => [...new Set(row.map(([from]) => from))].sort((x, y) => x - y));
assert.deepEqual(leftChoices, [[a, b], [a, b], [c]]);
// Row 2 must take c. Row 0's choice forces row 1 to take the other vertex.
assert.deepEqual(problem.branches.map(branch => branch.first_layer), [[a, b, c], [b, a, c]]);
const hall = rows => ({ schema_version: "truth-harness.assignment-infeasibility-certificate.v0", rows });
const branchReceipts = problem.branches.map(({ first_layer, hall_rows }) => assignment(
  secondLayer,
  transitions.map((row, index) => row.filter(([from]) => from === first_layer[index]).map(([, to]) => to)),
  hall(hall_rows)
));
assert(branchReceipts.every(receipt => receipt.status === "accepted" && receipt.conclusion === "infeasible"));

const unconditioned = assignment(secondLayer, transitions.map(row => row.map(([, to]) => to)), hall([0, 1, 2]));
assert.equal(unconditioned.failure?.condition, "hall_not_deficient");

function routeCosts(paths, rows) {
  assert.equal(paths.length, rows.length);
  assert.equal(new Set(paths.flat()).size, paths.flat().length, "routes must be vertex-disjoint");
  return paths.map((path, index) => {
    const row = rows[index];
    assert.equal(path[0], sources[row]);
    assert.equal(path.at(-1), targets[row]);
    return path.slice(1).reduce((sum, vertex, step) => sum + cost(path[step], vertex), 0n);
  });
}
const pairwise = [[0, 1], [0, 2], [1, 2]].map((rows, index) => {
  const costs = routeCosts(problem.pairwise_witnesses[index], rows);
  assert.deepEqual(costs, rows.map(row => minima[row]));
  return { rows, costs: costs.map(String) };
});
const independentBound = minima.reduce((sum, weight) => sum + weight, 0n);
const lowerBound = independentBound + 1n;
const objective = routeCosts(problem.upper_witness, [0, 1, 2]).reduce((sum, weight) => sum + weight, 0n);
assert.equal(objective, lowerBound);

console.log(JSON.stringify({
  case: problem.id,
  status: "replayed",
  proof_checker_backed: false,
  conclusion: "optimal",
  independent_lower_bound: String(independentBound),
  lower_bound: String(lowerBound),
  objective: String(objective),
  pairwise_shortest: pairwise,
  shortest_transitions: transitions,
  distance_receipts: distanceReceipts,
  independent_layer_receipts: independent,
  conditioned_hall_receipts: branchReceipts,
  unconditioned_hall_control: unconditioned
}, null, 2));
