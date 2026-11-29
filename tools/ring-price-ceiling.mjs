import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseLayeredRoutingQuery, readLayeredRoutingInput } from "./layered-routing-certificate.mjs";
import { layeredRoutingPaths, checkLayeredPathFamily } from "./layered-routing-paths.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { cyclicOrder, ordersDiffer } from "./ring-cyclic-deletion.mjs";
import { ringArcDeviates } from "./ring-route-cost.mjs";

const mixtureSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-price-ceiling.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  families: z.array(z.strictObject({
    weight: z.string().max(128).regex(/^[1-9][0-9]*$/u),
    paths: layeredRoutingPaths
  })).min(1).max(16)
});
const report = fields => ({
  schema_version: "truth-harness.layered-routing-price-ceiling-report.v0",
  scope: "upper-bound-on-the-cyclic-order-relaxation-for-all-nonnegative-vertex-prices",
  proof_checker_backed: false,
  ...fields
});

export function replayVertexPriceCeiling(queryRaw, mixtureRaw) {
  const parsed = parseLayeredRoutingQuery(queryRaw);
  if (parsed.error) return report({ status: "invalid", ...parsed });
  const { query, outgoing, query_sha256 } = parsed;
  const context = { query_sha256 };
  const width = query.widths[0];
  if (query.widths.some(layerWidth => layerWidth !== width)) {
    return report({ status: "inapplicable", ...context, reason: "variable_layer_width" });
  }
  const packet = readLayeredRoutingInput(mixtureRaw, mixtureSchema);
  if (!packet) return report({ status: "invalid", ...context, error: "invalid_mixture_shape" });
  context.mixture_sha256 = createHash("sha256").update(mixtureRaw).digest("hex");
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (packet.query_sha256 !== query_sha256) return reject({ condition: "mixture_query_digest_mismatch" });

  const occupancy = query.widths.map(size => Array(size).fill(0n));
  let denominator = 0n;
  let numerator = 0n;
  for (const [family, row] of packet.families.entries()) {
    const checked = checkLayeredPathFamily(query, outgoing, row.paths, { disjoint: false });
    if ("condition" in checked) return reject({ ...checked, family });
    const ordinary = [];
    const weight = BigInt(row.weight);
    for (const [label, path] of row.paths.entries()) {
      if (path.slice(1).every((to, before) => !ringArcDeviates(path[before], to, width))) ordinary.push(label);
      for (let layer = 1; layer < path.length; layer++) occupancy[layer][path[layer]] += weight;
    }
    const sourceOrder = cyclicOrder(ordinary.map(label => query.sources[label]), width);
    const targetOrder = cyclicOrder(ordinary.map(label => query.targets[label]), width);
    if (ordersDiffer(sourceOrder, targetOrder)) return reject({ condition: "missed_changed_triple", family, ordinary });
    denominator += weight;
    numerator += weight * checked.cost;
  }
  for (let layer = 1; layer < occupancy.length; layer++) {
    for (const [vertex, load] of occupancy[layer].entries()) {
      if (load > denominator) return reject({
        condition: "average_vertex_capacity", layer, vertex, load: String(load), capacity: String(denominator)
      });
    }
  }
  const floor = numerator / denominator - (numerator % denominator < 0n ? 1n : 0n);
  return report({
    status: "accepted", ...context, families_checked: packet.families.length,
    cost_numerator: String(numerator), average_denominator: String(denominator), integer_ceiling: String(floor)
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === fileURLToPath(import.meta.url));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 2 || args.some(path => path.startsWith("--")) || args.every(path => path === "-")) {
    result = report({ status: "invalid", error: "Usage: ring-price-ceiling.mjs <query.json|-> <mixture.json|->" });
  } else {
    try {
      result = replayVertexPriceCeiling(await boundedInput(args[0]), await boundedInput(args[1]));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "invalid" ? 2 : 1;
}
