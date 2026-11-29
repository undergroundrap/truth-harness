export function ringArcDeviates(from, to, width) {
  return to !== from && to !== (from + 1) % width;
}

// Labels are checked independently. The second coordinate records whether at
// least one of the paid arcs departed from a stay or clockwise advance.
export function routeCategoryCosts(outgoing, width, source, target, arrivalPrices) {
  let current = [Array(width), Array(width)];
  current[0][source] = 0n;
  let relaxations = 0;
  for (const [layer, arcs] of outgoing.entries()) {
    const next = [Array(width), Array(width)];
    for (const [deviated, costs] of current.entries()) {
      for (const [from, options] of arcs.entries()) {
        const prefix = costs[from];
        if (prefix === undefined) continue;
        for (const [to, cost] of options) {
          const category = deviated || Number(ringArcDeviates(from, to, width));
          const candidate = prefix + cost + (arrivalPrices?.[layer + 1][to] ?? 0n);
          const prior = next[category][to];
          if (prior === undefined || candidate < prior) next[category][to] = candidate;
          relaxations++;
        }
      }
    }
    current = next;
  }
  return { ordinary: current[0][target], deviating: current[1][target], relaxations };
}
