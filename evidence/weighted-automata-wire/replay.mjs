import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareWeightedAutomataKernelInput } from "../../tools/weighted-automata-kernel-input.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const frozen = read("suite.json");
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "45d59dff99ebce9145b2b1d66bd854948feb002cab8d584dbf6ca4d731c1a446");
const suite = JSON.parse(frozen);
const oracle = fileURLToPath(new URL("oracle.py", import.meta.url));

function measured(model, expected, prefix) {
  const query = JSON.stringify(model) + "\n";
  assert.equal(query, read(prefix + "query.json"));
  const found = findWeightedAutomataCertificate(query);
  assert.equal(found.status, "accepted");
  for (const [field, value] of Object.entries(expected)) assert.deepEqual(found.verification[field], value, field);
  const certificate = JSON.stringify(found.certificate) + "\n";
  assert.equal(certificate, read(prefix + "certificate.json"));
  const { challenge_source, solution_source, ...preparation } = prepareWeightedAutomataKernelInput(query, certificate);
  assert.equal(preparation.status, "prepared");
  assert.equal(sha256(challenge_source), preparation.challenge_sha256);
  assert.equal(sha256(solution_source), preparation.solution_sha256);
  assert.equal(challenge_source, read(prefix + "Challenge.lean"));
  assert.equal(solution_source, read(prefix + "Solution.lean"));
  const kernel = JSON.parse(read(prefix + "kernel-receipt.json"));
  assert.equal(kernel.status, "accepted");
  assert.equal(kernel.trust, "proved");
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.theorem, preparation.theorem);
  assert.equal(kernel.challenge_sha256, preparation.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, preparation.solution_sha256);
  const independent = JSON.parse(execFileSync("python3", [oracle], { encoding: "utf8",
    input: JSON.stringify({ model, word: expected.word }) }));
  for (const key of ["minimum_cost", "left_value", "right_value"]) assert.equal(independent[key], expected[key]);
  return { query, certificate, found, evidence: { exact: found.verification, binding: preparation,
    independent, recorded_kernel: kernel, certificate_bytes: Buffer.byteLength(certificate) } };
}

const original = measured(suite.query, suite.expected, "");
const edit = structuredClone(suite.query);
const { symbol, row, col, weight, minimum_cost, word, left_value, right_value } = suite.control;
edit.left.transitions[edit.alphabet.indexOf(symbol)][row][col] = weight;
const changed = measured(edit, { minimum_cost, word, left_value, right_value }, "changed-");
const unpriced = structuredClone(suite.query);
delete unpriced.letter_costs;
const unpricedRaw = JSON.stringify(unpriced) + "\n";
const unpricedFound = findWeightedAutomataCertificate(unpricedRaw);
assert.equal(unpricedFound.status, "accepted");
const noncanonical = JSON.stringify(suite.query);
const noncanonicalFound = findWeightedAutomataCertificate(noncanonical);
const controls = {
  wrong_witness_cost: [original.query, JSON.stringify({ ...original.found.certificate, cost: "4" }) + "\n",
    "accepted_cost_certificate_required", "word_cost"],
  changed_matrix_receipt: [changed.query, original.certificate, "accepted_cost_certificate_required", "query_digest_mismatch"],
  noncanonical_query_bytes: [noncanonical, JSON.stringify(noncanonicalFound.certificate) + "\n", "canonical_query_bytes_required"],
  noncanonical_certificate_bytes: [original.query, original.certificate.trimEnd(), "canonical_certificate_bytes_required"],
  unpriced_equivalence: [unpricedRaw, JSON.stringify(unpricedFound.certificate) + "\n", "accepted_cost_certificate_required"]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [query, certificate, condition, nested] = controls[name];
  const result = prepareWeightedAutomataKernelInput(query, certificate);
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  if (nested) assert.equal(result.failure.checked.failure.condition, nested);
  return [name, result];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: [{ id: suite.id, ...original.evidence }, { id: "free-cancellation-edited", ...changed.evidence }],
  rejections }, null, 2));
