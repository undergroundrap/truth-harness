import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { replayCyclicOrderRouting } from "./cyclic-order-routing-bound.mjs";

describe("segmented routing", () => {
  test("replays the held-out blocks, flat comparison, and rejected controls", () => {
    const root = new URL("../evidence/ring-segments/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/ring-segments/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("rejects a cut with singleton positions that collide", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.layered-routing-query.v0", widths: [3, 3, 3],
      sources: [0, 1], targets: [0, 1],
      transitions: [[[0, 2, "0"], [1, 2, "0"]], [[2, 0, "0"], [2, 1, "0"]]]
    });
    const packet = JSON.stringify({
      schema_version: "truth-harness.layered-routing-segmented-splits.v0",
      query_sha256: createHash("sha256").update(query).digest("hex"), cuts: [1], trees: [[null], [null]]
    });
    expect(replayCyclicOrderRouting(query, undefined, { vertexSplitsRaw: packet })).toMatchObject({
      status: "rejected", failure: { condition: "split_cut_collision", layer: 1, positions: [2, 2] }
    });
  });
});
