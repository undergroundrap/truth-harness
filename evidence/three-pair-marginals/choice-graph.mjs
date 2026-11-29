export const sources = [0, 1, 2];
export const targets = [9, 10, 11];

export function binaryChoiceGraph(pairs, routeCosts, opposite) {
  const chosen = sources.map(source => [0, 1].map(() => [source]));
  for (const [index, [i, j]] of pairs.entries()) {
    for (const first of [0, 1]) {
      const forbidden = opposite[index] ? first : 1 - first;
      const vertex = 3 + index * 2 + first;
      chosen[i][first].push(vertex);
      chosen[j][forbidden].push(vertex);
    }
  }
  const masks = chosen.map((choices, commodity) => choices.flatMap(path => {
    path.push(targets[commodity]);
    return path.slice(1).map((to, i) => [path[i], to, i === 0 ? routeCosts[commodity] : "0"]);
  }));
  return { vertex_count: 12, sources, targets, masks, chosen };
}
