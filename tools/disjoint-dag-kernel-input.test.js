import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { prepareDisjointDagKernelInput } from "./disjoint-dag-kernel-input.mjs";

describe("canonical DAG kernel input", () => {
  test("regenerates the exact proof sources, preserves the binding, and rejects the frozen edits", () => {
    const root = new URL("../evidence/disjoint-dag-kernel-input/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/disjoint-dag-kernel-input/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("keeps an unresolved interval when the checked price leaves a gap", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 4,
      sources: [0, 1], targets: [2, 3], edges: [[0, 2, "1"], [1, 3, "0"]]
    }) + "\n";
    const query_sha256 = createHash("sha256").update(query).digest("hex");
    const witness = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-witness.v0", query_sha256, cost: "1", paths: [[0, 2], [1, 3]]
    }) + "\n";
    const distance = ["0", "0", "0", "0"];
    const price = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-single-price.v0", query_sha256,
      vertex: 2, amount: "0", potentials: [distance, distance]
    });
    const prepared = prepareDisjointDagKernelInput(query, witness, price);
    expect(prepared).toMatchObject({ status: "bounded", lower_bound: "0", upper_bound: "1" });
    expect(prepared.challenge_source).toBeUndefined();
  });
});
