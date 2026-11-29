import assert from "node:assert/strict";
import { minimumCyclicDeletion } from "../../tools/ring-cyclic-deletion.mjs";

export function changedTripleMasks(source, target) {
  const changed = [];
  const targetRanks = new Map(target.map((label, rank) => [label, rank]));
  for (let a = 0; a < source.length; a++) {
    for (let b = a + 1; b < source.length; b++) {
      for (let c = b + 1; c < source.length; c++) {
        const [x, y, z] = [source[a], source[b], source[c]].map(label => targetRanks.get(label));
        // Source order is a, b, c. Exactly these linear target orders are cyclic rotations of it.
        const same = (x < y && y < z) || (y < z && z < x) || (z < x && x < y);
        if (!same) changed.push((1 << source[a]) | (1 << source[b]) | (1 << source[c]));
      }
    }
  }
  return changed;
}

function exhaustiveCover(triples, prices) {
  const subsets = 2 ** prices.length;
  let best;
  for (let mask = 0; mask < subsets; mask++) {
    if (triples.some(triple => (triple & mask) === 0)) continue;
    let cost = 0n;
    let allowed = true;
    for (const [label, price] of prices.entries()) {
      if ((mask & (1 << label)) === 0) continue;
      if (price === undefined) {
        allowed = false;
        break;
      }
      cost += price;
    }
    if (allowed && (best === undefined || cost < best)) best = cost;
  }
  return { best, subsets };
}

function* permutations(values) {
  if (values.length === 0) {
    yield [];
    return;
  }
  for (const [index, value] of values.entries()) {
    const rest = values.filter((_, at) => at !== index);
    for (const suffix of permutations(rest)) yield [value, ...suffix];
  }
}

const weightPatterns = {
  unit: () => 1n,
  squares_from_zero: label => BigInt(label * label),
  alternating_zero_two: label => label % 2 === 0 ? 0n : 2n,
  every_third_forbidden: label => label % 3 === 0 ? undefined : BigInt(label % 3),
  all_forbidden: () => undefined
};

export function compareAgainstCoverOracle({ max_labels, weight_patterns }) {
  let orders = 0;
  let instances = 0;
  let subsets_checked = 0;
  let dynamic_states = 0;
  let infeasible = 0;
  for (let count = 1; count <= max_labels; count++) {
    const source = Array.from({ length: count }, (_, label) => label);
    for (const suffix of permutations(source.slice(1))) {
      const target = [0, ...suffix];
      const triples = changedTripleMasks(source, target);
      orders++;
      for (const pattern of weight_patterns) {
        const prices = source.map(weightPatterns[pattern]);
        const exact = exhaustiveCover(triples, prices);
        const cyclic = minimumCyclicDeletion(source, target, prices);
        assert.equal(cyclic.penalty, exact.best, `labels ${target}, pattern ${pattern}`);
        if (cyclic.penalty === undefined) {
          infeasible++;
        } else {
          const kept = new Set(cyclic.keptLabels);
          assert.equal(kept.size, cyclic.keptLabels.length);
          const deleted = source.filter(label => !kept.has(label));
          const mask = deleted.reduce((bits, label) => bits | (1 << label), 0);
          assert(triples.every(triple => (triple & mask) !== 0));
          assert(deleted.every(label => prices[label] !== undefined));
          assert.equal(deleted.reduce((cost, label) => cost + prices[label], 0n), cyclic.penalty);
        }
        instances++;
        subsets_checked += exact.subsets;
        dynamic_states += cyclic.states;
      }
    }
  }
  return { orders, instances, subsets_checked, dynamic_states, infeasible };
}
