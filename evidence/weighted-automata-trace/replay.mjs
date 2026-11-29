import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { preparePeriodicRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "41b50d03af8d5841343289341b5a96c4d121f85e22281dc80c9aa60e82e68b3c");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));

function score({ half_period, low }, expected, weights = Array(2 * half_period).fill("1")) {
  const { query, certificate } = preparePeriodicRealization(suite.alphabet, half_period, low);
  const pair = replayWeightedAutomataMinimum(query, JSON.stringify(certificate));
  assert.equal(pair.status, "rejected");
  assert.equal(pair.failure.condition, "cross_product_bound");
  const packet = { ...certificate, trace_weights: weights };
  const raw = JSON.stringify(packet);
  const trace = replayWeightedAutomataMinimum(query, raw);
  assert.equal(trace.status, "accepted");
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], {
    encoding: "utf8", input: JSON.stringify({ half_period, low, weights })
  }));
  for (const field of ["trace_quotient", "lower_bound", "upper_bound"]) {
    assert.equal(trace[field], expected[field]);
    assert.equal(oracle[field], expected[field]);
  }
  assert.equal(trace.trace_diagonal_sum, oracle.trace_diagonal_sum);
  assert.equal(trace.trace_square, oracle.trace_square);
  const closed = expected.lower_bound === expected.upper_bound;
  assert.equal(trace.minimum_nonnegative_states, closed ? expected.lower_bound : undefined);
  return { query, packet, evidence: { pair, trace, certificate: packet, certificate_bytes: Buffer.byteLength(raw), oracle } };
}

const runs = suite.cases.map(({ id, expected, ...input }) => ({ id, ...score(input, expected) }));
const { earlier_boundary, remaining_gap, nonuniform_weights } = suite.controls;
const firstCase = suite.cases.find(entry => entry.id === nonuniform_weights.case);
const controls = {
  earlier_boundary: score(earlier_boundary, earlier_boundary).evidence,
  remaining_gap: score(remaining_gap, remaining_gap).evidence,
  nonuniform_weights: score(firstCase, nonuniform_weights, nonuniform_weights.weights).evidence
};
const [first, second] = runs;
const bad = {
  negative_weights: [first.query, { ...first.packet, trace_weights: ["-1", "1", "1", "1"] }, "negative_trace_weight"],
  zero_weights: [first.query, { ...first.packet, trace_weights: ["0", "0", "0", "0"] }, "zero_trace_weight"],
  wrong_weight_dimension: [first.query, { ...first.packet, trace_weights: ["1", "1"] }, "trace_weight_dimension"],
  stale_binding: [second.query, first.packet, "query_digest_mismatch"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [query, packet, condition] = bad[name];
  const result = replayWeightedAutomataMinimum(query, JSON.stringify(packet));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  return [name, result];
}));

console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: runs.map(({id,evidence}) => ({ id, ...evidence })), controls, rejections }, null, 2));
