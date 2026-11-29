import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { prepareThreeRouteCutOptimum, restrictThreeRouteCut } from "./three-route-cut-optimum.mjs";
import { prepareThreeRouteKernelInput, shortestPricedRows, vertexPrices } from "./three-route-kernel-input.mjs";
import { replayThreeRoutePriceMixture } from "./three-route-price-ceiling.mjs";
import { proposeThreeRoutePrices } from "./three-route-price-discovery.mjs";

const report = fields => ({
  schema_version: "truth-harness.three-route-cut-discovery-report.v0",
  scope: "bounded-search-for-a-complete-commodity-zero-cut-proof",
  ...fields
});
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const crosses = (from, to, cut) => from <= cut && cut < to;
const belowTarget = ({ numerator, denominator }, target) => BigInt(numerator) < target * BigInt(denominator);

function* distinctCuts(query) {
  const seen = new Set();
  for (let cut = query.sources[0]; cut < query.targets[0]; cut++) {
    const arcs = query.edges.filter(([from, to, , mask]) => (mask & 1) && crosses(from, to, cut))
      .map(([from, to]) => [from, to]);
    const signature = JSON.stringify(arcs);
    if (seen.has(signature)) continue;
    seen.add(signature);
    yield { cut, arcs };
  }
}

function groupByCrossing(mixture, cut) {
  const groups = new Map();
  for (const family of mixture.families) {
    const path = family.paths[0];
    const index = path.findIndex(vertex => vertex > cut);
    const arc = [path[index - 1], path[index]];
    const key = JSON.stringify(arc);
    if (!groups.has(key)) groups.set(key, { arc, families: [] });
    groups.get(key).families.push(family);
  }
  return groups.values();
}

function pricedFloor(query, graph, entries) {
  const priced = vertexPrices(query, entries);
  if (priced.failure) return undefined;
  const rows = shortestPricedRows(query, graph, priced.fee);
  return query.targets.reduce((sum, target, label) => sum + rows[label][target], 0n) - priced.total;
}

export function discoverThreeRouteCut(queryRaw, witnessRaw, { mixtureRaw, maxSolverQueries = 32 } = {}) {
  if (!Number.isInteger(maxSolverQueries) || maxSolverQueries < 1 || maxSolverQueries > 128) {
    return report({ status: "invalid", error: "invalid_solver_query_budget" });
  }
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return report({ status: "rejected", failure: { condition: input.error } });
  const { query, query_sha256 } = input;
  const zero = canonical({ schema_version: "truth-harness.three-route-vertex-prices.v0", query_sha256, prices: [] });
  const initial = prepareThreeRouteKernelInput(queryRaw, witnessRaw, zero);
  if (initial.status === "rejected") return report({ status: "rejected", failure: initial.failure });
  const bound = { query_sha256, lower_bound: initial.lower_bound, upper_bound: initial.upper_bound };
  const target = BigInt(initial.upper_bound);
  let mixture;
  if (mixtureRaw !== undefined) {
    const tested = replayThreeRoutePriceMixture(queryRaw, mixtureRaw);
    if (tested.status !== "accepted") return report({ status: "rejected", ...bound,
      failure: { condition: "checked_mixture_required", mixture: tested } });
    if (belowTarget(tested.ceiling, target)) mixture = JSON.parse(mixtureRaw);
  }
  const work = { max_solver_queries: maxSolverQueries, solver_queries: 0, exact_branch_bounds: 0,
    mixture_checks: 0, distinct_cuts: 0, excluded_cuts: 0 };
  const attempts = [];

  if (initial.status === "prepared") return report({
    status: "prepared", reason: "zero_prices_close", ...bound, work, attempts, price_packet: zero, verification: initial
  });

  function obstructed(cut) {
    if (!mixture) return;
    for (const { arc, families } of groupByCrossing(mixture, cut)) {
      const child = canonical(restrictThreeRouteCut(query, cut, arc));
      const packet = canonical({ ...mixture, query_sha256: hash(child), families });
      const checked = replayThreeRoutePriceMixture(child, packet);
      work.mixture_checks++;
      if (checked.status === "accepted" && belowTarget(checked.ceiling, target)) return { arc, ceiling: checked.ceiling };
    }
  }

  for (const { cut, arcs } of distinctCuts(query)) {
    work.distinct_cuts++;
    const current = { cut, branches: arcs.length };
    const obstruction = obstructed(cut);
    if (obstruction) {
      work.excluded_cuts++;
      attempts.push({ ...current, status: "excluded_by_mixture", obstruction });
      continue;
    }
    const branches = [];
    let problem;
    for (const arc of arcs) {
      const child = restrictThreeRouteCut(query, cut, arc);
      const { graph } = inspectThreeRouteQuery(canonical(child));
      let entries = [];
      let floor = pricedFloor(child, graph, entries);
      work.exact_branch_bounds++;
      if (floor < target) {
        if (work.solver_queries === maxSolverQueries) {
          attempts.push({ ...current, status: "resource_limit", arc });
          return report({ status: "limited", reason: "solver_query_budget", ...bound, work, attempts });
        }
        const proposal = proposeThreeRoutePrices(child, initial.upper_bound);
        if (proposal.search) work.solver_queries++;
        if (proposal.status !== "sat") {
          problem = { arc, reason: proposal.status };
          break;
        }
        entries = proposal.entries;
        floor = pricedFloor(child, graph, entries);
        work.exact_branch_bounds++;
        if (floor === undefined || floor < target) {
          problem = { arc, reason: "candidate_bound_below_target" };
          break;
        }
      }
      branches.push([...arc, entries]);
    }
    if (problem) {
      attempts.push({ ...current, status: "open_branch", ...problem });
      continue;
    }
    const price_packet = canonical({ schema_version: "truth-harness.three-route-cut-prices.v0", query_sha256, cut, branches });
    const verification = prepareThreeRouteCutOptimum(queryRaw, witnessRaw, price_packet);
    if (verification.status !== "prepared") {
      attempts.push({ ...current, status: "cut_preparation_open", verification: verification.status });
      continue;
    }
    attempts.push({ ...current, status: "prepared" });
    return report({
      status: "prepared", reason: "cut_closes", query_sha256, lower_bound: verification.lower_bound,
      upper_bound: verification.upper_bound, selected_cut: cut, work, attempts, price_packet, verification
    });
  }
  return report({ status: "bounded", reason: "no_closing_cut_checked", ...bound, work, attempts });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let maxSolverQueries;
  if (args[0] === "--max-solver-queries") {
    args.shift();
    const raw = args.shift() ?? "";
    maxSolverQueries = /^[1-9][0-9]*$/u.test(raw) ? Number(raw) : NaN;
  }
  let result;
  if (args.length < 2 || args.length > 3 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: three-route-cut-discovery.mjs [--max-solver-queries N] <canonical-query> <canonical-witness> [mixture]" });
  } else {
    try {
      const [query, witness, mixtureRaw] = await Promise.all(args.map(input => boundedInput(input)));
      result = discoverThreeRouteCut(query, witness, { mixtureRaw, maxSolverQueries });
    } catch {
      result = report({ status: "invalid", error: "input_or_search_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3, limited: 4 }[result.status];
}
