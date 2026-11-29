import { createHash } from "node:crypto";
import { z } from "zod";
import { readLayeredRoutingInput } from "./layered-routing-certificate.mjs";

const coordinate = z.number().int().nonnegative();
const priceSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-vertex-prices.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  prices: z.array(z.tuple([coordinate, coordinate, z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u)])).max(186)
});

export function vertexPricePacket(query_sha256, prices) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-vertex-prices.v0", query_sha256, prices });
}

export function readVertexPrices(raw, query, queryDigest) {
  const packet = readLayeredRoutingInput(raw, priceSchema);
  if (!packet) return { error: "invalid_vertex_price_shape" };
  const price_sha256 = createHash("sha256").update(raw).digest("hex");
  const reject = failure => ({ price_sha256, failure });
  if (packet.query_sha256 !== queryDigest) return reject({ condition: "price_query_digest_mismatch" });

  const table = query.widths.map(width => Array(width));
  let total = 0n;
  for (const [layer, vertex, rawAmount] of packet.prices) {
    if (layer === 0 || layer >= table.length || vertex >= table[layer].length) {
      return reject({ condition: "price_vertex_out_of_range", layer, vertex });
    }
    if (table[layer][vertex] !== undefined) return reject({ condition: "duplicate_price_vertex", layer, vertex });
    const amount = BigInt(rawAmount);
    table[layer][vertex] = amount;
    total += amount;
  }
  return { price_sha256, table, total, count: packet.prices.length };
}
