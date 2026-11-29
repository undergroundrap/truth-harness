import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery } from "./three-route-spectrum.mjs";
import { evaluateThreeRoutePaths, threeRoutePathsSchema } from "./three-route-witness.mjs";

const mixtureSchema = z.strictObject({
  schema_version: z.literal("truth-harness.three-route-price-mixture.v0"),
  query_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  families: z.array(z.strictObject({
    weight: z.string().max(128).regex(/^[1-9][0-9]*$/u),
    paths: threeRoutePathsSchema
  })).min(1).max(dagVertexLimit)
});
const report = fields => ({
  schema_version: "truth-harness.three-route-price-mixture-report.v0",
  scope: "ceiling-on-nonnegative-arrival-price-lower-bounds",
  proof_checker_backed: false,
  ...fields
});
const hash = raw => createHash("sha256").update(raw).digest("hex");

export function replayThreeRoutePriceMixture(queryRaw, mixtureRaw) {
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const context = { query_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (graph.failure) return reject(graph.failure);
  const mixture = readDagReplayPacket(mixtureRaw, mixtureSchema);
  if (!mixture) return report({ status: "invalid", ...context, error: "invalid_mixture_shape" });
  context.mixture_sha256 = hash(mixtureRaw);
  if (mixture.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });

  const used = Array(query.vertex_count).fill(0n);
  const families = [];
  let total = 0n, weightedCost = 0n;
  for (const [family, { paths, weight }] of mixture.families.entries()) {
    const checked = evaluateThreeRoutePaths(query, graph, paths, { allowIntersections: true });
    if (checked.failure) return reject({ family, ...checked.failure });
    const mass = BigInt(weight);
    total += mass;
    weightedCost += mass * checked.cost;
    for (const path of paths) {
      for (const vertex of path.slice(1)) used[vertex] += mass;
    }
    families.push({ weight, cost: String(checked.cost), arcs_checked: checked.arcs_checked });
  }
  for (const [vertex, usage] of used.entries()) {
    if (usage > total) return reject({
      condition: "average_arrival_capacity", vertex, usage: String(usage), total_weight: String(total)
    });
  }
  const floor = weightedCost / total - (weightedCost % total < 0n ? 1n : 0n);
  return report({
    status: "accepted", ...context,
    ceiling: { numerator: String(weightedCost), denominator: String(total) },
    integer_price_ceiling: String(floor),
    arrival_usage: used.flatMap((amount, vertex) => amount > 0n ? [[vertex, String(amount)]] : []),
    families
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 2 || args.some(arg => !arg || arg.startsWith("--")) || args.every(arg => arg === "-")) {
    result = report({ status: "invalid", error: "Usage: three-route-price-ceiling.mjs <query.json> <mixture.json>" });
  } else {
    try {
      const [query, mixture] = await Promise.all(args.map(input => boundedInput(input)));
      result = replayThreeRoutePriceMixture(query, mixture);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2 }[result.status];
}
