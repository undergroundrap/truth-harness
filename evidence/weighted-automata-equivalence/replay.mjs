import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "f62d0f450a5b39ab291e35832ba9e099e57667af7ee92054492fb3e7db3ad95b");
const suite = JSON.parse(frozen);
const oracleFile = fileURLToPath(new URL("oracle.py", import.meta.url));
const oracle = query => JSON.parse(execFileSync("python3", [oracleFile],
  { input: query, encoding: "utf8" }));
const version = "truth-harness.weighted-automata-equivalence.v0";
const [base, mutation] = suite.cases;
const original = { schema_version: version, alphabet: base.alphabet, left: base.left, right: base.right };
const changed = structuredClone(original);
const { symbol, row, values } = mutation.right_transition_edit;
changed.right.transitions[changed.alphabet.indexOf(symbol)][row] = values;
const queryPackets = [original, changed].map(model => JSON.stringify(model));

function checked(query) {
  const found = findWeightedAutomataCertificate(query);
  assert.equal(found.status, "accepted");
  const raw = JSON.stringify(found.certificate);
  const replay = replayWeightedAutomata(query, raw);
  assert.deepEqual(replay, found.verification);
  return { found, replay, certificate_bytes: Buffer.byteLength(raw), oracle: oracle(query) };
}

const cases = suite.cases.map(({ id, expected }, index) => {
  const result = checked(queryPackets[index]);
  if (expected.equivalent) {
    assert.equal(result.replay.conclusion, "equivalent");
    assert.equal(result.replay.basis_rows, expected.reachable_rows);
    assert.equal(result.oracle.words_examined, expected.oracle_words);
    assert.equal(result.oracle.first_mismatch, null);
  } else {
    assert.equal(result.replay.conclusion, "inequivalent");
    assert.deepEqual(result.replay.word, expected.word);
    assert.equal(result.replay.left_value, expected.left_value);
    assert.equal(result.replay.right_value, expected.right_value);
    assert.deepEqual(result.oracle.first_mismatch, {
      word: expected.word, left_value: expected.left_value, right_value: expected.right_value
    });
  }
  return { id, ...result };
});

const span = cases[0].found.certificate;
const rebound = structuredClone(original);
rebound.right.initial = suite.controls.new_initial;
const reboundRaw = JSON.stringify(rebound);
const rebased = { ...span, query_sha256: sha256(reboundRaw), initial_coordinates: ["2", "0", "-1"] };
const rebase = replayWeightedAutomata(reboundRaw, JSON.stringify(rebased));
assert.equal(rebase.status, "accepted");
assert.equal(rebase.conclusion, "equivalent");
const rebaseOracle = oracle(reboundRaw);
assert.equal(rebaseOracle.first_mismatch, null);
const stale = replayWeightedAutomata(reboundRaw, JSON.stringify(span));
assert.equal(stale.status, "rejected");
assert.equal(stale.failure.condition, "query_digest_mismatch");

const alteredTransition = structuredClone(span);
alteredTransition.transition_coordinates[0][0][1] = "0";
const alteredOutput = structuredClone(span);
alteredOutput.basis.push(["0", "1", "0", "0", "0"]);
alteredOutput.initial_coordinates.push("0");
for (const matrix of alteredOutput.transition_coordinates) {
  for (const row of matrix) row.push("0");
  matrix.push(["0", "0", "0", "0"]);
}
const malformed = structuredClone(original);
malformed.right.transitions[0].pop();
const controls = {
  wrong_query: [queryPackets[1], span, "query_digest_mismatch"],
  false_word: [queryPackets[0], { schema_version: span.schema_version, query_sha256: span.query_sha256,
    kind: "word", word: ["a", "b"] }, "word_does_not_distinguish"],
  initial_span: [queryPackets[0], { ...span, initial_coordinates: ["0", "0", "0"] }, "initial_span"],
  transition_closure: [queryPackets[0], alteredTransition, "transition_closure"],
  output_annihilation: [queryPackets[0], alteredOutput, "output_annihilation"],
  transition_shape: [JSON.stringify(malformed), span, "transition_shape"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [query, packet, condition] = controls[name];
  const result = replayWeightedAutomata(query, JSON.stringify(packet));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  return [name, result];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases,
  reused_initial: { certificate: rebased, rebase, oracle: rebaseOracle, stale }, rejections }, null, 2));
