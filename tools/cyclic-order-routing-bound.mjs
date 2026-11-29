import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseLayeredRoutingQuery, readLayeredRoutingInput } from "./layered-routing-certificate.mjs";
import { endpointReachability } from "./layered-route-reachability.mjs";
import { cyclicOrder, minimumCyclicDeletion, ordersDiffer } from "./ring-cyclic-deletion.mjs";
import { ringArcDeviates, routeCategoryCosts } from "./ring-route-cost.mjs";
import { readVertexPrices } from "./ring-vertex-prices.mjs";
import { evaluateVertexSplitLeaves, readVertexSplitPolicy } from "./ring-vertex-splits.mjs";
import { layeredRoutingPaths, checkLayeredPathFamily } from "./layered-routing-paths.mjs";

const witnessSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-witness.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  paths: layeredRoutingPaths
});
const report = fields => ({
  schema_version: "truth-harness.cyclic-order-routing-report.v0",
  scope: "fixed-pair-layered-routing-cyclic-order-change",
  proof_checker_backed: false,
  ...fields
});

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

function minimum(current, candidate) {
  return current === undefined || candidate < current ? candidate : current;
}

function weightedDeletion(bounds, labelMinima) {
  const { penalty, keptLabels, states, rankComparisons } =
    minimumCyclicDeletion(bounds.source_order, bounds.target_order, labelMinima);
  bounds.weighted_surcharge = {
    kept_labels: keptLabels,
    deletion_cost: penalty?.toString() ?? null,
    anchored_states: states,
    rank_comparisons: rankComparisons
  };
  return penalty;
}

