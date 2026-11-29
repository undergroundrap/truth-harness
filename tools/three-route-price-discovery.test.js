import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { replayThreeRoutePriceMixture } from "./three-route-price-ceiling.mjs";
import { discoverThreeRoutePrices } from "./three-route-price-discovery.mjs";

const graph = {
  schema_version: "truth-harness.three-route-spectrum.v0", vertex_count: 7,
  sources: [0, 1, 2], targets: [4, 5, 6],
  edges: [[0, 4, "-1", 1], [0, 3, "3", 1], [3, 4, "-5", 1], [1, 5, "0", 2], [2, 6, "0", 4]]
};
const raw = JSON.stringify(graph) + "\n";
const query_sha256 = createHash("sha256").update(raw).digest("hex");

test("a fractional negative mixture ceiling floors toward negative infinity", () => {
  const mixture = JSON.stringify({
    schema_version: "truth-harness.three-route-price-mixture.v0", query_sha256,
    families: [{ weight: "1", paths: [[0, 4], [1, 5], [2, 6]] },
      { weight: "1", paths: [[0, 3, 4], [1, 5], [2, 6]] }]
  });
  expect(replayThreeRoutePriceMixture(raw, mixture)).toMatchObject({
    status: "accepted", ceiling: { numerator: "-3", denominator: "2" }, integer_price_ceiling: "-2"
  });
});

test("price discovery reuses zero prices when the independent optimum is feasible", () => {
  const witness = JSON.stringify({
    schema_version: "truth-harness.three-route-witness.v0", query_sha256, cost: "-2",
    paths: [[0, 3, 4], [1, 5], [2, 6]]
  }) + "\n";
  const result = discoverThreeRoutePrices(raw, witness);
  expect(result).toMatchObject({ status: "prepared", lower_bound: "-2", upper_bound: "-2", reason: "zero_prices_close" });
  expect(JSON.parse(result.price_packet).prices).toEqual([]);
});
