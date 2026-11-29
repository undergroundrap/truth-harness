import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { replayCyclicOrderRouting } from "./cyclic-order-routing-bound.mjs";

describe("routing separator tables", () => {
  test("replays all interface costs and the complete-frontier comparisons", () => {
    const root = new URL("../evidence/ring-separator-tables/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/ring-separator-tables/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("reports infeasibility when an interior cut has no disjoint assignment", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.layered-routing-query.v0", widths: [3, 3, 3],
      sources: [0, 1], targets: [0, 1],
      transitions: [[[0, 2, "0"], [1, 2, "0"]], [[2, 0, "0"], [2, 1, "0"]]]
    });
    const packet = JSON.stringify({
      schema_version: "truth-harness.layered-routing-separator-table.v0",
      query_sha256: createHash("sha256").update(query).digest("hex"), cuts: [1], matrices: [[], []]
    });
    expect(replayCyclicOrderRouting(query, undefined, { vertexSplitsRaw: packet })).toMatchObject({
      status: "accepted", conclusion: "infeasible", reason: "no_feasible_interface_chain",
      interface_tables: { segment_costs: [[], []], transitions_checked: 0 }
    });
  });
});
