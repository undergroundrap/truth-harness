import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { replayVertexPriceCeiling } from "./ring-price-ceiling.mjs";

it("replays the universal price ceiling, the exact optimum, and the invalid mixtures", () => {
  const root = new URL("../evidence/ring-price-ceiling/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.cases[0]).toMatchObject({
    ceiling: { status: "accepted", cost_numerator: "0", average_denominator: "2", integer_ceiling: "0" },
    zero_price: { conclusion: "bounded", lower_bound: "0", upper_bound: "8" },
    frontier: { conclusion: "optimal", objective: "8" },
    without_bypass: { conclusion: "infeasible" }
  });
  expect(scored.rejections.missed_changed_triple.failure.condition).toBe("missed_changed_triple");
});

it("floors a negative fractional average toward negative infinity", () => {
  const query = JSON.stringify({
    schema_version: "truth-harness.layered-routing-query.v0", widths: [2, 2, 2], sources: [0], targets: [0],
    transitions: [[[0, 0, "-1"], [0, 1, "-2"]], [[0, 0, "0"], [1, 0, "0"]]]
  });
  const mixture = JSON.stringify({
    schema_version: "truth-harness.layered-routing-price-ceiling.v0",
    query_sha256: createHash("sha256").update(query).digest("hex"),
    families: [{ weight: "1", paths: [[0, 0, 0]] }, { weight: "1", paths: [[0, 1, 0]] }]
  });
  expect(replayVertexPriceCeiling(query, mixture)).toMatchObject({
    status: "accepted", cost_numerator: "-3", average_denominator: "2", integer_ceiling: "-2"
  });
});
