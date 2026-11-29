import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { replayThreeRouteSeries } from "./three-route-series.mjs";
import { prepareThreeRouteSeriesOptimum } from "./three-route-series-optimum.mjs";
import { replayThreeRouteSpectrum } from "./three-route-spectrum.mjs";

const read = file => readFileSync(new URL("../evidence/three-route-series/" + file, import.meta.url), "utf8");

test("a bridge that spans two cuts cannot be counted twice", () => {
  const query = JSON.stringify({ schema_version: "truth-harness.three-route-spectrum.v0", vertex_count: 9,
    sources: [0, 1, 2], targets: [6, 7, 8], edges: [[0, 6, "-2", 1], [1, 7, "-3", 2], [2, 8, "5", 4]] });
  expect(replayThreeRouteSeries(query, { cuts: [2, 3] })).toMatchObject({
    status: "rejected", failure: { condition: "bridge_spans_multiple_blocks", cut: 3 }
  });
  expect(replayThreeRouteSeries(query).certificate).toEqual(replayThreeRouteSpectrum(query).certificate);
});

test("a shared mandatory endpoint remains a physical collision", () => {
  const query = JSON.stringify({ schema_version: "truth-harness.three-route-spectrum.v0", vertex_count: 9,
    sources: [0, 1, 2], targets: [6, 7, 8], edges: [[0, 3, "1", 1], [1, 3, "1", 2], [2, 8, "0", 4],
      [3, 5, "-2", 3], [5, 6, "0", 1], [5, 7, "0", 2]] });
  const serial = replayThreeRouteSeries(query);
  expect(serial).toMatchObject({ status: "accepted", triple_count: "0" });
  expect(serial.certificate).toEqual(replayThreeRouteSpectrum(query).certificate);
  expect(serial.certificate.first_collision).toEqual([[3, 3, [["-2", "1"]]]]);
});

test("a shifted series reuses bound values while checking each block binding", () => {
  const receipt = JSON.parse(read("holdout-kernel-receipt.json"));
  const result = prepareThreeRouteSeriesOptimum(read("holdout-query.json"), read("holdout-witness.json"),
    read("holdout-series-prices.json"));
  expect(result).toMatchObject({ status: "prepared", lower_bound: "624", upper_bound: "624",
    challenge_sha256: receipt.challenge_sha256, solution_sha256: receipt.submitted_source_sha256 });
});
