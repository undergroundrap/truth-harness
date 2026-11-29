import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { findWeightedWordExpressionCertificate, replayWeightedWordExpression } from "./weighted-word-expression.mjs";

const suite = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-cauchy/suite.json", import.meta.url)));
const [base, edited] = suite.cases;
const source = right => JSON.stringify({ schema_version: "truth-harness.weighted-word-expression.v0",
  alphabet: suite.alphabet, left: base.left, right });

describe("weighted word expressions", () => {
  test("certifies factorized and expanded expressions with a nonzero empty factor", () => {
    const raw = source(base.right);
    const found = findWeightedWordExpressionCertificate(raw);
    expect(found).toMatchObject({ status: "accepted", left_states: 7, right_states: 12,
      verification: { verification: { conclusion: "equivalent" } } });
    expect(replayWeightedWordExpression(raw, JSON.stringify(found.certificate))).toEqual(found.verification);
  });

  test("refutes a reversed concatenation despite equal commutative coefficients", () => {
    const right = structuredClone(base.right);
    right.terms[edited.edit.right_term] = edited.edit.replacement;
    expect(findWeightedWordExpressionCertificate(source(right))).toMatchObject({
      status: "accepted", verification: { verification: { conclusion: "inequivalent",
        word: ["a", "b"], left_value: "2/21", right_value: "0" } }
    });
  });
});

describe("proper repetition", () => {
  const repeated = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-star/suite.json", import.meta.url)));
  const cancelled = repeated.cases[1];
  const starQuery = left => JSON.stringify({ schema_version: "truth-harness.weighted-word-expression.v0",
    alphabet: repeated.alphabet, left, right: cancelled.right });

  test("admits a zero empty coefficient established by exact cancellation", () => {
    expect(findWeightedWordExpressionCertificate(starQuery(cancelled.left))).toMatchObject({
      status: "accepted", verification: { verification: { conclusion: "equivalent", basis_rows: 2 } }
    });
  });

  test("rejects star with a nonzero empty coefficient", () => {
    expect(findWeightedWordExpressionCertificate(starQuery({
      op: "star", body: { op: "scalar", value: "1" }
    }))).toMatchObject({ status: "rejected", failure: { condition: "improper_star_operand" } });
  });
});

test("checks reciprocal order exactly and rejects a zero constant", () => {
  const packet = JSON.parse(readFileSync(new URL("../evidence/weighted-automata-inverse/suite.json", import.meta.url)));
  const source = ({ left, right }) => JSON.stringify({
    schema_version: "truth-harness.weighted-word-expression.v0", alphabet: packet.alphabet, left, right
  });
  expect(findWeightedWordExpressionCertificate(source(packet.cases[1]))).toMatchObject({
    status: "accepted", verification: { verification: { conclusion: "inequivalent", word: ["a", "b"],
      left_value: "0", right_value: "1/36" } }
  });
  expect(findWeightedWordExpressionCertificate(source(packet.controls.singular))).toMatchObject({
    status: "rejected", failure: { condition: "singular_inverse_constant" }
  });
});
