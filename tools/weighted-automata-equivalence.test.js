import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { preparePeriodicRealization } from "../evidence/weighted-automata-nonnegative/periodic.mjs";
import { findWeightedAutomataCertificate, findWeightedAutomataMinimum, findWeightedAutomataTraceWeights, replayWeightedAutomata, replayWeightedAutomataMinimum } from "./weighted-automata-equivalence.mjs";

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

const pricedSuite = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-minimum-cost/suite.json", import.meta.url)));

describe("cost-tagged rational automata", () => {
  test.each(pricedSuite.cases)("certifies the minimum price for $id", ({ alphabet, left, right, letter_costs, expected }) => {
    const query = JSON.stringify({ schema_version: version, alphabet, left, right, letter_costs });
    const found = findWeightedAutomataCertificate(query);
    expect(found).toMatchObject({ status: "accepted", certificate: { kind: "cost-word", word: expected.word },
      verification: { minimum_cost: expected.minimum_cost, basis_rows: 2 } });
    expect(replayWeightedAutomata(query, JSON.stringify(found.certificate))).toEqual(found.verification);

    const { schema_version, query_sha256, word } = found.certificate;
    const inequality = replayWeightedAutomata(query, JSON.stringify({ schema_version, query_sha256, kind: "word", word }));
    expect(inequality).toMatchObject({ status: "accepted", conclusion: "inequivalent" });
    expect(inequality.minimum_cost).toBeUndefined();
  });

  test("returns a full invariant for equivalent machines even with a free symbol", () => {
    const query = JSON.stringify({ ...original, letter_costs: ["0", "3"] });
    const found = findWeightedAutomataCertificate(query);
    expect(found).toMatchObject({ status: "accepted", certificate: { kind: "span" },
      verification: { conclusion: "equivalent", basis_rows: 3 } });
  });
});

const minimumSuite = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-minimization/suite.json", import.meta.url)));

describe("Hankel lower and invariant upper state bounds", () => {
  const query = { schema_version: "truth-harness.weighted-automata-minimization.v0",
    alphabet: minimumSuite.alphabet, model: minimumSuite.cases[0].model };

  test("certifies the two-state realization and refuses a singular witness", () => {
    const raw = JSON.stringify(query);
    const found = findWeightedAutomataMinimum(raw);
    expect(found).toMatchObject({ status: "accepted", verification: { minimum_states: 2, hankel_minor_order: 2 } });
    expect(replayWeightedAutomataMinimum(raw, JSON.stringify(found.certificate))).toEqual(found.verification);

    const invalid = structuredClone(found.certificate);
    invalid.suffixes[1] = invalid.suffixes[0];
    expect(replayWeightedAutomataMinimum(raw, JSON.stringify(invalid))).toMatchObject({
      status: "rejected", failure: { condition: "hankel_inverse" } });
  });

  test("keeps a mode exposed by a rational perturbation smaller than machine precision", () => {
    const changed = structuredClone(query);
    const { initial_index, new_value } = minimumSuite.cases[1].edit;
    changed.model.initial[initial_index] = new_value;
    expect(findWeightedAutomataMinimum(JSON.stringify(changed))).toMatchObject({
      status: "accepted", verification: { minimum_states: 3, hankel_minor_order: 3 } });
  });
});

describe("nonnegative realization bounds", () => {
  test("replays a nonnegative lower bound larger than the signed input model", () => {
    const { query, certificate } = preparePeriodicRealization(["a"], 2, "0");
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(certificate))).toMatchObject({
      status: "accepted", original_states: 3, minimum_nonnegative_states: 4 });
  });

  test("replays only an interval when a strict crossed-entry comparison fails", () => {
    const { query, certificate } = preparePeriodicRealization(["a"], 2, "1/9");
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(certificate))).toMatchObject({
      status: "rejected", failure: { condition: "cross_product_bound" } });
    certificate.prefixes.pop();
    certificate.suffixes.pop();
    const receipt = replayWeightedAutomataMinimum(query, JSON.stringify(certificate));
    expect(receipt).toMatchObject({ status: "accepted", lower_bound: 3, upper_bound: 4 });
    expect(receipt.minimum_nonnegative_states).toBeUndefined();
  });
});

describe("trace bounds for nonnegative realizations", () => {
  test("closes a state count after the strict crossed-entry argument rejects", () => {
    const { query, certificate } = preparePeriodicRealization(["a"], 2, "1/7");
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(certificate))).toMatchObject({
      status: "rejected", failure: { condition: "cross_product_bound" } });
    certificate.trace_weights = ["1", "1", "1", "1"];
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(certificate))).toMatchObject({
      status: "accepted", minimum_nonnegative_states: 4, trace_quotient: "49/16" });
  });

  test("keeps an interval for a weak trace certificate", () => {
    const { query, certificate } = preparePeriodicRealization(["a"], 2, "1/4");
    certificate.trace_weights = ["1", "1", "1", "1"];
    const receipt = replayWeightedAutomataMinimum(query, JSON.stringify(certificate));
    expect(receipt).toMatchObject({ status: "accepted", lower_bound: 3, upper_bound: 4, trace_quotient: "64/25" });
    expect(receipt.minimum_nonnegative_states).toBeUndefined();
  });
});

