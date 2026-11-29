import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { prepareThreeRouteKernelInput } from "./three-route-kernel-input.mjs";
import { integerLiteral, largestPrice, runZ3PriceModel } from "./z3-price-model.mjs";

const report = fields => ({
  schema_version: "truth-harness.three-route-price-discovery.v0",
  scope: "integer-arrival-price-proposals-for-three-masked-DAG-routes",
  ...fields
});
const packet = (query_sha256, prices) => JSON.stringify({
  schema_version: "truth-harness.three-route-vertex-prices.v0", query_sha256, prices
}) + "\n";
const hash = source => createHash("sha256").update(source).digest("hex");

function priceConstraints(query, optimum) {
  const vertices = Array.from({ length: query.vertex_count }, (_, vertex) => vertex);
  const arriving = vertices.map(() => 0);
  for (const [, to, , mask] of query.edges) arriving[to] |= mask;
  // A price paid by at most one commodity cannot improve the discounted bound.
  const chargeSites = vertices.filter(vertex => (arriving[vertex] & (arriving[vertex] - 1)) !== 0);
  const prices = chargeSites.map(vertex => "p" + vertex);
  const chargeTerms = new Map(chargeSites.map((vertex, i) => [vertex, prices[i]]));
  const rows = query.sources.map((_, label) => vertices.map(vertex => "d" + label + "_" + vertex));
  const clauses = ["(set-logic QF_LIA)", "(set-option :timeout 3000)", "(set-option :produce-models true)"];
  for (const name of prices) {
    clauses.push("(declare-const " + name + " Int)",
      "(assert (and (<= 0 " + name + ") (<= " + name + " " + largestPrice + ")))");
  }
  let arc_inequalities = 0;
  for (const [label, row] of rows.entries()) {
    for (const name of row) clauses.push("(declare-const " + name + " Int)");
    clauses.push("(assert (= " + row[query.sources[label]] + " 0))");
    for (const [from, to, cost, mask] of query.edges) {
      if (!(mask & (1 << label))) continue;
      clauses.push("(assert (<= " + row[to] + " (+ " + row[from] + " " + integerLiteral(BigInt(cost)) +
        " " + (chargeTerms.get(to) ?? "0") + ")))");
      arc_inequalities++;
    }
  }
  const targets = rows.map((row, label) => row[query.targets[label]]);
  const discount = prices.length > 1 ? "(+ " + prices.join(" ") + ")" : (prices[0] ?? "0");
  clauses.push("(assert (= (- (+ " + targets.join(" ") + ") " + discount + ") " +
    integerLiteral(BigInt(optimum)) + "))");
  return { clauses, prices, chargeSites, arc_inequalities };
}

export function proposeThreeRoutePrices(query, target) {
  const { clauses, prices, chargeSites, arc_inequalities } = priceConstraints(query, target);
  if (chargeSites.length === 0) return { status: "empty" };
  const result = runZ3PriceModel(clauses, prices, largestPrice);
  const search = { engine: "z3", status: result.status, arc_inequalities, price_variables: chargeSites.length,
    formula_sha256: hash(clauses.join("\n")) };
  if (result.status !== "sat") return { status: result.status, search };
  const entries = result.prices.flatMap((amount, i) => amount === 0n ? [] : [[chargeSites[i], String(amount)]]);
  return { status: "sat", search, entries };
}

export function discoverThreeRoutePrices(queryRaw, witnessRaw) {
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return report({ status: "rejected", reason: input.error });
  const { query, query_sha256 } = input;
  const zero = packet(query_sha256, []);
  const initial = prepareThreeRouteKernelInput(queryRaw, witnessRaw, zero);
  if (initial.status === "rejected") return report({ status: "rejected", reason: "unchecked_input", verification: initial });
  const bound = { query_sha256, lower_bound: initial.lower_bound, upper_bound: initial.upper_bound };
  if (initial.status === "prepared") {
    return report({ status: "prepared", ...bound, price_packet: zero, reason: "zero_prices_close", verification: initial });
  }
  const proposal = proposeThreeRoutePrices(query, initial.upper_bound);
  if (proposal.status === "empty") {
    return report({ status: "bounded", ...bound, reason: "no_shared_arrival_prices",
      price_packet: zero, verification: initial });
  }
  const { search } = proposal;
  if (proposal.status !== "sat") {
    return report({ status: "bounded", ...bound,
      reason: proposal.status === "unsat" ? "no_integral_price_candidate" : "solver_unavailable",
      search, price_packet: zero, verification: initial });
  }
  const proposed = packet(query_sha256, proposal.entries);
  const verification = prepareThreeRouteKernelInput(queryRaw, witnessRaw, proposed);
  if (verification.status !== "prepared") {
    return report({ status: "bounded", ...bound, reason: "candidate_did_not_close", search,
      price_packet: zero, verification: initial });
  }
  return report({ status: "prepared", query_sha256, search, price_packet: proposed,
    lower_bound: verification.lower_bound, upper_bound: verification.upper_bound, verification });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 2 || args.some(arg => !arg || arg.startsWith("--")) || args.every(arg => arg === "-")) {
    result = report({ status: "invalid", error: "Usage: three-route-price-discovery.mjs <canonical-query.json> <canonical-witness.json>" });
  } else {
    try {
      result = discoverThreeRoutePrices(await boundedInput(args[0]), await boundedInput(args[1]));
    } catch {
      result = report({ status: "invalid", error: "input_or_search_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
