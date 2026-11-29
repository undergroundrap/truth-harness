import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexIndex, dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { replayThreeRouteWitness } from "./three-route-witness.mjs";

const modelFile = new URL("../docs/examples/lean-three-route-wire/Model.lean", import.meta.url);
export const vertexPriceEntriesSchema = z.array(z.tuple([
  dagVertexIndex, z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u)
])).max(dagVertexLimit);
const pricesSchema = z.strictObject({
  schema_version: z.literal("truth-harness.three-route-vertex-prices.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  prices: vertexPriceEntriesSchema
});
const report = fields => ({
  schema_version: "truth-harness.three-route-kernel-input-report.v0",
  scope: "preparation-of-a-canonical-masked-graph-and-optimal-triple-claim",
  ...fields
});
const hash = raw => createHash("sha256").update(raw).digest("hex");
const abs = value => value < 0n ? -value : value;

export function vertexPrices(query, entries) {
  const fee = Array(query.vertex_count).fill(0n);
  const charged = new Set();
  for (const [vertex, raw] of entries) {
    if (vertex >= query.vertex_count) return { failure: { condition: "price_vertex_out_of_range", vertex } };
    if (charged.has(vertex)) return { failure: { condition: "duplicate_price_vertex", vertex } };
    charged.add(vertex);
    fee[vertex] = BigInt(raw);
  }
  return { fee, total: fee.reduce((sum, one) => sum + one, 0n) };
}

export function shortestPricedRows(query, graph, fee) {
  return query.sources.map((source, label) => {
    const paid = graph.forward.map(row => row.filter(([, , mask]) => mask & (1 << label))
      .map(([to, cost]) => [to, cost + fee[to]]));
    const costVolume = paid.reduce((sum, row) =>
      sum + row.reduce((total, [, cost]) => total + abs(cost), 0n), 0n);
    // Paths from the other initial vertices cannot beat a path from this source.
    const distance = Array(query.vertex_count).fill(2n * costVolume + 1n);
    distance[source] = 0n;
    for (const [from, row] of paid.entries()) {
      for (const [to, cost] of row) {
        const option = distance[from] + cost;
        if (option < distance[to]) distance[to] = option;
      }
    }
    return distance;
  });
}

const leanList = items => "[" + items.join(", ") + "]";
const leanInt = value => String(value).startsWith("-") ? "(" + String(value) + ")" : String(value);
const separated = items => items.flatMap((item, index) => index === 0 ? [item] : [",", item]);
const pathParts = path => ["[", ...separated(path.map(String)), "]"];
const theorem = [
  "set_option maxRecDepth 8192 in",
  "set_option maxHeartbeats 1000000 in",
  "theorem three_wire_optimum :",
  "    ∃ query witness, mwJsonQuery query = canonicalMaskedQueryText ∧",
  "      mwJsonWitness witness = canonicalMaskedWitnessText ∧ witness.cost = canonicalMaskedCost ∧",
  "      MaskedWireOptimal query witness := by"
].join("\n");

export function renderMaskedWireInput({ query, witness, queryRaw, witnessRaw }) {
  const model = readFileSync(modelFile, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const queryParts = [
    '{"schema_version":' + JSON.stringify(query.schema_version) + ',"vertex_count":', String(query.vertex_count),
    ',"sources":', JSON.stringify(query.sources), ',"targets":', JSON.stringify(query.targets),
    ',"edges":[', ...separated(query.edges.map(edge => JSON.stringify(edge))), "]}\n"
  ];
  const witnessParts = [
    '{"schema_version":' + JSON.stringify(witness.schema_version) + ',"query_sha256":"', witness.query_sha256,
    '","cost":"', witness.cost, '","paths":[', ...pathParts(witness.paths[0]), ",", ...pathParts(witness.paths[1]),
    ",", ...pathParts(witness.paths[2]), "]}\n"
  ];
  if (queryParts.join("") !== queryRaw || witnessParts.join("") !== witnessRaw) {
    throw new Error("canonical_wire_parts_mismatch");
  }
  const trusted = [
    "def canonicalMaskedQueryParts : List String := " + leanList(queryParts.map(part => JSON.stringify(part))),
    "def canonicalMaskedWitnessParts : List String := " + leanList(witnessParts.map(part => JSON.stringify(part))),
    "def canonicalMaskedQueryText : String := String.join canonicalMaskedQueryParts",
    "def canonicalMaskedWitnessText : String := String.join canonicalMaskedWitnessParts",
    "def canonicalMaskedCost : Int := " + leanInt(witness.cost)
  ].join("\n");
  const arcs = query.edges.map(([from, to, cost, mask]) =>
    "⟨" + [from, to, leanInt(cost), mask].join(", ") + "⟩");
  const queryFields = [query.vertex_count, ...query.sources, ...query.targets, leanList(arcs)];
  const witnessFields = [JSON.stringify(witness.query_sha256), leanInt(witness.cost), ...witness.paths.map(leanList)];
  const declarations = [
    "private def decodedMaskedQuery : MaskedWireQuery := ⟨" + queryFields.join(", ") + "⟩",
    "private def decodedMaskedWitness : MaskedWireWitness := ⟨" + witnessFields.join(", ") + "⟩"
  ];
  return { model, trusted, declarations };
}

export function renderWirePriceHints(entries, potentials, prefix) {
  const prices = entries.map(([vertex, amount]) => "(" + vertex + ", " + leanInt(amount) + ")");
  return [
    "private def " + prefix + "Fees : List (Nat × Int) := " + leanList(prices),
    ...potentials.map((row, label) => "private def " + prefix + "D" + label + " (vertex : Nat) : Int := (" +
      leanList(row.map(leanInt)) + " : List Int)[vertex]?.getD 0")
  ];
}

export const maskedWireWitnessProof = [
  "  have queryParts : mwQueryParts decodedMaskedQuery = canonicalMaskedQueryParts := by decide",
  "  have witnessParts : mwWitnessParts decodedMaskedWitness = canonicalMaskedWitnessParts := by decide",
  "  refine ⟨decodedMaskedQuery, decodedMaskedWitness, congrArg String.join queryParts,",
  "    congrArg String.join witnessParts, by decide, ?_⟩",
  "  constructor",
  "  · let c0 := (mwPathCost decodedMaskedQuery.edges 0 decodedMaskedWitness.path0).getD 0",
  "    let c1 := (mwPathCost decodedMaskedQuery.edges 1 decodedMaskedWitness.path1).getD 0",
  "    let c2 := (mwPathCost decodedMaskedQuery.edges 2 decodedMaskedWitness.path2).getD 0",
  "    refine ⟨c0, c1, c2, ?_, ?_, ?_, by decide, by decide⟩",
  "    · exact mw_wire_cost_sound decodedMaskedQuery.edges 0 decodedMaskedWitness.path0 c0 (by decide)",
  "    · exact mw_wire_cost_sound decodedMaskedQuery.edges 1 decodedMaskedWitness.path1 c1 (by decide)",
  "    · exact mw_wire_cost_sound decodedMaskedQuery.edges 2 decodedMaskedWitness.path2 c2 (by decide)"
];

function renderProof({ query, witness, queryRaw, witnessRaw, potentials, entries }) {
  const { model, trusted, declarations } = renderMaskedWireInput({ query, witness, queryRaw, witnessRaw });
  const decoded = [...declarations, ...renderWirePriceHints(entries, potentials, "masked")].join("\n");
  const proof = [
    ...maskedWireWitnessProof,
    "  · intro v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint",
    "    have boundEq : decodedMaskedWitness.cost = maskedD0 decodedMaskedQuery.target0 +",
    "        maskedD1 decodedMaskedQuery.target1 + maskedD2 decodedMaskedQuery.target2 -",
    "        (maskedFees.map Prod.snd).sum := by decide",
    "    rw [boundEq]",
    "    apply mw_priced_lower_bound decodedMaskedQuery maskedFees maskedD0 maskedD1 maskedD2",
    "      (mw_fee_check_sound maskedFees (by decide)) (by decide) (by decide) (by decide)",
    "      (mw_edge_check_sound decodedMaskedQuery 0 maskedFees maskedD0 (by decide))",
    "      (mw_edge_check_sound decodedMaskedQuery 1 maskedFees maskedD1 (by decide))",
    "      (mw_edge_check_sound decodedMaskedQuery 2 maskedFees maskedD2 (by decide))",
    "      v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint"
  ].join("\n");
  const common = model + "\n\n" + trusted + "\n\n";
  return { challenge_source: common + theorem + "\n  sorry\n",
    solution_source: common + decoded + "\n\n" + theorem + "\n" + proof + "\n" };
}

export function prepareThreeRouteKernelInput(queryRaw, witnessRaw, pricesRaw) {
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
  const hints = readDagReplayPacket(pricesRaw, pricesSchema);
  if (!hints) return reject({ condition: "invalid_price_shape" });
  context.prices_sha256 = hash(pricesRaw);
  if (hints.query_sha256 !== query_sha256) return reject({ condition: "price_query_digest_mismatch" });
  const priced = vertexPrices(query, hints.prices);
  if (priced.failure) return reject(priced.failure);

  const potentials = shortestPricedRows(query, graph, priced.fee);
  const lower = query.targets.reduce((sum, target, label) => sum + potentials[label][target], 0n) - priced.total;
  const lower_bound = String(lower);
  const upper_bound = checked.upper_bound;
  if (lower > BigInt(upper_bound)) return reject({ condition: "inconsistent_optimum_bounds" });
  if (lower_bound !== upper_bound) return report({ status: "bounded", ...context, lower_bound, upper_bound });

  const proof = renderProof({ query, witness, queryRaw, witnessRaw, potentials, entries: hints.prices });
  return report({ status: "prepared", ...context, theorem: "three_wire_optimum", lower_bound, upper_bound,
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
      "Usage: three-route-kernel-input.mjs <canonical-query.json> <canonical-witness.json> <prices.json>" });
  } else {
    try {
      const [query, witness, prices] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareThreeRouteKernelInput(query, witness, prices);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
