import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { replayThreeRouteLanguage } from "./three-route-language.mjs";
import { prepareThreeRouteLanguageOptimum } from "./three-route-language-optimum.mjs";

const read = file => readFileSync(new URL("../evidence/three-route-language/" + file, import.meta.url), "utf8");

test("three automaton states still share a single physical gate", () => {
  const query = read("query.json");
  const result = replayThreeRouteLanguage(query);
  expect(result).toMatchObject({ status: "accepted", objective: "6", optimal_count: "3" });
  expect(result.certificate.first_collision.find(([, mask]) => mask === 7)).toEqual([6, 7, [["-12", "1"]]]);
  expect(replayThreeRouteLanguage(query, undefined, { atMost: "5" })).toMatchObject({ status: "accepted",
    conclusion: "no-triple-at-or-below", lower_bound: "6" });
});

test("an incomplete transition row rejects before search", () => {
  const query = JSON.parse(read("query.json"));
  query.automata[1].transitions[0].pop();
  expect(replayThreeRouteLanguage(JSON.stringify(query))).toMatchObject({ status: "rejected",
    failure: { condition: "invalid_deterministic_transition_table", lane: 1 } });
});

test("the wide optimum regenerates the admitted typed input and witness", () => {
  const receipt = JSON.parse(read("holdout-kernel-receipt.json"));
  const prepared = prepareThreeRouteLanguageOptimum(read("holdout-query.json"), read("holdout-witness.json"), read("holdout-prices.json"));
  expect(prepared).toMatchObject({ status: "prepared", lower_bound: "6", upper_bound: "6",
    challenge_sha256: receipt.challenge_sha256, solution_sha256: receipt.submitted_source_sha256 });
});

test("the CLI replays a disjoint cutoff with bound prices and no successors", () => {
  const tool = fileURLToPath(new URL("./three-route-language.mjs", import.meta.url));
  const root = new URL("../evidence/three-route-language-priced-cutoff/", import.meta.url);
  const file = name => fileURLToPath(new URL(name, root));
  const run = JSON.parse(execFileSync(process.execPath, [tool, "--disjoint", "--prices", file("prices.json"),
    "--at-most", "-3", file("query.json")], { encoding: "utf8" }));
  expect(run).toMatchObject({ status: "accepted", mode: "disjoint", lower_bound: "-2", work: { successor_bundles: 0 } });
  expect(run.certificate).not.toHaveProperty("first_collision");
});
