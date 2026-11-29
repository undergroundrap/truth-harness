// Build a complete reference packet for a constant-width ring by testing
// destination tuples. The checker independently expands outgoing moves.
export function frontierPacket(query, query_sha256) {
  const [width] = query.widths;
  const spots = Array.from({ length: width }, (_, position) => position);
  let tuples = [[]];
  for (const _ of query.sources) {
    tuples = tuples.flatMap(tuple => spots.filter(spot => !tuple.includes(spot)).map(spot => [...tuple, spot]));
  }
  const frontiers = [[[query.sources, "0"]]];
  for (const arcs of query.transitions) {
    const costs = spots.map(() => []);
    for (const [from, to, cost] of arcs) costs[from][to] = BigInt(cost);
    const previous = frontiers.at(-1);
    const frontier = [];
    for (const target of tuples) {
      let best;
      for (const [source, prefix] of previous) {
        const weights = source.map((from, row) => costs[from][target[row]]);
        if (weights.some(weight => weight === undefined)) continue;
        const candidate = weights.reduce((cost, weight) => cost + weight, BigInt(prefix));
        if (best === undefined || candidate < best) best = candidate;
      }
      if (best !== undefined) frontier.push([target, String(best)]);
    }
    frontiers.push(frontier);
  }
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-certificate.v0", query_sha256, frontiers });
}
