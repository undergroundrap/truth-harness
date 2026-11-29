import { allActions } from "./sorting-network-proof.mjs";
import { bitId, pickId, prefixOutput, traceDimensions } from "./sorting-network-sat.mjs";

export function dimensions(wires, slots, tests) {
  const actionCount = 1 + wires * (wires - 1) / 2;
  const width = Math.ceil(Math.log2(actionCount));
  return {
    vars: traceDimensions(wires, slots, tests).vars + slots * width,
    clauses: slots * (1 + actionCount * width) +
      tests.length * (2 * wires - 1 + slots * (2 * wires + 6 * (actionCount - 1)))
  };
}

export function* clauses(wires, prefix, slots, tests) {
  const actions = allActions(wires);
  const count = actions.length;
  const width = Math.ceil(Math.log2(count));
  const extra = traceDimensions(wires, slots, tests).vars + 1;
  const incident = Array.from({ length: wires }, () => []);
  for (const [index, action] of actions.entries()) {
    if (action !== null) for (const wire of action) incident[wire].push(index);
  }
  for (let stage = 0; stage < slots; stage++) {
    yield actions.map((_, i) => pickId(stage, count, i));
    for (let a = 0; a < count; a++) {
      const choose = pickId(stage, count, a);
      for (let b = 0; b < width; b++) {
        const id = extra + stage * width + b;
        yield [-choose, (a >> b) & 1 ? id : -id];
      }
    }
  }
  for (let sample = 0; sample < tests.length; sample++) {
    const start = prefixOutput(wires, prefix, tests[sample]);
    const bit = (stage, wire) => bitId(sample, slots, stage, wires, wire);
    for (let i = 0; i < wires; i++) yield [start[i] === 1 ? bit(0, i) : -bit(0, i)];
    for (let i = 0; i + 1 < wires; i++) yield [-bit(slots, i), bit(slots, i + 1)];
    for (let t = 0; t < slots; t++) {
      for (let i = 0; i < wires; i++) {
        const changed = incident[i].map(a => pickId(t, count, a));
        const x = bit(t, i);
        const out = bit(t + 1, i);
        yield [...changed, -x, out];
        yield [...changed, x, -out];
      }
      for (let a = 1; a < count; a++) {
        const [i, j] = actions[a];
        const guard = -pickId(t, count, a);
        const x = bit(t, i), y = bit(t, j);
        const lo = bit(t + 1, i), hi = bit(t + 1, j);
        yield [guard, -x, -y, lo];
        yield [guard, x, -lo];
        yield [guard, y, -lo];
        yield [guard, x, y, -hi];
        yield [guard, -x, hi];
        yield [guard, -y, hi];
      }
    }
  }
}
