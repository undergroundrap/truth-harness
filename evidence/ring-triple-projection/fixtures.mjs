export function ringQuery({ width, sources, targets, ordinary_costs, deviations }) {
  const spots = Array.from({ length: width }, (_, position) => position);
  const transitions = ordinary_costs.map(cost =>
    spots.flatMap(from => [[from, from, cost], [from, (from + 1) % width, cost]]));
  for (const { layer, arc } of deviations) transitions[layer].push(arc);
  return {
    schema_version: "truth-harness.layered-routing-query.v0",
    widths: Array(ordinary_costs.length + 1).fill(width),
    sources,
    targets,
    transitions
  };
}

export function witnessPacket(query_sha256, paths) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-witness.v0", query_sha256, paths });
}
