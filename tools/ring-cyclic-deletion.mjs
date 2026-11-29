export function cyclicOrder(positions, width) {
  const anchor = positions[0];
  const offsets = positions.map(position => (position - anchor + width) % width);
  return Array.from(positions.keys()).sort((left, right) => offsets[left] - offsets[right]);
}

export function ordersDiffer(first, second) {
  return first.some((label, index) => label !== second[index]);
}

// The orders are permutations of the same nonempty set of zero-based labels.
// Costs are nonnegative BigInts. An undefined cost means deletion is forbidden.
export function minimumCyclicDeletion(sourceOrder, targetOrder, labelCosts) {
  const count = sourceOrder.length;
  const barrier = labelCosts.reduce((sum, cost) => sum + (cost ?? 0n), 1n);
  const weights = labelCosts.map(cost => cost ?? barrier);
  const total = weights.reduce((sum, cost) => sum + cost, 0n);
  const targetRank = Array(count);
  for (const [rank, label] of targetOrder.entries()) targetRank[label] = rank;

  let bestWeight = -1n;
  let best;
  let rankComparisons = 0;
  for (const [start, anchor] of sourceOrder.entries()) {
    // In both cyclic orders, cut immediately before the same retained label.
    const ordered = sourceOrder.slice(start).concat(sourceOrder.slice(0, start));
    const ranks = ordered.map(label => (targetRank[label] - targetRank[anchor] + count) % count);
    const endingWeight = [weights[anchor]];
    const predecessor = [-1];
    for (let at = 1; at < count; at++) {
      let prior = 0;
      for (let candidate = 1; candidate < at; candidate++) {
        rankComparisons++;
        if (ranks[candidate] < ranks[at] && endingWeight[candidate] > endingWeight[prior]) prior = candidate;
      }
      predecessor[at] = prior;
      endingWeight[at] = endingWeight[prior] + weights[ordered[at]];
    }
    for (const [end, weight] of endingWeight.entries()) {
      if (weight <= bestWeight) continue;
      bestWeight = weight;
      best = { end, ordered, predecessor };
    }
  }

  const keptLabels = [];
  for (let at = best.end; at >= 0; at = best.predecessor[at]) keptLabels.push(best.ordered[at]);
  const penalty = total - bestWeight;
  return {
    penalty: penalty < barrier ? penalty : undefined,
    keptLabels: keptLabels.reverse(),
    states: count * count,
    rankComparisons
  };
}
