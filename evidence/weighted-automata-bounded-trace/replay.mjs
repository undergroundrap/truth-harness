import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareNonnegativeRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "53685d905f6838b564a6de2bda529b0c72b531410f68d452382f6aa1f3334e77");
const suite = JSON.parse(bytes);
const word = length => Array(length).fill("a");
const bounds = result => [result.lower_bound, result.upper_bound];
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));

function models(frozen) {
  const { half_period, low, phase_factor, exponential } = frozen;
  const phases = 2 * half_period;
  const states = Array.from({ length: phases + Number(Boolean(exponential)) }, (_, i) => i);
  const upper = {
    initial: states.map(i => i === 0 ? "1" : i === phases ? exponential.initial : "0"),
    transitions: [states.map(i => states.map(j => i === phases ?
      (j === i ? exponential.transition : "0") : (j === (i + 1) % phases ? phase_factor : "0")))],
    final: states.map(i => i === phases ? exponential.final : i < half_period ? low : "1")
  };
  return prepareNonnegativeRealization(["a"], upper, [], []);
}

function run(frozen) {
  const input = models(frozen);
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  const trace = { word: word(frozen.power), inverse };
  const certificate = { ...input.certificate, prefixes, suffixes, transition_trace: { ...trace, bounded: true } };
  const prior = replayWeightedAutomataMinimum(input.query, JSON.stringify({ ...certificate, transition_trace: trace }));
  assert.equal(prior.status, "accepted");
  assert.equal(prior.signed_lower_bound, frozen.expected.rank);
  assert.equal(prior.transition_trace, frozen.expected.trace);
  assert.deepEqual(bounds(prior), frozen.expected.prior);
  const result = replayWeightedAutomataMinimum(input.query, JSON.stringify(certificate));
  if (frozen.expected.rejected) {
    assert.equal(result.status, "rejected");
    assert.equal(result.failure.condition, frozen.expected.rejected);
  } else {
    assert.equal(result.status, "accepted");
    assert.deepEqual(bounds(result), frozen.expected.bounded);
    assert.equal(result.transition_trace, prior.transition_trace);
  }
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8", input: JSON.stringify(frozen) }));
  assert.equal(oracle.rank, frozen.expected.rank);
  assert.equal(oracle.trace, frozen.expected.trace);
  assert.equal(oracle.unit_bound_applies, !frozen.expected.rejected);
  if (oracle.unit_bound_applies) assert.equal(oracle.lower_bound, result.lower_bound);
  return { query: input.query, score: { id: frozen.id, certificate, prior, result, oracle,
    certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) } };
}
const runs = suite.cases.map(run);
const tampered = structuredClone(runs[0].score.certificate);
tampered.transition_trace.inverse[0].fill("0");
const controls = Object.fromEntries([
  ["stale", runs[1].query, runs[0].score.certificate],
  ["false_hankel_inverse", runs[0].query, tampered]
].map(([name, input, cert]) => {
  const replay = replayWeightedAutomataMinimum(input, JSON.stringify(cert));
  assert.equal(replay.status, "rejected");
  assert.equal(replay.failure.condition, suite.controls[name]);
  return [name, replay];
}));

const holdoutBytes = readFileSync(new URL("multiletter-holdout.json", import.meta.url));
const holdout_sha256 = createHash("sha256").update(holdoutBytes).digest("hex");
assert.equal(holdout_sha256, "7356fd6391795ec11a7c7ac38fe358684b899a088ff3b45186f7a46f598bbb30");
const held = JSON.parse(holdoutBytes);
const { alphabet, axes, phase_count, tail } = held;
const states = Array.from({ length: phase_count + 1 }, (_, i) => i);
const model = {
  initial: states.map(i => i === 0 ? "1" : i === phase_count ? tail.initial : "0"),
  transitions: axes.map((axis, symbol) => states.map(i => states.map(j => i === phase_count ?
    (i === j ? tail.transitions[symbol] : "0") : j === (phase_count + axis - i) % phase_count ? "1" : "0"))),
  final: states.map(i => i === phase_count ? tail.final : i < phase_count / 2 ? held.low : "1")
};
const multi = prepareNonnegativeRealization(alphabet, model, [], []);
const { prefixes, suffixes, inverse } = multi.unrestricted.certificate;
const shiftCertificate = (word, bounded) => ({ ...multi.certificate, prefixes, suffixes,
  transition_trace: { word, inverse, ...(bounded && { bounded }) } });
const shifted = (word, bounded) => replayWeightedAutomataMinimum(multi.query, JSON.stringify(shiftCertificate(word, bounded)));
const prior = shifted(held.shift, false);
const bounded = shifted(held.shift, true);
assert.equal(prior.status, "accepted");
assert.equal(bounded.status, "accepted");
assert.equal(bounded.signed_lower_bound, held.expected.rank);
assert.equal(bounded.transition_trace, held.expected.trace);
assert.deepEqual(bounds(prior), held.expected.prior);
assert.deepEqual(bounds(bounded), held.expected.bounded);
const repetition = held.expected.repeat_checks.map(({ word, trace }) => {
  const result = shifted(word, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, "shifted_trace_nonnegative");
  assert.equal(result.failure.trace, trace);
  return { word, result };
});
const independent = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("multiletter-oracle.py", import.meta.url))],
  { encoding: "utf8", input: JSON.stringify(held) }));
assert.equal(independent.trace, bounded.transition_trace);
assert.deepEqual(independent.repeat_traces, repetition.map(record => record.result.failure.trace));
const holdout = { id: held.id, holdout_sha256, prior, bounded, repetition, independent,
  certificate: shiftCertificate(held.shift, true),
  certificate_bytes: Buffer.byteLength(JSON.stringify(shiftCertificate(held.shift, true))) };
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: runs.map(x => x.score), controls, holdout }, null, 2));
