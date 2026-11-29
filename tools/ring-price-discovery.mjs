import { spawnSync } from "node:child_process";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { replayCyclicOrderRouting } from "./cyclic-order-routing-bound.mjs";
import { parseLayeredRoutingQuery } from "./layered-routing-certificate.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { minimumCyclicDeletion } from "./ring-cyclic-deletion.mjs";
import { routeCategoryCosts } from "./ring-route-cost.mjs";
import { vertexPricePacket } from "./ring-vertex-prices.mjs";

const report = fields => ({ schema_version: "truth-harness.layered-routing-price-search.v0", ...fields });
const integerLiteral = value => value < 0n ? `(- ${-value})` : value.toString();
const largestPrice = 10n ** 128n - 1n;

function askForPrices(count, cuts, target, cap) {
  const names = Array.from({ length: count }, (_, i) => `p${i}`);
  const lines = ["(set-logic QF_LIA)", "(set-option :timeout 3000)", "(set-option :produce-models true)"];
  for (const name of names) {
    lines.push(`(declare-const ${name} Int)`, `(assert (and (<= 0 ${name}) (<= ${name} ${cap})))`);
  }
  for (const { cost, coefficients } of cuts) {
    const terms = [integerLiteral(cost)];
    for (const [i, multiplier] of coefficients.entries()) {
      if (multiplier !== 0) terms.push(`(* ${integerLiteral(BigInt(multiplier))} ${names[i]})`);
    }
    const affine = terms.length === 1 ? terms[0] : `(+ ${terms.join(" ")})`;
    lines.push(`(assert (<= ${integerLiteral(target)} ${affine}))`);
  }
  lines.push("(check-sat)", `(get-value (${names.join(" ")}))`);
  const result = spawnSync("z3", ["-in", "-smt2"], {
    input: lines.join("\n"), encoding: "utf8", timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true
  });
  if (result.error) return { status: "unavailable" };
  const output = result.stdout.trim();
  const status = output.split(/\r?\n/u, 1)[0];
  if (status === "unsat") return { status };
  if (status !== "sat" || result.status !== 0) return { status: "unavailable" };
  const mapping = new Map([...output.matchAll(/\((p[0-9]+)\s+([0-9]+)\)/gu)]
    .map(([, name, amount]) => [name, BigInt(amount)]));
  const prices = names.map(name => mapping.get(name));
  if (prices.some(amount => amount === undefined || amount > cap)) return { status: "unavailable" };
  return { status: "sat", prices };
}

function relaxedCut(query, outgoing, orders, table, coordinates) {
  const width = query.widths[0];
  const profiles = query.sources.map((source, label) =>
    routeCategoryCosts(outgoing, width, source, query.targets[label], table, true));
  const bases = profiles.map(({ ordinary, deviating }) =>
    ordinary === undefined || (deviating !== undefined && deviating < ordinary) ? deviating : ordinary);
  const charges = profiles.map(({ deviating }, label) =>
    deviating === undefined ? undefined : deviating - bases[label]);
  const { penalty, keptLabels } = minimumCyclicDeletion(orders.source_order, orders.target_order, charges);
  if (penalty === undefined) throw new Error("A checked feasible witness requires an eligible deviation cover.");
  const kept = new Set(keptLabels);
  const paths = profiles.map(({ ordinary, deviating, paths }, label) =>
    !kept.has(label) || ordinary === undefined || (deviating !== undefined && deviating < ordinary) ? paths[1] : paths[0]);
  const coefficients = coordinates.map(([layer, vertex]) =>
    paths.reduce((number, path) => number + Number(path[layer] === vertex), -1));
  let cost = 0n;
  for (const path of paths) {
    for (const [layer, edges] of outgoing.entries()) {
      const [_, amount] = edges[path[layer]].find(([to]) => to === path[layer + 1]);
      cost += amount;
    }
  }
  return { affine: { cost, coefficients }, paths };
}

