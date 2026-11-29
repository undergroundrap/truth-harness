export const shiftInteriorVertex = vertex => vertex < 3 ? vertex : vertex + 2;

export function liftParityToInteriorCut(root, prefixCharge) {
  const charge = BigInt(prefixCharge);
  const edges = [[0, 3, String(charge), 1], [0, 4, "0", 1]];
  for (const [from, to, cost, mask] of root.edges) {
    const newFrom = shiftInteriorVertex(from), newTo = shiftInteriorVertex(to);
    if (from === 0 && (mask & 1)) {
      edges.push([3, newTo, String(BigInt(cost) - charge), 1], [4, newTo, cost, 1]);
      if (mask & ~1) edges.push([newFrom, newTo, cost, mask & ~1]);
    } else edges.push([newFrom, newTo, cost, mask]);
  }
  return {
    schema_version: root.schema_version, vertex_count: root.vertex_count + 2,
    sources: root.sources.map(shiftInteriorVertex), targets: root.targets.map(shiftInteriorVertex), edges
  };
}

export function liftRelaxedFamilies(families, origin) {
  return families.map(({ paths, weight }) => ({
    weight, paths: paths.map((path, label) => {
      const shifted = path.map(shiftInteriorVertex);
      if (label === 0) shifted.splice(1, 0, origin);
      return shifted;
    })
  }));
}
