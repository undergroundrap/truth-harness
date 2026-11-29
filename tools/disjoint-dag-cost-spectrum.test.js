import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { replayDisjointDagSpectrum } from "./disjoint-dag-cost-spectrum.mjs";

describe("signed DAG cost spectra", () => {
  test("replays every frozen coefficient, scope control, and rejected submission", () => {
    const root = new URL("../evidence/disjoint-dag-cost-spectrum/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/disjoint-dag-cost-spectrum/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("accounts for a collision at a shared source", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 3,
      sources: [0, 0], targets: [1, 2], edges: [[0, 1, "-2"], [0, 2, "3"]]
    });
    expect(replayDisjointDagSpectrum(query)).toMatchObject({
      status: "accepted", conclusion: "infeasible", pair_count: "0",
      certificate: { independent: [["1", "1"]], first_collision: [[0, [["1", "1"]]]], disjoint: [] }
    });
  });

  test("runs through stdin and distinguishes limited replay from success", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 5,
      sources: [0, 1], targets: [3, 4],
      edges: [[0, 2, "1"], [0, 3, "3"], [2, 3, "0"], [1, 4, "0"]]
    });
    const result = spawnSync(process.execPath, ["tools/disjoint-dag-cost-spectrum.mjs", "--term-budget", "1", "-"],
      { input: query, encoding: "utf8" });
    expect(result.status).toBe(3);
    expect(JSON.parse(result.stdout)).toMatchObject({ status: "limited", reason: "term_budget" });
  });

  test("replays the frozen signed cutoff and its boundary controls", () => {
    const root = new URL("../evidence/disjoint-dag-cost-cap/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/disjoint-dag-cost-cap/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("accepts a negative cutoff through the CLI and reports an integer lower bound", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 4,
      sources: [0, 1], targets: [2, 3], edges: [[0, 2, "-10"], [1, 3, "0"]]
    });
    const result = spawnSync(process.execPath, ["tools/disjoint-dag-cost-spectrum.mjs", "--at-most", "-11",
      "--term-budget", "1", "-"], { input: query, encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "accepted", conclusion: "no-pair-at-or-below", lower_bound: "-10", pair_count_at_or_below: "0"
    });
  });
});
