import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataTraceWeights, replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareNonnegativeRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "5dfe85080de22c816b015cec93778e69afd8a8e9658b3207e6eda9f2107191ee");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));

function model(offset) {
  const indices = [0, 1, 2, 3, 4, 5];
  const start = 0, end = 5;
  const transitions = suite.alphabet.map((_, index) => indices.map(source => indices.map(target => {
    if (index < 4) return source === start && target === index + 1 ? "1" : "0";
    if (source === start || source === end || target !== end) return "0";
    const row = source - 1, col = index - 4;
    const base = col === row || col === (row + 1) % 4 ? 1n : 0n;
    return (base + (col === 0 ? BigInt(offset) : 0n)).toString();
  })));
  return { initial: indices.map(i => i === start ? "1" : "0"), transitions,
    final: indices.map(i => i === end ? "1" : "0") };
}
const word = symbols => typeof symbols === "string" ? [symbols] : symbols;
const prefixes = suite.pairs.left.map(word);
const suffixes = suite.pairs.right.map(word);
function check({ column_offset, expected }) {
  const built = prepareNonnegativeRealization(suite.alphabet, model(column_offset), prefixes, suffixes);
  const unweightedRaw = JSON.stringify(built.certificate);
  const strict = replayWeightedAutomataMinimum(built.query, unweightedRaw);
  assert.equal(strict.status, "rejected");
  assert.equal(strict.failure.condition, "cross_product_bound");
  const result = findWeightedAutomataTraceWeights(built.query, unweightedRaw);
  assert.equal(result.status, "accepted");
  assert.equal(result.selection, "stationary");
  const raw = JSON.stringify(result.certificate);
  assert.deepEqual(replayWeightedAutomataMinimum(built.query, raw), result.verification);
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], {
    encoding: "utf8", input: JSON.stringify({ column_offset, weights: result.certificate.trace_weights })
  }));
  for (const [key, expectedValue] of Object.entries(expected)) assert.deepEqual(oracle[key], expectedValue, key);
  assert.equal(built.unrestricted.verification.minimum_states, expected.signed_minimum);
  assert.equal(result.verification.minimum_nonnegative_states, expected.nonnegative_minimum);
  assert.equal(result.baseline.lower_bound, expected.best_uniform_bound);
  assert.equal(result.baseline.trace_quotient, expected.best_uniform_quotient);
  assert.equal(result.verification.trace_quotient, expected.discovered_trace_quotient);
  assert.deepEqual(result.certificate.trace_weights, [expected.first_two_weights, expected.first_two_weights,
    "1", "1", "1", "1"]);
  return { built, score: { strict, oracle, ...result, certificate_bytes: Buffer.byteLength(raw) } };
}

const runs = suite.cases.map(input => ({ id: input.id, ...check(input) }));
const small = check(suite.controls.uniform_already_closes);
const { query, certificate } = runs[0].built;
const duplicate = structuredClone(certificate);
duplicate.prefixes.push(duplicate.prefixes[0]);
duplicate.suffixes.push(duplicate.suffixes[0]);
const duplicate_pair = findWeightedAutomataTraceWeights(query, JSON.stringify(duplicate));
assert.equal(duplicate_pair.status, "accepted");
assert.equal(duplicate_pair.selection, "uniform");
assert.equal(duplicate_pair.reason, suite.controls.duplicate_pair);
assert.equal(duplicate_pair.verification.minimum_nonnegative_states, undefined);
const stale_query = findWeightedAutomataTraceWeights(small.built.query, JSON.stringify(certificate));
assert.equal(stale_query.status, "rejected");
assert.equal(stale_query.failure.condition, suite.controls.stale_query);
console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: runs.map(({ id, score }) => ({ id, ...score })),
  controls: { uniform_already_closes: small.score, duplicate_pair, stale_query } }, null, 2));
