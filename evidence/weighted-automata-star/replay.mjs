import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedWordExpressionCertificate, replayWeightedWordExpression } from "../../tools/weighted-word-expression.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "7e168faacda3413eab0aff396df766f9a295b99044050f3019ed43aad44c2acf");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const version = "truth-harness.weighted-word-expression.v0";

function query(left, right) {
  return JSON.stringify({ schema_version: version, alphabet: suite.alphabet, left, right });
}

function score(left, right, expected) {
  const raw = query(left, right);
  const found = findWeightedWordExpressionCertificate(raw);
  assert.equal(found.status, "accepted", JSON.stringify(found));
  const certificate = JSON.stringify(found.certificate);
  const checked = replayWeightedWordExpression(raw, certificate);
  assert.deepEqual(checked, found.verification);
  const replay = checked.verification;
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8", input: raw }));
  assert.equal(replay.conclusion, expected.conclusion);
  if (expected.oracle_words) assert.equal(oracle.words_examined, expected.oracle_words);
  if (expected.conclusion === "equivalent") {
    assert.equal(oracle.first_mismatch, null);
    if (expected.left_states) assert.equal(found.left_states, expected.left_states);
    if (expected.right_states) assert.equal(found.right_states, expected.right_states);
  } else {
    for (const field of ["word", "left_value", "right_value"]) {
      assert.deepEqual(replay[field], expected[field]);
      assert.deepEqual(oracle.first_mismatch[field], expected[field]);
    }
  }
  return { raw, found, replay, oracle, certificate_bytes: Buffer.byteLength(certificate) };
}

const cases = suite.cases.map(({ id, left, right, expected }) => ({ id, ...score(left, right, expected) }));
const { improper_star, zero_star, stale } = suite.controls;
const improper = findWeightedWordExpressionCertificate(query(improper_star.left, improper_star.right));
assert.equal(improper.status, "rejected");
assert.equal(improper.failure.condition, improper_star.condition);
assert.equal(improper.failure.constant, improper_star.constant);
const zero = score(zero_star.left, zero_star.right, zero_star);
const staleReceipt = replayWeightedWordExpression(cases[2].raw, JSON.stringify(cases[0].found.certificate));
assert.equal(staleReceipt.status, "rejected");
assert.equal(staleReceipt.failure.condition, stale);
console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: cases.map(({raw, ...entry}) => entry), controls: { improper, zero: zero.replay, stale: staleReceipt } }, null, 2));
