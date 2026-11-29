import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { discoverThreeRouteCut } from "./three-route-cut-discovery.mjs";

test("zero prices prepare a replayable packet without using the solver budget", () => {
  const query = JSON.stringify({ schema_version: "truth-harness.three-route-spectrum.v0", vertex_count: 6,
    sources: [0, 1, 2], targets: [3, 4, 5], edges: [[0, 3, "-2", 1], [1, 4, "1", 2], [2, 5, "0", 4]] }) + "\n";
  const query_sha256 = createHash("sha256").update(query).digest("hex");
  const witness = JSON.stringify({ schema_version: "truth-harness.three-route-witness.v0", query_sha256,
    cost: "-1", paths: [[0, 3], [1, 4], [2, 5]] }) + "\n";
  const result = discoverThreeRouteCut(query, witness, { maxSolverQueries: 1 });
  expect(result).toMatchObject({ status: "prepared", reason: "zero_prices_close", lower_bound: "-1", upper_bound: "-1",
    work: { max_solver_queries: 1, solver_queries: 0, distinct_cuts: 0 } });
  expect(JSON.parse(result.price_packet)).toMatchObject({ query_sha256, prices: [] });
});

test("invalid budgets refuse before graph processing", () => {
  for (const maxSolverQueries of [0, 1.5, 129, "4"]) {
    expect(discoverThreeRouteCut("", "", { maxSolverQueries })).toMatchObject({
      status: "invalid", error: "invalid_solver_query_budget"
    });
  }
});
