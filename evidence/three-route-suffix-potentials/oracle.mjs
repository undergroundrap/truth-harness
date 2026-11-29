export function holdoutQuery(frozen, variant = "frozen") {
  const { stages, branch_offsets, decoy_floor, decoy_lane_stride, exit_savings } = frozen.construction;
  const sources = [0, 1, 2];
  const ends = [...sources];
  const edges = [];
  let next = sources.length;
  for (let stage = 0; stage < stages; stage++) {
    for (const [lane, prior] of ends.entries()) {
      const [paid, free, decoy, end] = [next++, next++, next++, next++];
      const mask = 1 << lane;
      const advance = branch_offsets[lane] + stage;
      const detour = variant === "kept_decoy" && lane === 0 && stage === 0 ? decoy_floor - 1 :
        decoy_floor + decoy_lane_stride * lane + stage;
      edges.push([prior, paid, String(advance), mask], [paid, end, String(-advance), mask],
        [prior, free, "0", mask], [free, end, "0", mask],
        [prior, decoy, "0", mask], [decoy, end, String(detour), mask]);
      ends[lane] = end;
    }
  }
  const shared = next++;
  const targets = sources.map(() => next++);
  for (const [lane, prior] of ends.entries()) {
    const mask = 1 << lane;
    if (variant === "no_route" && lane === 2) {
      edges.push([prior, shared, String(-exit_savings[lane]), mask]);
      continue;
    }
    edges.push([prior, targets[lane], "0", mask], [prior, shared, String(-exit_savings[lane]), mask],
      [shared, targets[lane], "0", mask]);
  }
  return { query: { schema_version: "truth-harness.three-route-spectrum.v0",
    vertex_count: next, sources, targets, edges }, shared };
}

export function analyticSpectrum(frozen, shared, cap, variant = "frozen") {
  if (variant === "no_route") return { independent: [], first_collision: [], disjoint: [] };
  const { stages, lane_count, decoy_floor, decoy_lane_stride, exit_savings } = frozen.construction;
  const add = (row, cost, count) => row.set(cost, (row.get(cost) ?? 0n) + count);
  let stagesOnly = new Map([[0, 1n]]);
  for (let stage = 0; stage < stages; stage++) {
    for (let lane = 0; lane < lane_count; lane++) {
      const newRow = new Map();
      const decoy = variant === "kept_decoy" && lane === 0 && stage === 0 ? decoy_floor - 1 :
        decoy_floor + decoy_lane_stride * lane + stage;
      for (const [subtotal, ways] of stagesOnly) {
        add(newRow, subtotal, 2n * ways);
        add(newRow, subtotal + decoy, ways);
      }
      stagesOnly = newRow;
    }
  }
  const entries = row => [...row].sort(([a], [b]) => a - b).map(([cost, count]) => [String(cost), String(count)]);
  const independent = new Map(), disjoint = new Map(), first_collision = [];
  for (let membership = 0; membership < 2 ** lane_count; membership++) {
    const visitors = exit_savings.filter((_, lane) => membership & (1 << lane));
    const savings = visitors.reduce((sum, value) => sum + value, 0);
    const event = new Map();
    for (const [subtotal, ways] of stagesOnly) {
      const cost = subtotal - savings;
      if (cap !== undefined && cost > Number(cap)) continue;
      add(independent, cost, ways);
      if (visitors.length <= 1) add(disjoint, cost, ways);
      else add(event, cost, ways);
    }
    if (event.size) first_collision.push([shared, membership, entries(event)]);
  }
  return { independent: entries(independent), first_collision, disjoint: entries(disjoint) };
}
