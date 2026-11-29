import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { preparePeriodicRealization } from "./periodic.mjs";

const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "b4bf7cb5ade7f1684de3f8464800ed96a921bd40947661a8b5451d7ca308bd95");
const suite = JSON.parse(frozen);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const alphabet = suite.alphabet;
const word = length => Array(length).fill(alphabet[0]);
const prepare = (half, low) => preparePeriodicRealization(alphabet, half, low);

const inputs = new Map(suite.cases.map(frozen => [frozen.id, prepare(frozen.half_period, frozen.low)]));
const cases = suite.cases.map(({ id, half_period, low, expected }) => {
  const { query, certificate, unrestricted } = inputs.get(id);
  const raw = JSON.stringify(certificate);
  const replay = replayWeightedAutomataMinimum(query, raw);
  assert.equal(replay.status, "accepted");
  assert.equal(replay.conclusion, "minimal_nonnegative_model");
  assert.equal(replay.minimum_nonnegative_states, expected.nonnegative_states);
  assert.equal(replay.original_states, expected.unrestricted_states);
  assert.equal(unrestricted.verification.minimum_states, expected.unrestricted_states);
  assert.equal(replay.support_zeros, expected.zero_entries);
  assert.equal(replay.largest_cross_product, expected.largest_cross_product);
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], {
    encoding: "utf8", input: JSON.stringify({ half_period, low, prefix_lengths: certificate.prefixes.map(w => w.length),
      suffix_lengths: certificate.suffixes.map(w => w.length) })
  }));
  assert.equal(oracle.positive_lower_bound, expected.nonnegative_states);
  assert.equal(oracle.zero_entries, expected.zero_entries);
  assert.equal(oracle.largest_cross_product, expected.largest_cross_product);
  return { id, unrestricted: unrestricted.verification, certificate,
    certificate_bytes: Buffer.byteLength(raw), replay, oracle };
});

const [first, second] = suite.cases;
const strict = inputs.get(first.id);
const wide = inputs.get(second.id);
const boundary = prepare(first.half_period, suite.controls.boundary_cross_product.low);
const signedUpper = structuredClone(strict.certificate);
signedUpper.minimized = strict.unrestricted.certificate.minimized;
signedUpper.prefixes.length = signedUpper.minimized.initial.length;
signedUpper.suffixes.length = signedUpper.minimized.initial.length;
const zero = structuredClone(strict.certificate);
zero.prefixes[0] = word(2);
const candidates = {
  boundary_cross_product: [boundary.query, boundary.certificate],
  signed_upper_model: [strict.query, signedUpper],
  non_positive_diagonal: [strict.query, zero],
  stale_query: [wide.query, strict.certificate]
};
const rejections = Object.fromEntries(Object.entries(suite.controls).map(([name, { expected }]) => {
  const [query, packet] = candidates[name];
  const receipt = replayWeightedAutomataMinimum(query, JSON.stringify(packet));
  assert.equal(receipt.status, "rejected");
  assert.equal(receipt.failure.condition, expected);
  return [name, receipt];
}));
const reduced = structuredClone(boundary.certificate);
reduced.prefixes.pop();
reduced.suffixes.pop();
const boundary_interval = replayWeightedAutomataMinimum(boundary.query, JSON.stringify(reduced));
assert.equal(boundary_interval.status, "accepted");
assert.equal(boundary_interval.conclusion, "bounded_nonnegative_model");
assert.equal(boundary_interval.lower_bound, 3);
assert.equal(boundary_interval.upper_bound, 4);
assert.equal(boundary_interval.minimum_nonnegative_states, undefined);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, rejections, boundary_interval }, null, 2));
