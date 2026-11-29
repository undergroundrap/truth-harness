import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { prepareWeightedAutomataKernelInput, prepareWeightedExpressionKernelInput } from "./weighted-automata-kernel-input.mjs";

const fixtures = new URL("../evidence/weighted-automata-wire/", import.meta.url);
const read = name => readFileSync(new URL(name, fixtures), "utf8");

describe("canonical rational automata cost proofs", () => {
  test("regenerates the proof sources that both kernels accepted", () => {
    const prepared = prepareWeightedAutomataKernelInput(read("query.json"), read("certificate.json"));
    expect(prepared).toMatchObject({ status: "prepared", minimum_cost: "3", left_value: "2/5", right_value: "0" });
    expect(prepared.challenge_source).toEqual(read("Challenge.lean"));
    expect(prepared.solution_source).toEqual(read("Solution.lean"));
  });

  test("refuses a changed model with the old cost packet", () => {
    expect(prepareWeightedAutomataKernelInput(read("changed-query.json"), read("certificate.json"))).toMatchObject({
      status: "rejected", failure: { condition: "accepted_cost_certificate_required",
        checked: { failure: { condition: "query_digest_mismatch" } } }
    });
  });
});

test("prepares a canonical binary expression proof", () => {
  const path = new URL("../evidence/weighted-automata-compiler/", import.meta.url);
  const query = readFileSync(new URL("query.json", path), "utf8");
  const certificate = readFileSync(new URL("certificate.json", path), "utf8");
  expect(prepareWeightedExpressionKernelInput(query, certificate)).toMatchObject({
    status: "prepared", theorem: "weighted_wire_expression_equivalent",
    scope: "preparation-of-canonical-word-expression-equivalence"
  });
  expect(prepareWeightedExpressionKernelInput(query.replace("-2/3", "-1/2"), certificate))
    .toMatchObject({ status: "rejected", failure: { condition: "accepted_expression_span_required" } });
});

test("rejects native reciprocal syntax at the canonical bridge", () => {
  const directory = new URL("../evidence/weighted-automata-inverse/", import.meta.url);
  const suite = JSON.parse(readFileSync(new URL("suite.json", directory), "utf8"));
  const scored = JSON.parse(readFileSync(new URL("scored.json", directory), "utf8"));
  const { left, right } = suite.cases[0];
  const query = JSON.stringify({ schema_version: "truth-harness.weighted-word-expression.v0",
    alphabet: suite.alphabet, left, right });
  expect(prepareWeightedExpressionKernelInput(query, JSON.stringify(scored.cases[0].found.certificate)))
    .toMatchObject({ status: "rejected", failure: { condition: "binary_expression_required" } });
});

test("returns a scoped rejection for a replayable compact cost certificate", () => {
  const directory = new URL("../evidence/weighted-automata-wire/", import.meta.url);
  const query = readFileSync(new URL("query.json", directory), "utf8");
  const original = JSON.parse(readFileSync(new URL("certificate.json", directory), "utf8"));
  const { basis, ...fields } = original;
  expect(basis.length).toBe(2);
  const compact = { ...fields, kind: "reachable-cost-word", row_sources: [null, [0, "x"]] };
  expect(prepareWeightedAutomataKernelInput(query, JSON.stringify(compact)))
    .toMatchObject({ status: "rejected", failure: { condition: "dense_cost_required_for_kernel_input" } });
});
