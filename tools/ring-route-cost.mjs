export function ringArcDeviates(from, to, width) {
  return to !== from && to !== (from + 1) % width;
}

// Labels are checked independently. The second coordinate records whether at
// least one of the paid arcs departed from a stay or clockwise advance.
export function routeCategoryCosts(outgoing, width, source, target, arrivalPrices, tracePaths = false, arrivalMasks) {
  let current = [Array(width), Array(width)];
  current[0][source] = 0n;
  const predecessors = tracePaths ? [] : undefined;
  let relaxations = 0;
  for (const [layer, arcs] of outgoing.entries()) {
    const next = [Array(width), Array(width)];
    const parents = tracePaths ? [Array(width), Array(width)] : undefined;
    for (const [deviated, costs] of current.entries()) {
      for (const [from, options] of arcs.entries()) {
        const prefix = costs[from];
        if (prefix === undefined) continue;
        for (const [to, cost] of options) {
          if (arrivalMasks && !(arrivalMasks[layer + 1] & (1 << to))) continue;
          const category = deviated || Number(ringArcDeviates(from, to, width));
          const candidate = prefix + cost + (arrivalPrices?.[layer + 1][to] ?? 0n);
          const prior = next[category][to];
          if (prior === undefined || candidate < prior) {
            next[category][to] = candidate;
            if (parents) parents[category][to] = [from, deviated];
          }
          relaxations++;
        }
      }
    }
    current = next;
    if (predecessors) predecessors.push(parents);
  }
  const result = { ordinary: current[0][target], deviating: current[1][target], relaxations };
  if (predecessors) {
    result.paths = current.map((costs, category) => {
      if (costs[target] === undefined) return undefined;
      const path = [target];
      let vertex = target;
      for (let layer = predecessors.length - 1; layer >= 0; layer--) {
        [vertex, category] = predecessors[layer][category][vertex];
        path.push(vertex);
      }
      return path.reverse();
    });
  }
  return result;
}
