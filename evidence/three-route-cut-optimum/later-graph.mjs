const shift = (vertex, prefixVertices) => vertex < 3 ? vertex : vertex + 2 * prefixVertices;
export const shiftInteriorVertex = vertex => shift(vertex, 1);

export function liftParityToInteriorCut(root, prefixCharge, prefixVertices = 1) {
  const charge = BigInt(prefixCharge);
  const paidLast = 1 + 2 * prefixVertices, freeLast = paidLast + 1;
  const edges = [[0, 3, String(charge), 1], [0, 4, "0", 1]];
  for (let vertex = 3; vertex < paidLast; vertex += 2) {
    edges.push([vertex, vertex + 2, "0", 1], [vertex + 1, vertex + 3, "0", 1]);
  }
  for (const [from, to, cost, mask] of root.edges) {
    const newFrom = shift(from, prefixVertices), newTo = shift(to, prefixVertices);
    if (from === 0 && (mask & 1)) {
      edges.push([paidLast, newTo, String(BigInt(cost) - charge), 1], [freeLast, newTo, cost, 1]);
      if (mask & ~1) edges.push([newFrom, newTo, cost, mask & ~1]);
    } else edges.push([newFrom, newTo, cost, mask]);
  }
  return {
    schema_version: root.schema_version, vertex_count: root.vertex_count + 2 * prefixVertices,
    sources: root.sources.map(vertex => shift(vertex, prefixVertices)),
    targets: root.targets.map(vertex => shift(vertex, prefixVertices)), edges
  };
}

export function liftRelaxedFamilies(families, origin, prefixVertices = 1) {
  const prefix = Array.from({ length: prefixVertices }, (_, index) => origin + 2 * index);
  return families.map(({ paths, weight }) => ({
    weight, paths: paths.map((path, label) => {
      const shifted = path.map(vertex => shift(vertex, prefixVertices));
      if (label === 0) shifted.splice(1, 0, ...prefix);
      return shifted;
    })
  }));
}