export function discoverVertexPrices(queryRaw, witnessRaw, { maxPrice, maxRounds = 24 } = {}) {
  const initial = replayCyclicOrderRouting(queryRaw, witnessRaw, { routeCostSurcharge: true });
  if (initial.status !== "accepted" || initial.upper_bound === undefined) {
    return report({ status: "rejected", reason: "checked_feasible_witness_required", verification: initial });
  }
  const { query, outgoing, query_sha256 } = parseLayeredRoutingQuery(queryRaw);
  const upper = BigInt(initial.upper_bound);
  const gap = upper - BigInt(initial.lower_bound);
  const cap = maxPrice ?? (gap <= largestPrice ? gap : largestPrice);
  if (typeof cap !== "bigint" || cap < 0n || cap > largestPrice ||
    !Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 24) {
    return report({ status: "invalid", reason: "invalid_search_budget" });
  }
  const width = query.widths[0];
  const coordinates = query.widths.slice(1, -1).flatMap((_, layer) =>
    Array.from({ length: width }, (_, vertex) => [layer + 1, vertex]));
  const cuts = [];
  const rounds = [];
  let ceiling = upper;

  function evaluate(prices, target) {
    const entries = coordinates.flatMap(([layer, vertex], index) =>
      prices[index] === 0n ? [] : [[layer, vertex, prices[index].toString()]]);
    const price_packet = vertexPricePacket(query_sha256, entries);
    const verification = replayCyclicOrderRouting(queryRaw, witnessRaw, { vertexPricesRaw: price_packet });
    if (verification.status !== "accepted" || verification.lower_bound === undefined) {
      throw new Error("The generated price packet did not replay.");
    }
    const table = query.widths.map(size => Array(size));
    for (const [layer, vertex, amount] of entries) table[layer][vertex] = BigInt(amount);
    const { affine, paths } = relaxedCut(query, outgoing, initial, table, coordinates);
    const affineValue = prices.reduce((sum, price, index) => sum + BigInt(affine.coefficients[index]) * price, affine.cost);
    if (affineValue !== BigInt(verification.lower_bound)) throw new Error("The active paths disagree with priced replay.");
    cuts.push(affine);
    rounds.push({ status: "priced", target: target?.toString() ?? null, prices: entries,
      lower_bound: verification.lower_bound, relaxed_cost: affine.cost.toString(), relaxed_paths: paths });
    return { price_packet, verification };
  }

  let best = evaluate(coordinates.map(() => 0n));
  let bestValue = BigInt(best.verification.lower_bound);
  function finish(reason) {
    return report({ status: bestValue === upper ? "closed" : "bounded", reason, query_sha256,
      max_price: cap.toString(), search_ceiling: ceiling.toString(), priced_vertices: coordinates.length,
      ...best, rounds });
  }
  if (bestValue === upper) return finish("initial_bound_matches_witness");
  if (coordinates.length === 0 || cap === 0n) return finish("zero_price_space");
  let target = upper;
  for (let iteration = 0; iteration < maxRounds; iteration++) {
    const answer = askForPrices(coordinates.length, cuts, target, cap);
    if (answer.status === "unavailable") return finish("solver_unavailable");
    if (answer.status === "unsat") {
      ceiling = target - 1n;
      rounds.push({ status: "unsat", target: target.toString() });
    } else {
      const candidate = evaluate(answer.prices, target);
      const result = BigInt(candidate.verification.lower_bound);
      if (result > bestValue) {
        best = candidate;
        bestValue = result;
      }
      if (bestValue === upper) return finish("bound_matches_witness");
      if (result < target) continue;
    }
    if (bestValue === ceiling) return finish("price_search_ceiling_met");
    target = bestValue + (ceiling - bestValue + 1n) / 2n;
  }
  return finish("iteration_budget");
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === fileURLToPath(import.meta.url));
if (main) {
  const args = process.argv.slice(2);
  let maxPrice;
  if (args[0] === "--max-price") {
    args.shift();
    const cap = args.shift();
    if (/^(?:0|[1-9][0-9]{0,127})$/u.test(cap ?? "")) maxPrice = BigInt(cap);
    else args.length = 0;
  }
  let result;
  if (args.length !== 2 || args.some(path => path.startsWith("--")) || args.every(path => path === "-")) {
    result = report({ status: "invalid", reason: "Usage: ring-price-discovery.mjs [--max-price integer] <query.json|-> <witness.json|->" });
  } else {
    try {
      result = discoverVertexPrices(await boundedInput(args[0]), await boundedInput(args[1]), { maxPrice });
    } catch (error) {
      result = report({ status: "invalid", reason: error.message });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "closed" || result.status === "bounded" ? 0 : result.status === "rejected" ? 1 : 2;
}
