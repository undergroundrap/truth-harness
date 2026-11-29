import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedWordExpressionCertificate } from "../../tools/weighted-word-expression.mjs";
import { prepareWeightedExpressionKernelInput } from "../../tools/weighted-automata-kernel-input.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const bytes = read("suite.json");
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "f252f4cad4c1f33091c085140169300f0bcdb9ca09253845cc40218724f3be7a");
const suite = JSON.parse(bytes);
const raw = model => JSON.stringify(model) + "\n";
const find = input => {
  const result = findWeightedWordExpressionCertificate(input);
  assert.equal(result.status, "accepted", JSON.stringify(result.failure));
  return { result, certificate: raw(result.certificate) };
};
const query = raw(suite.query);
const { result, certificate } = find(query);
assert.equal(query, read("query.json"));
assert.equal(certificate, read("certificate.json"));
assert.equal(result.left_states, suite.expected.left_states);
assert.equal(result.right_states, suite.expected.right_states);
assert.equal(result.verification.verification.conclusion, suite.expected.conclusion);
const { challenge_source, solution_source, ...binding } = prepareWeightedExpressionKernelInput(query, certificate);
assert.equal(binding.status, "prepared", JSON.stringify(binding.failure));
assert.equal(challenge_source, read("Challenge.lean"));
assert.equal(solution_source, read("Solution.lean"));
const receipt = JSON.parse(read("kernel-wire-receipt.json"));
assert.equal(receipt.status, "accepted");
assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
assert.equal(receipt.theorem, binding.theorem);
assert.equal(receipt.challenge_sha256, binding.challenge_sha256);
assert.equal(receipt.submitted_source_sha256, binding.solution_sha256);

const edited = structuredClone(suite.query);
const location = suite.edit.path.slice(0, -1).reduce((node, key) => node[key], edited);
location[suite.edit.path.at(-1)] = suite.edit.weight;
const editQuery = raw(edited);
const witness = find(editQuery).result.verification.verification;
for (const field of ["conclusion", "word", "left_value", "right_value"]) {
  assert.deepEqual(witness[field], suite.edit[field]);
}
assert.equal(challenge_source.replace(JSON.stringify(query), JSON.stringify(editQuery)), read("changed-Challenge.lean"));
assert.notEqual(read("changed-Challenge.lean"), challenge_source);
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify(suite)
}));
assert.equal(oracle.constant, suite.expected.constant);
assert.deepEqual(oracle.edited, [witness.left_value, witness.right_value]);

const spaced = JSON.stringify(suite.query, null, 2) + "\n";
const larger = structuredClone(suite.query);
larger.right.terms.push({ op: "scalar", value: "0" });
const largerRaw = raw(larger);
const priced = raw({ ...suite.query, letter_costs: ["1"] });
const falseProof = JSON.parse(certificate);
falseProof.automata_certificate.basis[0][0] = "0";
const controls = Object.fromEntries([
  ["stale_span", editQuery, certificate, "accepted_expression_span_required"],
  ["noncanonical_query", spaced, find(spaced).certificate, "canonical_query_bytes_required"],
  ["nonbinary_expression", largerRaw, find(largerRaw).certificate, "binary_expression_required"],
  ["cost_query", priced, find(priced).certificate, "unpriced_expression_required"],
  ["same_input_false_certificate", query, raw(falseProof), "accepted_expression_span_required"]
].map(([name, input, evidence, condition]) => {
  const rejected = prepareWeightedExpressionKernelInput(input, evidence);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.failure.condition, condition, name);
  return [name, rejected.failure];
}));
assert.deepEqual(Object.keys(controls), suite.rejections);
console.log(JSON.stringify({ status: "replayed", suite_sha256, binding, verification: result.verification.verification,
  left_states: result.left_states, right_states: result.right_states, witness, oracle, controls }, null, 2));
