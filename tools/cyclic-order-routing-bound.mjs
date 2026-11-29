import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseLayeredRoutingQuery, readLayeredRoutingInput } from "./layered-routing-certificate.mjs";
import { minimumCyclicDeletion } from "./ring-cyclic-deletion.mjs";

const witnessSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-witness.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  paths: z.array(z.array(z.number().int().nonnegative()).min(2).max(32)).min(1).max(4)
});
const report = fields => ({
  schema_version: "truth-harness.cyclic-order-routing-report.v0",
  scope: "fixed-pair-layered-routing-cyclic-order-change",
  proof_checker_backed: false,
  ...fields
});

function cyclicOrder(positions, width) {
  const anchor = positions[0];
  const offsets = positions.map(position => (position - anchor + width) % width);
  return Array.from(positions.keys()).sort((left, right) => offsets[left] - offsets[right]);
}

function ordersDiffer(first, second) {
  return first.some((label, index) => label !== second[index]);
}

function compareTriples(sources, targets, width) {
  const labels = Array.from(sources.keys());
  const changed_triples = [];
  for (const omitted of labels) {
    const included = labels.filter(label => label !== omitted);
    const sourceOrder = cyclicOrder(included.map(label => sources[label]), width);
    const targetOrder = cyclicOrder(included.map(label => targets[label]), width);
    if (ordersDiffer(sourceOrder, targetOrder)) changed_triples.push(included);
  }
  return {
    changed_triples,
    required_distinct_deviating_labels: changed_triples.length === labels.length ? 2 : 1
  };
}

function endpointReachability(transitions, source, target) {
  const forward = [new Set([source])];
  for (const [layer, arcs] of transitions.entries()) {
    const next = new Set();
    for (const [from, to] of arcs) {
      if (forward[layer].has(from)) next.add(to);
    }
    forward.push(next);
  }

  const backward = Array(transitions.length + 1);
  backward[transitions.length] = new Set([target]);
  for (let layer = transitions.length - 1; layer >= 0; layer--) {
    const previous = new Set();
    for (const [from, to] of transitions[layer]) {
      if (backward[layer + 1].has(to)) previous.add(from);
    }
    backward[layer] = previous;
  }
  return { forward, backward };
}

function minimum(current, candidate) {
  return current === undefined || candidate < current ? candidate : current;
}

function checkWitness(query, outgoing, paths) {
  const { widths, sources, targets } = query;
  if (paths.length !== sources.length || paths.some((path, pair) =>
    path.length !== widths.length || path[0] !== sources[pair] || path.at(-1) !== targets[pair])) {
    return { condition: "witness_terminals_or_dimensions" };
  }
  let cost = 0n;
  for (const [layer, width] of widths.entries()) {
    const positions = paths.map(path => path[layer]);
    if (positions.some(position => position >= width) || new Set(positions).size !== paths.length) {
      return { condition: "witness_positions", layer };
    }
    if (layer === 0) continue;
    for (const [pair, to] of positions.entries()) {
      const from = paths[pair][layer - 1];
      const arc = outgoing[layer - 1][from].find(([end]) => end === to);
      if (!arc) return { condition: "witness_missing_arc", layer: layer - 1, pair, from, to };
      cost += arc[1];
    }
  }
  return { cost };
}

