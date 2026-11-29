export function addCount(row, cost, change) {
  const next = (row.get(cost) ?? 0n) + change;
  if (next === 0n) row.delete(cost);
  else row.set(cost, next);
}
export const sortedCounts = row => [...row].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  .map(([cost, count]) => [String(cost), String(count)]);

export function exhaustiveSpectrum({ vertex_count, sources, targets, edges }) {
  const exits = Array.from({ length: vertex_count }, () => []);
  for (const [from, to, cost] of edges) exits[from].push([to, BigInt(cost)]);
  const routes = (vertex, target) => {
    if (vertex === target) return [{ path: [target], cost: 0n }];
    return exits[vertex].flatMap(([next, fee]) => routes(next, target).map(({ path, cost }) =>
      ({ path: [vertex, ...path], cost: fee + cost })));
  };
  const [left, right] = sources.map((source, label) => routes(source, targets[label]));
  const all = new Map();
  const disjoint = new Map();
  const first = new Map();
  for (const a of left) for (const b of right) {
    const cost = a.cost + b.cost;
    addCount(all, cost, 1n);
    const common = a.path.find(vertex => b.path.includes(vertex));
    if (common === undefined) addCount(disjoint, cost, 1n);
    else {
      if (!first.has(common)) first.set(common, new Map());
      addCount(first.get(common), cost, 1n);
    }
  }
  return { independent: sortedCounts(all), disjoint: sortedCounts(disjoint),
    first_collision: [...first].sort(([a], [b]) => a - b).map(([key, row]) => [key, sortedCounts(row)]),
    individual_paths: [left.length, right.length], route_pairs: left.length * right.length };
}
