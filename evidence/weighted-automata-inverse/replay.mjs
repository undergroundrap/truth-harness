import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedWordExpressionCertificate, replayWeightedWordExpression } from "../../tools/weighted-word-expression.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "a5d6c44ee1118cc1c314b2b5bb33650e0d38b05ec1eb959fb73ef3ea30e2c188");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const version = "truth-harness.weighted-word-expression.v0";

function rawQuery(left, right) {
  return JSON.stringify({ schema_version: version, alphabet: suite.alphabet, left, right });
}

function score({ left, right }, expected) {
  const raw = rawQuery(left, right);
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
  return { found, replay, oracle, certificate_bytes: Buffer.byteLength(certificate) };
}

const cases = suite.cases.map(entry => ({ id: entry.id, ...score(entry, entry.expected) }));
const { singular, ...valid } = suite.controls;
const controls = Object.fromEntries(Object.entries(valid).map(([name, example]) => [name, score(example, example)]));
controls.singular = findWeightedWordExpressionCertificate(rawQuery(singular.left, singular.right));
assert.equal(controls.singular.status, "rejected");
assert.equal(controls.singular.failure.condition, singular.condition);
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, controls }, null, 2));
