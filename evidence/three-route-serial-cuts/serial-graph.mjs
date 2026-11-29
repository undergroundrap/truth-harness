export function serialParity(graph) {
  const offset = graph.vertex_count;
  const shifted = graph.edges.map(([from, to, cost, mask]) => [from + offset, to + offset, cost, mask]);
  const bridges = graph.targets.map((from, label) => [from, graph.sources[label] + offset, "0", 1 << label]);
  return {
    schema_version: graph.schema_version, vertex_count: 2 * offset, sources: graph.sources,
    targets: graph.targets.map(vertex => vertex + offset), edges: [...graph.edges, ...bridges, ...shifted]
  };
}

export function joinFamilies(left, right, offset) {
  return left.map((path, label) => [...path, ...right[label].map(vertex => vertex + offset)]);
}

export function crossingArc(path, cut) {
  const index = path.findIndex(vertex => vertex > cut);
  return [path[index - 1], path[index]];
}
