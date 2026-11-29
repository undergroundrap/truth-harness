import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexIndex, dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { prepareThreeRouteCutOptimum, restrictThreeRouteCut } from "./three-route-cut-optimum.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { planThreeRouteSeries } from "./three-route-series.mjs";
import { evaluateThreeRoutePaths, replayThreeRouteWitness } from "./three-route-witness.mjs";
import {
  maskedWireWitnessProof, renderMaskedWireInput, renderWirePriceHints, shortestPricedRows, vertexPrices
} from "./three-route-kernel-input.mjs";

const modelDir = new URL("../docs/examples/lean-three-route-wire/", import.meta.url);
const seriesPacketSchema = z.strictObject({
  schema_version: z.literal("truth-harness.three-route-series-cut-prices.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  separators: z.array(dagVertexIndex).min(1).max(dagVertexLimit - 1),
  block_prices: z.array(z.unknown()).min(2).max(dagVertexLimit)
});
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const leanInt = value => String(value).startsWith("-") ? "(" + String(value) + ")" : String(value);
const leanPair = ([from, to]) => "(" + from + ", " + to + ")";
const readModel = file => readFileSync(new URL(file, modelDir), "utf8").replace(/\r\n/gu, "\n").trimEnd();
const report = fields => ({ schema_version: "truth-harness.three-route-series-optimum-report.v0",
  scope: "typed-series-composition-of-complete-block-cut-bounds", ...fields });

const theorem = [
  "set_option maxRecDepth 8192 in",
  "set_option maxHeartbeats 1000000 in",
  "theorem three_wire_series_optimum :",
  "    ∃ query witness, mwJsonQuery query = canonicalMaskedQueryText ∧",
  "      mwJsonWitness witness = canonicalMaskedWitnessText ∧ witness.cost = canonicalMaskedCost ∧",
  "      MaskedWireOptimal query witness := by"
].join("\n");
const higherLimits = ["set_option maxRecDepth 8192 in", "set_option maxHeartbeats 1000000 in"];

function renderBlock({ offset, query, prices, bound, branchBounds }, index, declarations) {
  const block = "seriesBlock" + index;
  const cut = prices.cut + offset;
  const order = branchBounds.map(({ arc }) => arc);
  const choices = order.map(arc => arc.map(vertex => vertex + offset));
  const entered = new Map(prices.branches.map(([from, to, fees]) => [JSON.stringify([from, to]), fees]));
  const lines = [
    ...higherLimits,
    "private theorem seriesBound" + index + " : MWLowerBound " + block + " " + leanInt(bound) + " := by",
    "  have cover : ∀ pivot, pivot ∈ mwCutChoices " + block + ".edges 0 " + cut + " →",
    "      MWCutCase " + block + " " + cut + " pivot " + leanInt(bound) + " := by",
    "    intro pivot member",
    "    have choices : mwCutChoices " + block + ".edges 0 " + cut + " = [" + choices.map(leanPair).join(", ") + "] := by decide",
    "    rw [choices] at member",
    "    simp only [List.mem_cons, List.not_mem_nil, or_false] at member",
    order.length === 1 ? "    subst pivot" : "    rcases member with " + order.map(() => "rfl").join(" | ")
  ];
  for (const [position, localArc] of order.entries()) {
    const prefix = "series" + index + "Branch" + position;
    const entries = entered.get(JSON.stringify(localArc));
    const branch = restrictThreeRouteCut(query, prices.cut, localArc);
    const { graph } = inspectThreeRouteQuery(canonical(branch));
    const fee = vertexPrices(query, entries).fee;
    const potentials = shortestPricedRows(query, graph, fee).map(row =>
      [...Array(offset).fill(0n), ...row]);
    declarations.push(...renderWirePriceHints(entries.map(([vertex, amount]) => [vertex + offset, amount]), potentials, prefix));
    const [fees, d0, d1, d2] = ["Fees", "D0", "D1", "D2"].map(suffix => prefix + suffix);
    lines.push("    " + (order.length === 1 ? "" : "· ") + "exact ⟨" + [fees, d0, d1, d2].join(", ") + ",",
      "        mw_fee_check_sound " + fees + " (by decide), by decide, by decide, by decide,",
      "        mw_cut_edge_check_sound " + block + " " + cut + " " + leanPair(choices[position]) + " " + fees + " " + d0 + " (by decide),",
      "        mw_edge_check_sound " + block + " 1 " + fees + " " + d1 + " (by decide),",
      "        mw_edge_check_sound " + block + " 2 " + fees + " " + d2 + " (by decide), by decide⟩");
  }
  lines.push("  exact mw_cut_split_lower " + block + " " + cut + " " + leanInt(bound),
    "    (mw_forward_check_sound " + block + " (by decide)) (by decide) (by decide) cover");
  return lines.join("\n");
}

function renderSeriesProof(input, separators, blocks) {
  const { model, trusted, declarations } = renderMaskedWireInput(input);
  const common = [model, readModel("CutSplit.lean"), readModel("Series.lean"), trusted, ""].join("\n\n");
  const tails = ["decodedMaskedQuery"];
  const crossingNames = [];
  for (const [index, { cut, crossings }] of separators.entries()) {
    const bridges = crossings.map(([from, to, cost, mask], label) => {
      const name = "seriesBridge" + index + "At" + label;
      declarations.push("private def " + name + " : MaskedWireArc := ⟨" + [from, to, leanInt(cost), mask].join(", ") + "⟩");
      return name;
    }).join(" ");
    crossingNames.push(bridges);
    const suffix = " " + tails[index] + " " + cut + " " + bridges;
    declarations.push("private def seriesBlock" + index + " := mwSeriesLeft" + suffix,
      "private def seriesTail" + (index + 1) + " := mwSeriesRight" + suffix);
    tails.push("seriesTail" + (index + 1));
  }
  declarations.push("private def seriesBlock" + (blocks.length - 1) + " := " + tails.at(-1));
  const bounds = blocks.map((block, index) => renderBlock(block, index, declarations));
  let tailBound = BigInt(blocks.at(-1).bound);
  let tailProof = "seriesBound" + (blocks.length - 1);
  for (let index = separators.length - 1; index >= 0; index--) {
    const { cut, crossings } = separators[index];
    const left = BigInt(blocks[index].bound);
    const combined = left + crossings.reduce((sum, arc) => sum + BigInt(arc[2]), 0n) + tailBound;
    bounds.push([...higherLimits,
      "private theorem seriesTailBound" + index + " : MWLowerBound " + tails[index] + " " + leanInt(combined) + " := by",
      "  exact mw_series_lower " + tails[index] + " " + cut + " " + crossingNames[index] + " " + leanInt(left) + " " + leanInt(tailBound),
      "    (mw_forward_check_sound " + tails[index] + " (by decide)) (by decide) (by decide) (by decide)",
      "    (by decide) (by decide) (by decide) seriesBound" + index + " " + tailProof].join("\n"));
    tailBound = combined;
    tailProof = "seriesTailBound" + index;
  }
  const proof = [...maskedWireWitnessProof, "  · exact " + tailProof].join("\n");
  return { challenge_source: common + theorem + "\n  sorry\n", solution_source:
    common + declarations.join("\n") + "\n\n" + bounds.join("\n\n") + "\n\n" + theorem + "\n" + proof + "\n" };
}

export function prepareThreeRouteSeriesOptimum(queryRaw, witnessRaw, pricesRaw) {
  const checked = replayThreeRouteWitness(queryRaw, witnessRaw);
  if (checked.status !== "accepted") return report({ status: "rejected", failure: { condition: "valid_witness_required", witness: checked } });
  const { query, query_sha256 } = inspectThreeRouteQuery(queryRaw);
  const { schema_version, cost, paths } = JSON.parse(witnessRaw);
  const witness = { schema_version, query_sha256, cost, paths };
  const context = { query_sha256, witness_sha256: checked.witness_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (queryRaw !== canonical(query)) return reject({ condition: "canonical_query_bytes_required" });
  if (witnessRaw !== canonical(witness)) return reject({ condition: "canonical_witness_bytes_required" });
  const prices = readDagReplayPacket(pricesRaw, seriesPacketSchema);
  if (!prices) return reject({ condition: "invalid_series_prices_shape" });
  if (prices.query_sha256 !== query_sha256) return reject({ condition: "series_prices_query_digest_mismatch" });
  context.series_prices_sha256 = hash(pricesRaw);
  const plan = planThreeRouteSeries(query, prices.separators);
  if (plan.failure) return reject(plan.failure);
  const { separators, blocks, bridgeCost } = plan;
  if (blocks.length !== prices.block_prices.length) return reject({ condition: "incomplete_series_price_blocks" });
  let lower = bridgeCost;
  for (const [index, block] of blocks.entries()) {
    const localRaw = canonical(block.query);
    const local = inspectThreeRouteQuery(localRaw);
    const blockPaths = paths.map(path => path.filter(vertex => vertex >= block.offset &&
      vertex < block.offset + block.query.vertex_count).map(vertex => vertex - block.offset));
    const value = evaluateThreeRoutePaths(local.query, local.graph, blockPaths);
    if (value.failure) return reject({ condition: "series_witness_projection_failed", block: index, projection: value.failure });
    const localWitness = canonical({ schema_version, query_sha256: local.query_sha256, cost: String(value.cost), paths: blockPaths });
    const supplied = prices.block_prices[index];
    const leaf = prepareThreeRouteCutOptimum(localRaw, localWitness, canonical(supplied));
    if (leaf.status !== "prepared") return reject({ condition: "complete_block_cut_required", block: index,
      block_status: leaf.status, ...(leaf.failure ? { block_failure: leaf.failure } : {}) });
    block.prices = supplied;
    block.bound = leaf.lower_bound;
    block.branchBounds = leaf.branch_bounds;
    lower += BigInt(block.bound);
  }
  const lower_bound = String(lower), upper_bound = checked.upper_bound;
  if (lower_bound !== upper_bound) return reject({ condition: "inconsistent_series_bounds", lower_bound, upper_bound });
  const proof = renderSeriesProof({ query, witness, queryRaw, witnessRaw }, separators, blocks);
  return report({ status: "prepared", ...context, theorem: "three_wire_series_optimum", lower_bound, upper_bound,
    bridge_cost: String(bridgeCost), block_bounds: blocks.map(block => ({ offset: block.offset, lower_bound: block.bound,
      branches: block.branchBounds.length })), challenge_sha256: hash(proof.challenge_source), solution_sha256: hash(proof.solution_source), ...proof });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 3 || args.some(arg => !arg || arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: three-route-series-optimum.mjs <canonical-query> <canonical-witness> <series-prices>" });
  } else {
    try {
      const [query, witness, prices] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareThreeRouteSeriesOptimum(query, witness, prices);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2 }[result.status];
}
