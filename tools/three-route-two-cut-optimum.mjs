import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexIndex, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { replayThreeRouteWitness } from "./three-route-witness.mjs";
import { restrictThreeRouteCut } from "./three-route-cut-optimum.mjs";
import {
  maskedWireWitnessProof, renderMaskedWireInput, renderWirePriceHints, shortestPricedRows,
  vertexPriceEntriesSchema, vertexPrices
} from "./three-route-kernel-input.mjs";

const cutModel = new URL("../docs/examples/lean-three-route-wire/CutSplit.lean", import.meta.url);
const treeModel = new URL("../docs/examples/lean-three-route-wire/CutTree.lean", import.meta.url);
const arcSchema = z.tuple([dagVertexIndex, dagVertexIndex]);
const priceSchema = z.strictObject({
  schema_version: z.literal("truth-harness.three-route-two-cut-prices.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  cuts: z.tuple([dagVertexIndex, dagVertexIndex]),
  leaves: z.array(z.tuple([arcSchema, arcSchema, vertexPriceEntriesSchema])).min(1)
});
const report = fields => ({
  schema_version: "truth-harness.three-route-two-cut-optimum-report.v0",
  scope: "typed-proof-preparation-for-two-complete-cuts-of-commodity-zero",
  ...fields
});
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const key = (first, second) => JSON.stringify([first, second]);
const leanArc = ([from, to]) => "(" + from + ", " + to + ")";
const readModel = url => readFileSync(url, "utf8").replace(/\r\n/gu, "\n").trimEnd();

const theorem = [
  "set_option maxRecDepth 8192 in",
  "set_option maxHeartbeats 1000000 in",
  "theorem three_wire_two_cut_optimum :",
  "    ∃ query witness, mwJsonQuery query = canonicalMaskedQueryText ∧",
  "      mwJsonWitness witness = canonicalMaskedWitnessText ∧ witness.cost = canonicalMaskedCost ∧",
  "      MaskedWireOptimal query witness := by"
].join("\n");

function casesOfCut(cut, arcs, variable) {
  return [
    "refine .split " + cut + " (by decide) (by decide) ?_",
    "intro " + variable + " member",
    "have choices : mwCutChoices decodedMaskedQuery.edges 0 " + cut + " = [" +
      arcs.map(leanArc).join(", ") + "] := by decide",
    "rw [choices] at member",
    "simp only [List.mem_cons, List.not_mem_nil, or_false] at member",
    arcs.length === 1 ? "subst " + variable : "rcases member with " + arcs.map(() => "rfl").join(" | ")
  ];
}

function renderTwoCutProof(input, cuts, crossingChoices, leaves) {
  const { model, trusted, declarations } = renderMaskedWireInput(input);
  const common = [model, readModel(cutModel), readModel(treeModel), trusted, ""].join("\n\n");
  const decoded = [...declarations, ...leaves.flatMap(({ entries, potentials }, index) =>
    renderWirePriceHints(entries, potentials, "leaf" + index))].join("\n");
  const tree = [];
  const [firstCut, secondCut] = cuts;
  const [firstArcs, secondArcs] = crossingChoices;
  tree.push(...casesOfCut(firstCut, firstArcs, "first").map(line => "      " + line));
  for (const [firstIndex, first] of firstArcs.entries()) {
    const inner = casesOfCut(secondCut, secondArcs, "second");
    const indent = firstArcs.length > 1 ? "        " : "      ";
    if (firstArcs.length > 1) tree.push("      · " + inner.shift());
    tree.push(...inner.map(line => indent + line));
    for (const [secondIndex, second] of secondArcs.entries()) {
      const prefix = "leaf" + (firstIndex * secondArcs.length + secondIndex);
      const fees = prefix + "Fees", d0 = prefix + "D0", d1 = prefix + "D1", d2 = prefix + "D2";
      const decisions = "[(" + secondCut + ", " + leanArc(second) + "), (" + firstCut + ", " + leanArc(first) + ")]";
      const deeper = indent + "    ";
      tree.push(indent + (secondArcs.length > 1 ? "· " : "") + "exact .priced ⟨" + [fees, d0, d1, d2].join(", ") + ",");
      tree.push(deeper + "mw_fee_check_sound " + fees + " (by decide), by decide, by decide, by decide,");
      tree.push(deeper + "mw_tree_edge_check_sound decodedMaskedQuery " + decisions + " " + fees + " " + d0 + " (by decide),");
      tree.push(deeper + "mw_edge_check_sound decodedMaskedQuery 1 " + fees + " " + d1 + " (by decide),");
      tree.push(deeper + "mw_edge_check_sound decodedMaskedQuery 2 " + fees + " " + d2 + " (by decide), by decide⟩");
    }
  }
  const proof = [
    ...maskedWireWitnessProof,
    "  · intro v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint",
    "    have tree : MWCutTree decodedMaskedQuery decodedMaskedWitness.cost [] := by",
    ...tree,
    "    exact mw_cut_tree_lower decodedMaskedQuery decodedMaskedWitness.cost tree",
    "      (mw_forward_check_sound decodedMaskedQuery (by decide))",
    "      v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint (by simp)"
  ].join("\n");
  return { challenge_source: common + theorem + "\n  sorry\n",
    solution_source: common + decoded + "\n\n" + theorem + "\n" + proof + "\n" };
}

export function prepareThreeRouteTwoCutOptimum(queryRaw, witnessRaw, pricesRaw) {
  const checked = replayThreeRouteWitness(queryRaw, witnessRaw);
  if (checked.status !== "accepted") return report({
    status: "rejected", failure: { condition: "valid_witness_required", witness: checked }
  });
  const { query, query_sha256 } = inspectThreeRouteQuery(queryRaw);
  const { schema_version, cost, paths } = JSON.parse(witnessRaw);
  const witness = { schema_version, query_sha256, cost, paths };
  const context = { query_sha256, witness_sha256: checked.witness_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (queryRaw !== canonical(query)) return reject({ condition: "canonical_query_bytes_required" });
  if (witnessRaw !== canonical(witness)) return reject({ condition: "canonical_witness_bytes_required" });
  const hints = readDagReplayPacket(pricesRaw, priceSchema);
  if (!hints) return reject({ condition: "invalid_two_cut_prices_shape" });
  context.two_cut_prices_sha256 = hash(pricesRaw);
  if (hints.query_sha256 !== query_sha256) return reject({ condition: "two_cut_prices_query_digest_mismatch" });
  const cuts = hints.cuts;
  const [firstCut, secondCut] = cuts;
  if (!(query.sources[0] <= firstCut && firstCut < secondCut && secondCut < query.targets[0])) {
    return reject({ condition: "inactive_or_unordered_cuts", cuts });
  }
  const choices = cuts.map(cut => query.edges.filter(([from, to, , mask]) =>
    (mask & 1) && from <= cut && cut < to).map(([from, to]) => [from, to]));
  const [firstArcs, secondArcs] = choices;
  const allowed = choices.map(row => new Set(row.map(arc => JSON.stringify(arc))));
  const entered = new Map();
  for (const [first, second, entries] of hints.leaves) {
    if (!allowed[0].has(JSON.stringify(first)) || !allowed[1].has(JSON.stringify(second))) {
      return reject({ condition: "unowned_or_noncrossing_leaf_arc", arcs: [first, second] });
    }
    const leafKey = key(first, second);
    if (entered.has(leafKey)) return reject({ condition: "duplicate_nested_leaf", arcs: [first, second] });
    entered.set(leafKey, entries);
  }
  const expected = firstArcs.length * secondArcs.length;
  if (entered.size !== expected) return reject({ condition: "incomplete_two_cut_cover", expected, supplied: entered.size });

  const leaves = [];
  for (const first of firstArcs) {
    const firstView = restrictThreeRouteCut(query, firstCut, first);
    for (const second of secondArcs) {
      const entries = entered.get(key(first, second));
      const priced = vertexPrices(query, entries);
      if (priced.failure) return reject({ arcs: [first, second], ...priced.failure });
      const leaf = restrictThreeRouteCut(firstView, secondCut, second);
      const { graph } = inspectThreeRouteQuery(canonical(leaf));
      const potentials = shortestPricedRows(leaf, graph, priced.fee);
      const lower = leaf.targets.reduce((sum, target, label) => sum + potentials[label][target], 0n) - priced.total;
      leaves.push({ first, second, entries, potentials, lower });
    }
  }
  const lower = leaves.reduce((floor, leaf) => leaf.lower < floor ? leaf.lower : floor, leaves[0].lower);
  const upper_bound = checked.upper_bound;
  context.cuts = cuts;
  context.leaf_bounds = leaves.map(({ first, second, lower }) => ({ arcs: [first, second], lower_bound: String(lower) }));
  if (lower > BigInt(upper_bound)) return reject({ condition: "inconsistent_optimum_bounds" });
  const lower_bound = String(lower);
  if (lower_bound !== upper_bound) return report({ status: "bounded", ...context, lower_bound, upper_bound });
  const proof = renderTwoCutProof({ query, witness, queryRaw, witnessRaw }, cuts, choices, leaves);
  return report({ status: "prepared", ...context, theorem: "three_wire_two_cut_optimum", lower_bound, upper_bound,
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
      "Usage: three-route-two-cut-optimum.mjs <canonical-query.json> <canonical-witness.json> <two-cut-prices.json>" });
  } else {
    try {
      const [query, witness, prices] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareThreeRouteTwoCutOptimum(query, witness, prices);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
