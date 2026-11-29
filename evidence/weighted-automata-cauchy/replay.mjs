import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedWordExpressionCertificate, replayWeightedWordExpression } from "../../tools/weighted-word-expression.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "006c104baa41227e3cf1a7d56151e79019491092d6e47d41785eb923eb29fc29");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const version = "truth-harness.weighted-word-expression.v0";

function query(left, right, letter_costs) {
  return { schema_version: version, alphabet: suite.alphabet, left, right,
    ...(letter_costs && { letter_costs }) };
}

function measured(input) {
  const raw = JSON.stringify(input);
  const found = findWeightedWordExpressionCertificate(raw);
  assert.equal(found.status, "accepted", JSON.stringify(found));
  const certificate = JSON.stringify(found.certificate);
  assert.deepEqual(replayWeightedWordExpression(raw, certificate), found.verification);
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8", input: raw }));
  return { query: raw, found, replay: found.verification.verification, oracle,
    certificate_bytes: Buffer.byteLength(certificate) };
}

const [base, edit] = suite.cases;
const revised = structuredClone(base.right);
revised.terms[edit.edit.right_term] = edit.edit.replacement;
const cases = [measured(query(base.left, base.right)), measured(query(base.left, revised))];
assert.equal(cases[0].replay.conclusion, base.expected.conclusion);
assert.equal(cases[0].found.left_states, base.expected.left_states);
assert.equal(cases[0].found.right_states, base.expected.right_states);
assert.equal(cases[0].oracle.first_mismatch, null);
assert.equal(cases[1].replay.conclusion, edit.expected.conclusion);
assert.equal(cases[1].oracle.commutative_projection_equal, edit.expected.commutative_projection_equal);
for (const field of ["word", "left_value", "right_value"]) {
  assert.deepEqual(cases[1].replay[field], edit.expected[field]);
  assert.deepEqual(cases[1].oracle.first_mismatch[field], edit.expected[field]);
}

const { zero_product, empty_word, width_limit, cheapest_word } = suite.controls;
const zero = measured(query(zero_product.left, zero_product.right));
assert.equal(zero.replay.conclusion, zero_product.conclusion);
const empty = measured(query(empty_word.left, empty_word.right));
for (const field of ["word", "left_value", "right_value"]) {
  assert.deepEqual(empty.replay[field], empty_word[field]);
}
const prices = measured(query(cheapest_word.left, cheapest_word.right, cheapest_word.letter_costs));
for (const [field, value] of Object.entries(cheapest_word.expected)) {
  assert.deepEqual(prices.replay[field], value);
  assert.deepEqual(prices.oracle.cheapest[field], value);
}
const limited = findWeightedWordExpressionCertificate(JSON.stringify(query(width_limit.left, width_limit.right)));
assert.equal(limited.status, width_limit.status);
assert.equal(limited.failure.condition, "compiled_state_budget");
const unknown = findWeightedWordExpressionCertificate(JSON.stringify(query({ op: "letter", symbol: "c", weight: "1" }, zero_product.right)));
assert.equal(unknown.status, "rejected");
assert.equal(unknown.failure.condition, suite.controls.unknown_symbol);
const stale = replayWeightedWordExpression(cases[1].query, JSON.stringify(cases[0].found.certificate));
assert.equal(stale.status, "rejected");
assert.equal(stale.failure.condition, suite.controls.stale);

console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: cases.map(({ query, ...result }, i) => ({ id: suite.cases[i].id, ...result })),
  controls: { zero: zero.replay, empty: empty.replay, cheapest_word: prices.replay, limited, unknown, stale } }, null, 2));
