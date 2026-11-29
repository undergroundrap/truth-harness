import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { replayCyclicOrderRouting } from "./cyclic-order-routing-bound.mjs";

describe("vertex-split routing", () => {
  test("replays the continuation, infeasible variant, holdout, and negative controls", () => {
    const root = new URL("../evidence/ring-vertex-splits/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/ring-vertex-splits/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("keeps signed leaf bounds and a complete zero-split policy", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.layered-routing-query.v0",
      widths: [3, 3, 3], sources: [0], targets: [0],
      transitions: [[[0, 0, "-5"], [0, 1, "-3"]], [[0, 0, "0"], [1, 0, "0"]]]
    });
    const query_sha256 = createHash("sha256").update(query).digest("hex");
    const check = tree => replayCyclicOrderRouting(query, undefined, {
      vertexSplitsRaw: JSON.stringify({ schema_version: "truth-harness.layered-routing-vertex-splits.v0", query_sha256, tree })
    });
    expect(check([[1, 1, 0], null, null])).toMatchObject({
      status: "accepted", conclusion: "lower-bound", lower_bound: "-5", vertex_splits: { splits: 1, leaves: ["-3", "-5"] }
    });
    expect(check([null])).toMatchObject({
      status: "accepted", lower_bound: "-5", vertex_splits: { splits: 0, leaves: ["-5"] }
    });
    expect(check([...Array(9).fill([1, 1, 0]), ...Array(10).fill(null)])).toMatchObject({
      status: "rejected", failure: { condition: "split_depth_limit" }
    });
  });
});
