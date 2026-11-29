import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { prepareThreeRouteTwoCutOptimum } from "./three-route-two-cut-optimum.mjs";

const evidence = new URL("../evidence/three-route-serial-cuts/", import.meta.url);
const read = file => readFileSync(new URL(file, evidence), "utf8");

test("complete nested proof regenerates both accepted source hashes", () => {
  const result = prepareThreeRouteTwoCutOptimum(read("query.json"), read("witness.json"), read("two-cut-prices.json"));
  const receipt = JSON.parse(read("kernel-receipt.json"));
  expect(result).toMatchObject({ status: "prepared", lower_bound: "0", upper_bound: "0",
    challenge_sha256: receipt.challenge_sha256, solution_sha256: receipt.submitted_source_sha256 });
  expect(result.leaf_bounds).toHaveLength(9);
});

test("a duplicated leaf cannot cover the missing corner", () => {
  const prices = JSON.parse(read("two-cut-prices.json"));
  prices.leaves[prices.leaves.length - 1] = prices.leaves[0];
  const result = prepareThreeRouteTwoCutOptimum(read("query.json"), read("witness.json"), JSON.stringify(prices));
  expect(result).toMatchObject({ status: "rejected", failure: { condition: "duplicate_nested_leaf" } });
});
