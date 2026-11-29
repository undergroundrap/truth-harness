import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { replayThreeRouteLanguage, summarizeThreeRouteLanguageByFinalState } from "./three-route-language.mjs";
import { replayThreeRouteLanguageSeries } from "./three-route-language-series.mjs";

const read = file => readFileSync(new URL("../evidence/three-route-language-series/" + file, import.meta.url), "utf8");

test("retiring a path preserves its terminal state in a disjoint transfer summary", () => {
  const dfa = { initial: 0, accepting: [0, 1, 2], transitions: [[1, 0], [2, 1], [0, 2]] };
  const query = JSON.stringify({ schema_version: "truth-harness.three-route-language-spectrum.v0",
    vertex_count: 7, sources: [0, 1, 2], targets: [4, 5, 6], alphabet: ["a", "b"], automata: [dfa, dfa, dfa],
    edges: [[0, 4, "0", 1, "a"], [0, 3, "0", 1, "b"], [3, 4, "0", 1, "b"],
      [1, 5, "0", 2, "b"], [2, 6, "0", 4, "b"]] });
  expect(summarizeThreeRouteLanguageByFinalState(query)).toMatchObject({ status: "accepted",
    disjoint_by_final_state: [[[0, 0, 0], [["0", "1"]]], [[1, 0, 0], [["0", "1"]]]] });
});

test("the series cutoff keeps bridge labels and nonzero starting states in the same certificate", () => {
  const query = JSON.parse(read("bridge-query.json"));
  query.automata[0].initial = 2;
  const raw = JSON.stringify(query);
  const atMost = "5";
  const result = replayThreeRouteLanguageSeries(raw, { atMost });
  expect(result).toMatchObject({ status: "accepted", initial_after_bridges: [0, 0, 0], objective: "5" });
  expect(result.certificate).toEqual(replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost }).certificate);
});

test("the residue suffix table prunes a cap below the optimum while preserving replay bytes", () => {
  const query = readFileSync(new URL("../evidence/three-route-language-residue-bound/query.json", import.meta.url), "utf8");
  const atMost = "0";
  const result = replayThreeRouteLanguageSeries(query, { atMost, residueBound: true });
  expect(result).toMatchObject({ status: "accepted", lower_bound: "1", residue_bound: { status: "finite", lower_bound: "1" },
    work: { convolution_updates: 0 } });
  expect(result.certificate).toEqual(replayThreeRouteLanguageSeries(query, { atMost }).certificate);
});
