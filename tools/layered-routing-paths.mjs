import { z } from "zod";

export const layeredRoutingPaths = z.array(z.array(z.number().int().nonnegative()).min(2).max(32)).min(1).max(4);

export function checkLayeredPathFamily(query, outgoing, paths, { disjoint = true } = {}) {
  const { widths, sources, targets } = query;
  if (paths.length !== sources.length || paths.some((path, pair) =>
    path.length !== widths.length || path[0] !== sources[pair] || path.at(-1) !== targets[pair])) {
    return { condition: "witness_terminals_or_dimensions" };
  }
  let cost = 0n;
  for (const [layer, width] of widths.entries()) {
    const positions = paths.map(path => path[layer]);
    if (positions.some(position => position >= width) || (disjoint && new Set(positions).size !== paths.length)) {
      return { condition: "witness_positions", layer };
    }
    if (layer === 0) continue;
    for (const [pair, to] of positions.entries()) {
      const from = paths[pair][layer - 1];
      const arc = outgoing[layer - 1][from].find(([end]) => end === to);
      if (!arc) return { condition: "witness_missing_arc", layer: layer - 1, pair, from, to };
      cost += arc[1];
    }
  }
  return { cost };
}
