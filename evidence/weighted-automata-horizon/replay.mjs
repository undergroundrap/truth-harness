import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "e27f2721b4a4533386940ea082351bc0240ded3eb4e528344df52750e403b16f");
const suite = JSON.parse(bytes);
const n = suite.states_per_model;
const states = Array.from({ length: n }, (_, i) => i);
const version = "truth-harness.weighted-automata-equivalence.v0";
const model = wrap => ({
  initial: states.map(i => i === 0 ? "1" : "0"),
  transitions: [
    states.map(i => states.map(j => j !== (i + 1) % n ? "0" : i === n - 1 ? wrap : "1")),
    states.map(i => states.map(j => i === j ? suite.stationary_weight : "0"))
  ],
  final: states.map(i => i === n - 1 ? "1" : "0")
});
const [left, right] = suite.wrap_weights.map(model);
const input = { schema_version: version, alphabet: suite.alphabet, left, right, letter_costs: suite.letter_costs };
const raw = JSON.stringify(input);
const priced = findWeightedAutomataCertificate(raw);
assert.equal(priced.status, "accepted");
const receipt = replayWeightedAutomata(raw, JSON.stringify(priced.certificate));
assert.deepEqual(receipt, priced.verification);
const { expected } = suite;
assert.equal(receipt.word.length, expected.first_distinguishing_length);
assert.deepEqual(receipt.word, Array(expected.first_distinguishing_length).fill("a"));
for (const key of ["minimum_cost", "left_value", "right_value", "basis_rows"]) assert.equal(receipt[key], expected[key]);

const plain = { schema_version: version, alphabet: suite.alphabet, left, right };
const missing = findWeightedAutomataCertificate(JSON.stringify(plain));
assert.equal(missing.status, "accepted");
assert.deepEqual(missing.verification.word, receipt.word);
assert.equal(missing.verification.minimum_cost, undefined);
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify({ input, dimension: expected.combined_dimension, word: receipt.word })
}));
assert.equal(oracle.shortest_length, expected.first_distinguishing_length);
assert.deepEqual(oracle.values, [expected.left_value, expected.right_value]);

const cert = priced.certificate;
const edited = structuredClone(input);
edited.left.transitions[1][0][0] = "6";
const cases = {
  shorter_word_result: [raw, { schema_version: cert.schema_version, query_sha256: cert.query_sha256,
    kind: "word", word: Array(suite.controls.shorter_word_length).fill("a") }],
  false_cheaper_claim: [raw, { ...cert, cost: String(suite.controls.shorter_word_length) }],
  stale_binding: [JSON.stringify(edited), cert]
};
const rejections = Object.fromEntries(Object.entries(cases).map(([name, [model, packet]]) => {
  const reject = replayWeightedAutomata(model, JSON.stringify(packet));
  assert.equal(reject.status, "rejected");
  assert.equal(reject.failure.condition, suite.controls[name]);
  return [name, reject];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id: suite.id,
  certificate: cert, certificate_bytes: Buffer.byteLength(JSON.stringify(cert)), replay: receipt, discovery: priced.work,
  plain: { result: missing.verification, certificate_bytes: Buffer.byteLength(JSON.stringify(missing.certificate)) },
  oracle }], rejections }, null, 2));