export function replayCyclicOrderRouting(queryRaw, witnessRaw, {
  tripleProjection = false, reachableSurcharge = false, weightedSurcharge = false
} = {}) {
  const parsed = parseLayeredRoutingQuery(queryRaw);
  if (parsed.error) return report({ status: "invalid", ...parsed });
  const { query, outgoing, query_sha256 } = parsed;
  const { widths, sources, targets, transitions } = query;
  const context = { query_sha256 };
  const width = widths[0];
  if (widths.some(layerWidth => layerWidth !== width)) {
    return report({ status: "inapplicable", ...context, reason: "variable_layer_width" });
  }
  const source_order = cyclicOrder(sources, width);
  const target_order = cyclicOrder(targets, width);
  if (!ordersDiffer(source_order, target_order)) {
    return report({ status: "inapplicable", ...context, reason: "same_cyclic_order", source_order, target_order });
  }
  let upper;
  if (witnessRaw !== undefined) {
    const witness = readLayeredRoutingInput(witnessRaw, witnessSchema);
    if (!witness) return report({ status: "invalid", ...context, error: "invalid_witness_shape" });
    context.witness_sha256 = createHash("sha256").update(witnessRaw).digest("hex");
    const reject = failure => report({ status: "rejected", ...context, failure });
    if (witness.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });
    const checked = checkWitness(query, outgoing, witness.paths);
    if ("condition" in checked) return reject(checked);
    upper = checked.cost;
  }

  const bounds = { ...context, source_order, target_order, joint_states_enumerated: 0 };
  if (tripleProjection && sources.length === 4) {
    bounds.triple_projection = compareTriples(sources, targets, width);
  }
  const reachability = reachableSurcharge || weightedSurcharge
    ? sources.map((source, pair) => endpointReachability(transitions, source, targets[pair]))
    : undefined;
  const labelMinima = sources.map(() => undefined);
  let excluded = 0;
  let floorTotal = 0n;
  let surcharge;
  let arcsChecked = 0;
  for (const [layer, arcs] of transitions.entries()) {
    if (arcs.length === 0) return report({
      status: "accepted", ...bounds, conclusion: "infeasible", reason: "empty_transition", layer,
      arcs_checked: arcsChecked
    });
    const floor = arcs.reduce((min, [, , rawCost]) => {
      const cost = BigInt(rawCost);
      return cost < min ? cost : min;
    }, BigInt(arcs[0][2]));
    floorTotal += floor * BigInt(sources.length);
    for (const [from, to, rawCost] of arcs) {
      if (to === from || to === (from + 1) % width) continue;
      const difference = BigInt(rawCost) - floor;
      if (reachability) {
        let eligible = false;
        for (const [pair, { forward, backward }] of reachability.entries()) {
          if (!forward[layer].has(from) || !backward[layer + 1].has(to)) continue;
          eligible = true;
          labelMinima[pair] = minimum(labelMinima[pair], difference);
        }
        if (!eligible) {
          excluded++;
          continue;
        }
      }
      surcharge = minimum(surcharge, difference);
    }
    arcsChecked += arcs.length;
  }
  if (reachability) {
    bounds.reachable_surcharge = {
      label_minima: labelMinima.map(cost => cost?.toString() ?? null),
      excluded_deviation_arcs: excluded,
      reachability_arc_checks: 2 * sources.length * arcsChecked
    };
  }
  if (surcharge === undefined) return report({
    status: "accepted", ...bounds, conclusion: "infeasible",
    reason: reachability ? "no_reachable_deviation" : "cyclic_order_preserved",
    arcs_checked: arcsChecked
  });

  const deviations = bounds.triple_projection?.required_distinct_deviating_labels ?? 1;
  let extra = BigInt(deviations) * surcharge;
  if (weightedSurcharge) {
    const { penalty, keptLabels, states, rankComparisons } = minimumCyclicDeletion(source_order, target_order, labelMinima);
    bounds.weighted_surcharge = {
      kept_labels: keptLabels,
      deletion_cost: penalty?.toString() ?? null,
      anchored_states: states,
      rank_comparisons: rankComparisons
    };
    if (penalty === undefined) return report({
      status: "accepted", ...bounds, conclusion: "infeasible", reason: "no_eligible_deviation_cover", arcs_checked: arcsChecked
    });
    extra = penalty;
  }
  const lower = floorTotal + extra;
  const numeric = { cost_floor: String(floorTotal), change_surcharge: String(surcharge), lower_bound: String(lower) };
  if (upper === undefined) return report({
    status: "accepted", ...bounds, ...numeric, conclusion: "lower-bound", arcs_checked: arcsChecked
  });
  if (upper < lower) return report({
    status: "invalid", ...bounds, ...numeric, upper_bound: String(upper), error: "inconsistent_bounds"
  });
  return report({
    status: "accepted", ...bounds, ...numeric, upper_bound: String(upper), arcs_checked: arcsChecked,
    ...(lower === upper ? { conclusion: "optimal", objective: String(upper) } : { conclusion: "bounded" })
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const flags = new Map([
    ["--triple-projection", "tripleProjection"],
    ["--reachable-surcharge", "reachableSurcharge"],
    ["--weighted-surcharge", "weightedSurcharge"]
  ]);
  const options = {};
  while (flags.has(args[0]) && !options[flags.get(args[0])]) {
    options[flags.get(args.shift())] = true;
  }
  let result;
  if (args.length < 1 || args.length > 2 || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({
      status: "invalid",
      error: "Usage: cyclic-order-routing-bound.mjs [--triple-projection] [--reachable-surcharge] [--weighted-surcharge] <query.json|-> [witness.json|-]"
    });
  } else {
    try {
      result = replayCyclicOrderRouting(await boundedInput(args[0]),
        args.length === 2 ? await boundedInput(args[1]) : undefined, options);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "invalid" ? 2 : 1;
}
