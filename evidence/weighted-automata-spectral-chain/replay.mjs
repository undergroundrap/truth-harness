import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareNonnegativeRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const hash = raw => createHash("sha256").update(raw).digest("hex");
const frozen = read("suite.json");
const suite_sha256 = hash(frozen);
assert.equal(suite_sha256, "02ea303e2574be901a6323de82b3236a18578828110cf67e6b0247a1b7d8e57a");
const suite = JSON.parse(frozen);
const independent = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify(suite.cases)
}));
const runs = suite.cases.map(({ id, alphabet, rotations, row_weights: weights, shift, half_period: m, expected }, index) => {
  const states = Array.from({ length: 2 * m }, (_, i) => i);
  const upper = { initial: states.map(i => i === 0 ? "1" : "0"),
    transitions: rotations.map((step, letter) => states.map(i =>
      states.map(j => j === (i + step) % states.length ? weights[letter] : "0"))),
    final: states.map(i => i === 0 ? "2" : i === m ? "0" : "1") };
  const input = prepareNonnegativeRealization(alphabet, upper, [], []);
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  const cert = { ...input.certificate, prefixes, suffixes, transition_trace: { word: shift, inverse } };
  const prior = replayWeightedAutomataMinimum(input.query, JSON.stringify(cert));
  assert.equal(prior.status, "accepted");
  assert.equal(prior.signed_lower_bound, expected.signed_rank);
  assert.equal(prior.transition_trace, expected.trace);
  assert.deepEqual([prior.lower_bound, prior.upper_bound], expected.previous_interval);
  const certificate = { ...cert, transition_trace: { ...cert.transition_trace, bounded: true } };
  const result = replayWeightedAutomataMinimum(input.query, JSON.stringify(certificate));
  const oracle = independent[index];
  assert.equal(oracle.signed_rank, expected.signed_rank);
  assert.equal(oracle.trace, expected.trace);
  if (expected.bounded_rejects) {
    assert.equal(oracle.unit_bound_applies, false);
    assert.equal(result.status, "rejected");
    assert.equal(result.failure.condition, "upper_transition_not_substochastic");
  } else {
    assert.equal(oracle.unit_bound_applies, true);
    assert.equal(result.status, "accepted");
    assert.equal(result.lower_bound, oracle.minimum_from_trace);
    assert.deepEqual([result.lower_bound, result.upper_bound], expected.tight_interval);
  }
  return { query: input.query, score: { id, prior, result, oracle, certificate,
    certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) } };
});

const alternate = structuredClone(runs[1].score.certificate);
alternate.transition_trace.word = ["b", "b", "a", "b"];
const rotated = replayWeightedAutomataMinimum(runs[1].query, JSON.stringify(alternate));
assert.equal(rotated.status, "accepted");
assert.equal(rotated.transition_trace, runs[1].score.result.transition_trace);
assert.equal(rotated.minimum_nonnegative_states, 14);
const changed = structuredClone(runs[0].score.certificate);
changed.transition_trace.inverse[0].fill("0");
const tampered = replayWeightedAutomataMinimum(runs[0].query, JSON.stringify(changed));
assert.equal(tampered.status, "rejected");
const formal = JSON.parse(read("formal-check.json"));
assert.equal(hash(read("../../docs/examples/lean-weighted-automata-spectral/SpectralChain.lean")), formal.source_sha256);
assert.equal(formal.trust, "compile-only");
assert.equal(formal.proof_checker_backed, false);
assert.ok(formal.admission.observed_subclaim_export_bytes > formal.admission.export_byte_limit);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: runs.map(run => run.score), formal,
  controls: { alternate_shift: { word: alternate.transition_trace.word, trace: rotated.transition_trace,
    minimum_nonnegative_states: rotated.minimum_nonnegative_states }, tampered_hankel: tampered.failure } }, null, 2));
