export function gateQuery(frozen, pinned = {}) {
  const p = frozen.construction;
  const lanes = p.gate_costs.map((_, index) => index);
  const current = [...lanes];
  const edges = [];
  let next = lanes.length;

  function stage(index) {
    for (const lane of lanes) {
      const from = current[lane], mask = 1 << lane;
      const [paid, free, decoy, output] = [next++, next++, next++, next++];
      const paidCost = p.paid_branch_start + p.paid_branch_lane_stride * lane + index;
      const decoyCost = p.decoy_start + p.decoy_lane_stride * lane + index;
      edges.push([from, paid, String(paidCost), mask], [paid, output, String(-paidCost), mask],
        [from, free, "0", mask], [free, output, "0", mask],
        [from, decoy, "0", mask], [decoy, output, String(decoyCost), mask]);
      current[lane] = output;
    }
  }

  for (let i = 0; i < p.stages_before_gate; i++) stage(i);
  const gateCut = next - 1;
  const gates = lanes.map(() => next++);
  const outputs = lanes.map(() => next++);
  for (const lane of lanes) {
    const mask = 1 << lane;
    for (const gate of lanes) {
      if (pinned[lane] === undefined || pinned[lane] === gate) {
        edges.push([current[lane], gates[gate], String(p.gate_costs[lane][gate]), mask]);
      }
      edges.push([gates[gate], outputs[lane], "0", mask]);
    }
    current[lane] = outputs[lane];
  }
  for (let i = 0; i < p.stages_after_gate; i++) stage(p.stages_before_gate + i);
  return { gateCut, gates, outputs, query: { schema_version: "truth-harness.three-route-spectrum.v0",
    vertex_count: next, sources: lanes, targets: current, edges } };
}

export function gateSpectrum(frozen, gates, cap, pinned = {}) {
  const p = frozen.construction;
  const lanes = p.gate_costs.map((_, lane) => lane);
  const add = (map, cost, count) => map.set(cost, (map.get(cost) ?? 0n) + count);
  const serialize = map => [...map].sort(([a], [b]) => a - b).map(([cost, count]) => [String(cost), String(count)]);
  let stages = new Map([[0, 1n]]);
  for (let stage = 0; stage < p.stages_before_gate + p.stages_after_gate; stage++) {
    for (const lane of lanes) {
      const rows = new Map();
      const extra = p.decoy_start + p.decoy_lane_stride * lane + stage;
      for (const [subtotal, count] of stages) {
        add(rows, subtotal, 2n * count);
        add(rows, subtotal + extra, count);
      }
      stages = rows;
    }
  }

  const independent = new Map(), disjoint = new Map(), collisions = new Map();
  const choices = lanes.map(lane => pinned[lane] === undefined ? lanes : [pinned[lane]]);
  for (const a of choices[0]) {
    for (const b of choices[1]) {
      for (const c of choices[2]) {
        const assigned = [a, b, c];
        const event = gates.map((_, gate) => assigned.reduce(
          (mask, selected, i) => mask | (selected === gate ? 1 << i : 0), 0
        ));
        const first = event.findIndex(mask => [3, 5, 6, 7].includes(mask));
        const eventKey = first < 0 ? undefined : gates[first] * 8 + event[first];
        const gateCost = assigned.reduce((sum, gate, lane) => sum + p.gate_costs[lane][gate], 0);
        for (const [stageCost, count] of stages) {
          const cost = stageCost + gateCost;
          if (cap !== undefined && cost > Number(cap)) continue;
          add(independent, cost, count);
          if (eventKey === undefined) add(disjoint, cost, count);
          else {
            if (!collisions.has(eventKey)) collisions.set(eventKey, new Map());
            add(collisions.get(eventKey), cost, count);
          }
        }
      }
    }
  }
  return {
    independent: serialize(independent),
    first_collision: [...collisions].sort(([a], [b]) => a - b).map(
      ([key, row]) => [Math.floor(key / 8), key % 8, serialize(row)]),
    disjoint: serialize(disjoint)
  };
}
