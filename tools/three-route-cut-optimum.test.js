import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { prepareThreeRouteCutOptimum, restrictThreeRouteCut } from "./three-route-cut-optimum.mjs";

const root = new URL("../evidence/three-route-cut-optimum/", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");

test("interior cut proof keeps the complete graph and witness bindings", () => {
  const receipt = JSON.parse(read("later-kernel-receipt.json"));
  const result = prepareThreeRouteCutOptimum(read("later-query.json"), read("later-witness.json"),
    read("later-cut-prices.json"));
  expect(result).toMatchObject({ status: "prepared", lower_bound: "0", upper_bound: "0",
    challenge_sha256: receipt.challenge_sha256, solution_sha256: receipt.submitted_source_sha256 });
  expect(result.branch_bounds.map(branch => branch.lower_bound)).toEqual(["3", "3", "3", "3", "0", "0"]);
});

test("crossing pairs with identical destinations still require separate branches", () => {
  const prices = JSON.parse(read("later-cut-prices.json"));
  prices.branches = prices.branches.filter(([from]) => from !== 3);
  const found = prepareThreeRouteCutOptimum(read("later-query.json"), read("later-witness.json"), JSON.stringify(prices));
  expect(found).toMatchObject({ status: "rejected",
    failure: { condition: "incomplete_cut_split", missing: [[3, 5], [3, 6], [3, 11]] } });
});

test("restricting one commodity keeps another commodity on a shared arc", () => {
  const graph = { edges: [[0, 3, "-2", 3], [0, 4, "1", 1], [1, 5, "0", 2]] };
  expect(restrictThreeRouteCut(graph, 1, [0, 4]).edges).toEqual(
    [[0, 3, "-2", 2], [0, 4, "1", 1], [1, 5, "0", 2]]);
});
