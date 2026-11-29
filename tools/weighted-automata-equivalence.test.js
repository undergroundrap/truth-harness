import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "./weighted-automata-equivalence.mjs";

const version = "truth-harness.weighted-automata-equivalence.v0";
const suite = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-equivalence/suite.json", import.meta.url)));
const [base, edit] = suite.cases;
const original = { schema_version: version, alphabet: base.alphabet, left: base.left, right: base.right };

describe("exact rational weighted automata", () => {
  test("finds and independently replays a three-row invariant", () => {
    const query = JSON.stringify(original);
    const found = findWeightedAutomataCertificate(query);
    expect(found).toMatchObject({ status: "accepted", verification: { conclusion: "equivalent", basis_rows: 3 } });
    expect(replayWeightedAutomata(query, JSON.stringify(found.certificate))).toEqual(found.verification);
  });

  test("recomputes both exact values on the distinguishing word", () => {
    const changed = structuredClone(original);
    const { symbol, row, values } = edit.right_transition_edit;
    changed.right.transitions[changed.alphabet.indexOf(symbol)][row] = values;
    const found = findWeightedAutomataCertificate(JSON.stringify(changed));
    expect(found).toMatchObject({
      status: "accepted",
      verification: { conclusion: "inequivalent", word: ["a", "b"], left_value: "1/6", right_value: "1/4" }
    });
  });

  test("certifies a rank-zero reachable span with signed weights", () => {
    const query = JSON.stringify({
      schema_version: version, alphabet: ["a"],
      left: { initial: ["0"], transitions: [[["-3/2"]]], final: ["1"] },
      right: { initial: ["0"], transitions: [[["1/4"]]], final: ["-7"] }
    });
    expect(findWeightedAutomataCertificate(query)).toMatchObject({
      status: "accepted",
      certificate: { kind: "span", basis: [], initial_coordinates: [], transition_coordinates: [[]] },
      verification: { conclusion: "equivalent", basis_rows: 0 }
    });
  });
});