describe("exact trace scaling discovery", () => {
  test("keeps uniform weights when a repeated observation makes the system singular", () => {
    const { query, certificate } = preparePeriodicRealization(["a"], 2, "1/7");
    certificate.prefixes.push(certificate.prefixes[0]);
    certificate.suffixes.push(certificate.suffixes[0]);
    const found = findWeightedAutomataTraceWeights(query, JSON.stringify(certificate));
    expect(found).toMatchObject({ status: "accepted", selection: "uniform", reason: "singular_trace_matrix" });
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(found.certificate))).toEqual(found.verification);
  });
});

describe("shifted Hankel transition traces", () => {
  test("excludes a nonnegative realization at the signed minimum", () => {
    const { query, certificate, unrestricted } = preparePeriodicRealization(["a"], 2, "1/4");
    const { prefixes, suffixes, inverse } = unrestricted.certificate;
    const packet = { ...certificate, prefixes, suffixes, transition_trace: { word: ["a", "a"], inverse } };
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(packet))).toMatchObject({
      status: "accepted", minimum_nonnegative_states: 4, transition_trace: "-1" });
    packet.transition_trace.word = ["a"];
    expect(replayWeightedAutomataMinimum(query, JSON.stringify(packet))).toMatchObject({
      status: "rejected", failure: { condition: "shifted_trace_nonnegative", trace: "1" } });
  });
});

test("checks the same invariant through prior-row links and rejects a forward reference", () => {
  const query = JSON.stringify(original);
  const { basis, ...dense } = findWeightedAutomataCertificate(query).certificate;
  expect(basis).toHaveLength(3);
  const compact = { ...dense, kind: "reachable-span", row_sources: [null, [0, "a"], [0, "b"]] };
  expect(replayWeightedAutomata(query, JSON.stringify(compact)))
    .toMatchObject({ status: "accepted", conclusion: "equivalent", basis_rows: 3 });
  compact.row_sources[1][0] = 2;
  expect(replayWeightedAutomata(query, JSON.stringify(compact)))
    .toMatchObject({ status: "rejected", failure: { condition: "forward_basis_link" } });
});

test("uses bounded outputs to rule out an extra state and refuses the amplifying control", () => {
  const input = preparePeriodicRealization(["a"], 3, "1/4");
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  const evidence = { ...input.certificate, prefixes, suffixes,
    transition_trace: { word: ["a", "a", "a"], inverse, bounded: true } };
  expect(replayWeightedAutomataMinimum(input.query, JSON.stringify(evidence))).toMatchObject({
    status: "accepted", minimum_nonnegative_states: 6, signed_lower_bound: 4, trace_correction: 2
  });
  evidence.minimized.transitions[0][0][1] = "2";
  expect(replayWeightedAutomataMinimum(input.query, JSON.stringify(evidence))).toMatchObject({
    status: "rejected", failure: { condition: "upper_transition_not_substochastic" }
  });
});

test("reconstructs a tagged cost span from links and checks its required transitions", () => {
  const { alphabet, left, right, letter_costs } = pricedSuite.cases[0];
  const query = JSON.stringify({ schema_version: version, alphabet, left, right, letter_costs });
  const { basis, ...original } = findWeightedAutomataCertificate(query).certificate;
  expect(basis).toHaveLength(2);
  const compact = { ...original, kind: "reachable-cost-word", row_sources: [null, [0, "b"]] };
  expect(replayWeightedAutomata(query, JSON.stringify(compact)))
    .toMatchObject({ status: "accepted", minimum_cost: "4", basis_encoding: "reachable-prefix-links" });
  compact.transition_coordinates[1][0] = null;
  expect(replayWeightedAutomata(query, JSON.stringify(compact)))
    .toMatchObject({ status: "rejected", failure: { condition: "missing_cost_transition" } });
});

test("calibrates the extra-state correction from a checked weighted growth witness", () => {
  const input = preparePeriodicRealization(["a"], 3, "1/4");
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  const evidence = { ...input.certificate, prefixes, suffixes, transition_trace: {
    word: ["a", "a", "a"], inverse, growth: { rate: "1", potential: Array(6).fill("1") }
  } };
  expect(replayWeightedAutomataMinimum(input.query, JSON.stringify(evidence))).toMatchObject({
    status: "accepted", minimum_nonnegative_states: 6, shift_growth: "1", normalized_deficit: "2"
  });
  evidence.transition_trace.growth.rate = "1/2";
  expect(replayWeightedAutomataMinimum(input.query, JSON.stringify(evidence))).toMatchObject({
    status: "rejected", failure: { condition: "upper_transition_exceeds_growth" }
  });
});