function checkCostInterval(bounds, numeric, arcsChecked, lower, upper) {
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

function checkWholeRouteCost(query, outgoing, width, bounds, upper, prices, arrivalMasks) {
  const profiles = query.sources.map((source, label) =>
    routeCategoryCosts(outgoing, width, source, query.targets[label], prices?.table, false, arrivalMasks?.[label]));
  const arcsChecked = query.transitions.reduce((sum, arcs) => sum + arcs.length, 0);
  bounds.route_costs = {
    label_minima: profiles.map(({ ordinary, deviating }) => ({
      ordinary: ordinary?.toString() ?? null,
      deviating: deviating?.toString() ?? null
    })),
    arc_relaxations: profiles.reduce((sum, profile) => sum + profile.relaxations, 0)
  };
  const unreachable = profiles.findIndex(({ ordinary, deviating }) => ordinary === undefined && deviating === undefined);
  if (unreachable >= 0) return report({
    status: "accepted", ...bounds, conclusion: "infeasible", reason: "no_independent_route", label: unreachable,
    arcs_checked: arcsChecked
  });
  const minima = profiles.map(({ ordinary, deviating }) =>
    deviating === undefined ? ordinary : minimum(ordinary, deviating));
  const pricedFloor = minima.reduce((sum, cost) => sum + cost, 0n);
  const floor = pricedFloor - (prices?.total ?? 0n);
  if (prices) {
    bounds.vertex_prices = {
      entries: prices.count,
      total_price: String(prices.total),
      priced_independent_cost: String(pricedFloor)
    };
  }
  const costs = profiles.map(({ deviating }, label) => deviating === undefined ? undefined : deviating - minima[label]);
  const premium = weightedDeletion(bounds, costs);
  if (premium === undefined) return report({
    status: "accepted", ...bounds, conclusion: "infeasible", reason: "no_eligible_deviation_cover", arcs_checked: arcsChecked
  });
  const lower = floor + premium;
  return checkCostInterval(bounds, { cost_floor: String(floor), lower_bound: String(lower) }, arcsChecked, lower, upper);
}

function checkVertexSplitRouting(query, outgoing, width, bounds, upper, prices, tree) {
  const leaves = evaluateVertexSplitLeaves(query, tree, masks =>
    checkWholeRouteCost(query, outgoing, width, { ...bounds }, undefined, prices, masks));
  let lower;
  for (const leaf of leaves) {
    if (leaf.conclusion !== "infeasible") lower = minimum(lower, BigInt(leaf.lower_bound));
  }
  bounds.vertex_splits = {
    splits: (tree.length - 1) / 2,
    leaves: leaves.map(leaf => leaf.conclusion === "infeasible" ? null : leaf.lower_bound),
    arc_relaxations: leaves.reduce((sum, leaf) => sum + leaf.route_costs.arc_relaxations, 0)
  };
  const arcsChecked = leaves[0].arcs_checked;
  return finishSplitRouting(bounds, arcsChecked, lower, upper, "no_feasible_split_leaf");
}

function finishSplitRouting(bounds, arcsChecked, lower, upper, infeasibleReason) {
  if (lower === undefined) {
    if (upper !== undefined) return report({
      status: "invalid", ...bounds, upper_bound: String(upper), error: "inconsistent_bounds"
    });
    return report({
      status: "accepted", ...bounds, arcs_checked: arcsChecked, conclusion: "infeasible", reason: infeasibleReason
    });
  }
  return checkCostInterval(bounds, { lower_bound: String(lower) }, arcsChecked, lower, upper);
}

function slicePrices(prices, from, to) {
  if (!prices) return;
  const table = prices.table.slice(from, to + 1);
  const charged = table.slice(1).flat();
  return { table, total: charged.reduce((sum, amount) => sum + amount, 0n), count: charged.length };
}

function checkSplitSlice(query, outgoing, width, prices, { from, to, sources, targets, tree }) {
  const slice = {
    widths: query.widths.slice(from, to + 1),
    sources,
    targets,
    transitions: query.transitions.slice(from, to)
  };
  const orders = { source_order: cyclicOrder(sources, width), target_order: cyclicOrder(targets, width) };
  return checkVertexSplitRouting(slice, outgoing.slice(from, to), width, orders, undefined,
    slicePrices(prices, from, to), tree);
}

function checkSegmentedSplitRouting(query, outgoing, width, bounds, upper, prices, policy) {
  const { boundaries, trees } = policy;
  const parts = trees.map((tree, index) => {
    const { layer: from, positions: sources } = boundaries[index];
    const { layer: to, positions: targets } = boundaries[index + 1];
    const replay = checkSplitSlice(query, outgoing, width, prices, { from, to, sources, targets, tree });
    return {
      from_layer: from, to_layer: to, lower_bound: replay.lower_bound ?? null, ...replay.vertex_splits
    };
  });
  const arcsChecked = query.transitions.reduce((sum, arcs) => sum + arcs.length, 0);
  const lower = parts.some(part => part.lower_bound === null) ? undefined :
    parts.reduce((sum, part) => sum + BigInt(part.lower_bound), 0n);
  bounds.segmented_vertex_splits = {
    cuts: boundaries.slice(1, -1),
    reachability_arc_checks: 2 * query.sources.length * arcsChecked,
    arc_relaxations: parts.reduce((sum, part) => sum + part.arc_relaxations, 0),
    segments: parts
  };
  return finishSplitRouting(bounds, arcsChecked, lower, upper, "no_feasible_segment");
}

function checkInterfaceTableRouting(query, outgoing, width, bounds, upper, prices, policy) {
  const { interfaces, matrices } = policy;
  let prior = [0n];
  let routeRelaxations = 0;
  const segmentCosts = [];
  for (const [segment, matrix] of matrices.entries()) {
    const { layer: from, states: sourceStates } = interfaces[segment];
    const { layer: to, states: targetStates } = interfaces[segment + 1];
    const next = Array(targetStates.length);
    const costs = [];
    for (const [row, sources] of sourceStates.entries()) {
      for (const [column, targets] of targetStates.entries()) {
        const tree = matrix[row * targetStates.length + column];
        const slice = checkSplitSlice(query, outgoing, width, prices, { from, to, sources, targets, tree });
        const lower = slice.lower_bound;
        routeRelaxations += slice.vertex_splits.arc_relaxations;
        costs.push(lower ?? null);
        if (lower !== undefined && prior[row] !== undefined) {
          next[column] = minimum(next[column], prior[row] + BigInt(lower));
        }
      }
    }
    prior = next;
    segmentCosts.push(costs);
  }
  const arcsChecked = query.transitions.reduce((sum, arcs) => sum + arcs.length, 0);
  bounds.joint_states_enumerated = interfaces.slice(1, -1).reduce((sum, cut) => sum + cut.states.length, 0);
  bounds.interface_tables = {
    interfaces,
    segment_costs: segmentCosts,
    transitions_checked: matrices.reduce((sum, matrix) => sum + matrix.length, 0),
    reachability_arc_checks: 2 * query.sources.length * arcsChecked,
    arc_relaxations: routeRelaxations
  };
  return finishSplitRouting(bounds, arcsChecked, prior[0], upper, "no_feasible_interface_chain");
}

export function replayCyclicOrderRouting(queryRaw, witnessRaw, {
  tripleProjection = false, reachableSurcharge = false, weightedSurcharge = false, routeCostSurcharge = false,
  vertexPricesRaw, vertexSplitsRaw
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
  let prices;
  if (vertexPricesRaw !== undefined) {
    prices = readVertexPrices(vertexPricesRaw, query, query_sha256);
    if ("error" in prices) return report({ status: "invalid", ...context, error: prices.error });
    context.price_sha256 = prices.price_sha256;
    if ("failure" in prices) return report({ status: "rejected", ...context, failure: prices.failure });
  }
  let splitPolicy;
  if (vertexSplitsRaw !== undefined) {
    splitPolicy = readVertexSplitPolicy(vertexSplitsRaw, query, query_sha256);
    if ("error" in splitPolicy) return report({ status: "invalid", ...context, error: splitPolicy.error });
    context.vertex_split_sha256 = splitPolicy.vertex_split_sha256;
    if ("failure" in splitPolicy) return report({ status: "rejected", ...context, failure: splitPolicy.failure });
  }
  const wholeRoute = routeCostSurcharge || prices !== undefined || splitPolicy !== undefined;
  const source_order = cyclicOrder(sources, width);
  const target_order = cyclicOrder(targets, width);
  const orderChanged = ordersDiffer(source_order, target_order);
  if (!orderChanged && !wholeRoute) {
    return report({ status: "inapplicable", ...context, reason: "same_cyclic_order", source_order, target_order });
  }
  let upper;
  if (witnessRaw !== undefined) {
    const witness = readLayeredRoutingInput(witnessRaw, witnessSchema);
    if (!witness) return report({ status: "invalid", ...context, error: "invalid_witness_shape" });
    context.witness_sha256 = createHash("sha256").update(witnessRaw).digest("hex");
    const reject = failure => report({ status: "rejected", ...context, failure });
    if (witness.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });
    const checked = checkLayeredPathFamily(query, outgoing, witness.paths);
    if ("condition" in checked) return reject(checked);
    upper = checked.cost;
  }

  const bounds = { ...context, source_order, target_order, joint_states_enumerated: 0 };
  if (tripleProjection && sources.length === 4 && orderChanged) {
    bounds.triple_projection = compareTriples(sources, targets, width);
  }
  if (splitPolicy?.interfaces) return checkInterfaceTableRouting(query, outgoing, width, bounds, upper, prices, splitPolicy);
  if (splitPolicy?.boundaries) return checkSegmentedSplitRouting(query, outgoing, width, bounds, upper, prices, splitPolicy);
  if (splitPolicy?.tree) return checkVertexSplitRouting(query, outgoing, width, bounds, upper, prices, splitPolicy.tree);
  if (wholeRoute) return checkWholeRouteCost(query, outgoing, width, bounds, upper, prices);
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
      if (!ringArcDeviates(from, to, width)) continue;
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
    const penalty = weightedDeletion(bounds, labelMinima);
    if (penalty === undefined) return report({
      status: "accepted", ...bounds, conclusion: "infeasible", reason: "no_eligible_deviation_cover", arcs_checked: arcsChecked
    });
    extra = penalty;
  }
  const lower = floorTotal + extra;
  const numeric = { cost_floor: String(floorTotal), change_surcharge: String(surcharge), lower_bound: String(lower) };
  return checkCostInterval(bounds, numeric, arcsChecked, lower, upper);
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const flags = new Map([
    ["--triple-projection", "tripleProjection"],
    ["--reachable-surcharge", "reachableSurcharge"],
    ["--weighted-surcharge", "weightedSurcharge"],
    ["--route-cost-surcharge", "routeCostSurcharge"]
  ]);
  const options = {};
  let pricePath;
  let splitPath;
  while (args[0]?.startsWith("--")) {
    const flag = args[0];
    if (flag === "--vertex-prices" && pricePath === undefined) {
      args.shift();
      pricePath = args.shift() ?? "";
    } else if (flag === "--vertex-splits" && splitPath === undefined) {
      args.shift();
      splitPath = args.shift() ?? "";
    } else if (flags.has(flag) && !options[flags.get(flag)]) {
      options[flags.get(args.shift())] = true;
    } else break;
  }
  let result;
  const paths = [pricePath, splitPath].filter(path => path !== undefined).concat(args);
  if (args.length < 1 || args.length > 2 || paths.some(arg => !arg || arg.startsWith("--")) ||
    paths.filter(arg => arg === "-").length > 1) {
    result = report({
      status: "invalid",
      error: "Usage: cyclic-order-routing-bound.mjs [--triple-projection] [--reachable-surcharge] [--weighted-surcharge] [--route-cost-surcharge] [--vertex-prices prices.json|-] [--vertex-splits tree.json|-] <query.json|-> [witness.json|-]"
    });
  } else {
    try {
      if (pricePath !== undefined) options.vertexPricesRaw = await boundedInput(pricePath);
      if (splitPath !== undefined) options.vertexSplitsRaw = await boundedInput(splitPath);
      result = replayCyclicOrderRouting(await boundedInput(args[0]),
        args.length === 2 ? await boundedInput(args[1]) : undefined, options);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "invalid" ? 2 : 1;
}
