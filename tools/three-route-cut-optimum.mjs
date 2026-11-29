import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexIndex, dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { replayThreeRouteWitness } from "./three-route-witness.mjs";
import {
  maskedWireWitnessProof, renderMaskedWireInput, renderWirePriceHints, shortestPricedRows,
  vertexPriceEntriesSchema, vertexPrices
} from "./three-route-kernel-input.mjs";

const cutModelFile = new URL("../docs/examples/lean-three-route-wire/CutSplit.lean", import.meta.url);
const cutPricesSchema = z.strictObject({
  schema_version: z.literal("truth-harness.three-route-cut-prices.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  cut: dagVertexIndex,
  branches: z.array(z.tuple([dagVertexIndex, dagVertexIndex, vertexPriceEntriesSchema])).min(1)
    .max(dagVertexLimit * (dagVertexLimit - 1) / 2)
});
const report = fields => ({
  schema_version: "truth-harness.three-route-cut-optimum-report.v0",
  scope: "typed-proof-preparation-for-a-complete-monotone-cut-of-commodity-zero",
  ...fields
});
const hash = raw => createHash("sha256").update(raw).digest("hex");
const crosses = (from, to, cut) => from <= cut && cut < to;
const arcKey = (from, to) => from * dagVertexLimit + to;
const leanPair = (from, to) => "(" + from + ", " + to + ")";

function retainedMask(from, to, mask, cut, [selectedFrom, selectedTo]) {
  return crosses(from, to, cut) && (from !== selectedFrom || to !== selectedTo) ? mask & ~1 : mask;
}

export function restrictThreeRouteCut(query, cut, pivot) {
  const edges = query.edges.flatMap(([from, to, cost, mask]) => {
    const retained = retainedMask(from, to, mask, cut, pivot);
    return retained ? [[from, to, cost, retained]] : [];
  });
  return { ...query, edges };
}

function cutBranchRows(graph, cut, pivot) {
  return { forward: graph.forward.map((row, from) => from <= cut ?
    row.map(([to, cost, mask]) => [to, cost, retainedMask(from, to, mask, cut, pivot)]) : row) };
}

const theorem = [
  "set_option maxRecDepth 8192 in",
  "set_option maxHeartbeats 1000000 in",
  "theorem three_wire_cut_optimum :",
  "    ∃ query witness, mwJsonQuery query = canonicalMaskedQueryText ∧",
  "      mwJsonWitness witness = canonicalMaskedWitnessText ∧ witness.cost = canonicalMaskedCost ∧",
  "      MaskedWireOptimal query witness := by"
].join("\n");

function renderCutProof(input, cut, branches) {
  const { model, trusted, declarations } = renderMaskedWireInput(input);
  const cutModel = readFileSync(cutModelFile, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const common = model + "\n\n" + cutModel + "\n\n" + trusted + "\n\n";
  const decoded = [...declarations, ...branches.flatMap(({ entries, potentials }, i) =>
    renderWirePriceHints(entries, potentials, "branch" + i))].join("\n");
  const choices = "[" + branches.map(({ arc }) => leanPair(...arc)).join(", ") + "]";
  const proof = [
    ...maskedWireWitnessProof,
    "  · intro v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint",
    "    have cover : ∀ pivot, pivot ∈ mwCutChoices decodedMaskedQuery.edges 0 " + cut + " →",
    "        MWCutCase decodedMaskedQuery " + cut + " pivot decodedMaskedWitness.cost := by",
    "      intro pivot member",
    "      have choices : mwCutChoices decodedMaskedQuery.edges 0 " + cut + " = " + choices + " := by decide",
    "      rw [choices] at member",
    "      simp only [List.mem_cons, List.not_mem_nil, or_false] at member",
    branches.length === 1 ? "      subst pivot" :
      "      rcases member with " + branches.map(() => "rfl").join(" | "),
    ...branches.flatMap(({ arc }, i) => {
      const prefix = "branch" + i;
      const first = branches.length === 1 ? "      exact " : "      · exact ";
      const fees = prefix + "Fees";
      const potentials = [0, 1, 2].map(lane => prefix + "D" + lane);
      return [
        first + "⟨" + fees + ", " + potentials.join(", ") + ",",
        "          mw_fee_check_sound " + fees + " (by decide), by decide, by decide, by decide,",
        "          mw_cut_edge_check_sound decodedMaskedQuery " + cut + " " + leanPair(...arc) + " " + fees + " " +
          potentials[0] + " (by decide),",
        "          mw_edge_check_sound decodedMaskedQuery 1 " + fees + " " + potentials[1] + " (by decide),",
        "          mw_edge_check_sound decodedMaskedQuery 2 " + fees + " " + potentials[2] + " (by decide), by decide⟩"
      ];
    }),
    "    exact mw_cut_split_lower decodedMaskedQuery " + cut + " decodedMaskedWitness.cost",
    "      (mw_forward_check_sound decodedMaskedQuery (by decide)) (by decide) (by decide) cover",
    "      v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint"
  ].join("\n");
  return { challenge_source: common + theorem + "\n  sorry\n",
    solution_source: common + decoded + "\n\n" + theorem + "\n" + proof + "\n" };
}

export function prepareThreeRouteCutOptimum(queryRaw, witnessRaw, pricesRaw) {
  const checked = replayThreeRouteWitness(queryRaw, witnessRaw);
  if (checked.status !== "accepted") return report({
    status: "rejected", failure: { condition: "valid_witness_required", witness: checked }
  });
  const { query, query_sha256, graph } = inspectThreeRouteQuery(queryRaw);
  const { schema_version, cost, paths } = JSON.parse(witnessRaw);
  const witness = { schema_version, query_sha256, cost, paths };
  const context = { query_sha256, witness_sha256: checked.witness_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (queryRaw !== JSON.stringify(query) + "\n") return reject({ condition: "canonical_query_bytes_required" });
  if (witnessRaw !== JSON.stringify(witness) + "\n") return reject({ condition: "canonical_witness_bytes_required" });
  const hints = readDagReplayPacket(pricesRaw, cutPricesSchema);
  if (!hints) return reject({ condition: "invalid_cut_prices_shape" });
  context.cut_prices_sha256 = hash(pricesRaw);
  if (hints.query_sha256 !== query_sha256) return reject({ condition: "cut_prices_query_digest_mismatch" });
  const cut = hints.cut;
  if (!(query.sources[0] <= cut && cut < query.targets[0])) {
    return reject({ condition: "inactive_first_commodity_cut", cut });
  }

  const expected = query.edges.filter(([from, to, , mask]) => (mask & 1) && crosses(from, to, cut))
    .map(([from, to]) => [from, to]);
  const entered = new Map();
  for (const [from, to, fees] of hints.branches) {
    const key = arcKey(from, to);
    if (entered.has(key)) return reject({ condition: "duplicate_cut_branch", arc: [from, to] });
    entered.set(key, fees);
  }
  const expectedKeys = new Set(expected.map(arc => arcKey(...arc)));
  const missing = expected.filter(arc => !entered.has(arcKey(...arc)));
  const unexpected = hints.branches.filter(([from, to]) => !expectedKeys.has(arcKey(from, to)))
    .map(([from, to]) => [from, to]);
  if (missing.length || unexpected.length) return reject({ condition: "incomplete_cut_split", missing, unexpected });

  const branches = [];
  for (const arc of expected) {
    const entries = entered.get(arcKey(...arc));
    const priced = vertexPrices(query, entries);
    if (priced.failure) return reject({ arc, ...priced.failure });
    const potentials = shortestPricedRows(query, cutBranchRows(graph, cut, arc), priced.fee);
    const lower = query.targets.reduce((sum, target, label) => sum + potentials[label][target], 0n) - priced.total;
    branches.push({ arc, entries, potentials, lower });
  }
  const lower = branches.reduce((floor, entry) => entry.lower < floor ? entry.lower : floor, branches[0].lower);
  const upper_bound = checked.upper_bound;
  context.cut = cut;
  context.branch_bounds = branches.map(({ arc, lower }) => ({ arc, lower_bound: String(lower) }));
  if (lower > BigInt(upper_bound)) return reject({ condition: "inconsistent_optimum_bounds" });
  const lower_bound = String(lower);
  if (lower_bound !== upper_bound) return report({ status: "bounded", ...context, lower_bound, upper_bound });
  const proof = renderCutProof({ query, witness, queryRaw, witnessRaw }, cut, branches);
  return report({ status: "prepared", ...context, theorem: "three_wire_cut_optimum", lower_bound, upper_bound,
    challenge_sha256: hash(proof.challenge_source), solution_sha256: hash(proof.solution_source), ...proof });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 3 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: three-route-cut-optimum.mjs <canonical-query.json> <canonical-witness.json> <cut-prices.json>" });
  } else {
    try {
      const [query, witness, prices] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareThreeRouteCutOptimum(query, witness, prices);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
