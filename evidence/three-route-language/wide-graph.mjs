export function wideLanguageGraph(base, layers, charge) {
  const width = 3 + 9 * layers;
  const edgeCost = BigInt(charge);
  const prefixes = [], edges = [];
  for (let lane = 0; lane < 3; lane++) {
    const path = [lane];
    let start = lane;
    const mask = 1 << lane;
    for (let layer = 0; layer < layers; layer++) {
      const upper = 3 + 9 * layer + 3 * lane;
      const lower = upper + 1, end = upper + 2;
      edges.push([start, upper, String(edgeCost), mask, "b"], [upper, end, String(-edgeCost), mask, "b"],
        [start, lower, String(-edgeCost), mask, "b"], [lower, end, String(edgeCost + 1n), mask, "b"]);
      path.push(upper, end);
      start = end;
    }
    edges.push([start, base.sources[lane] + width, "0", mask, "b"]);
    prefixes.push(path);
  }
  const shift = vertex => vertex + width;
  edges.push(...base.edges.map(([u, v, cost, mask, letter]) => [shift(u), shift(v), cost, mask, letter]));
  return { query: { ...base, vertex_count: base.vertex_count + width, sources: [0, 1, 2],
    targets: base.targets.map(shift), edges }, prefixes, width };
}

export function binomialSpectrum(terms, power) {
  const hist = new Map();
  let coefficient = 1n;
  for (let degree = 0; degree <= power; degree++) {
    for (const [base, count] of terms) {
      const cost = BigInt(base) + BigInt(degree);
      hist.set(cost, (hist.get(cost) ?? 0n) + BigInt(count) * coefficient);
    }
    coefficient = coefficient * BigInt(power - degree) / BigInt(degree + 1);
  }
  return [...hist].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([cost, count]) => [String(cost), String(count)]);
}
