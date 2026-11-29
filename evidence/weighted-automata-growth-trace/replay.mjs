import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Rational } from "../../packages/core/dist/rational.js";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareNonnegativeRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "f556d0b182e1f0ea593241071c207987c1d81899ad61dd3aa36d940f79a0bac1");
const suite = JSON.parse(bytes);
const { half_period, low, phase_factor, exponential, potential, growth_rate, shift, expected } = suite;
const count = 2 * half_period, states = potential.map((_, i) => i);
const rational = text => new Rational(...text.split("/"));
const scales = potential.map(rational);
const plain = {
  initial: states.map(i => i === 0 ? "1" : i === count ? exponential.initial : "0"),
  transitions: [states.map(i => states.map(j => i === count ?
    (i === j ? exponential.transition : "0") : (j === (i + 1) % count ? phase_factor : "0")))],
  final: states.map(i => i === count ? exponential.final : i < half_period ? low : "1")
};
const skew = {
  initial: plain.initial.map((entry, i) => rational(entry).divide(scales[i]).toString()),
  transitions: plain.transitions.map(matrix => matrix.map((row, i) =>
    row.map((entry, j) => rational(entry).multiply(scales[i]).divide(scales[j]).toString()))),
  final: plain.final.map((entry, i) => rational(entry).multiply(scales[i]).toString())
};
const make = model => {
  const input = prepareNonnegativeRealization(["a"], model, [], []);
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  return { query: input.query, certificate: { ...input.certificate, prefixes, suffixes,
    transition_trace: { word: shift, inverse } } };
};
const uniform = make(plain), calibrated = make(skew);
const withMode = (input, mode) => ({ ...input.certificate,
  transition_trace: { ...input.certificate.transition_trace, ...mode } });
const validMode = { growth: { rate: growth_rate, potential } };
const valid = withMode(calibrated, validMode);
const check = (input, certificate) => replayWeightedAutomataMinimum(input.query, JSON.stringify(certificate));
const limit = check(uniform, withMode(uniform, { bounded: true }));
const verified = check(calibrated, valid);
assert.equal(limit.status, "accepted");
assert.equal(verified.status, "accepted", JSON.stringify(verified.failure));
assert.deepEqual([limit.lower_bound, limit.upper_bound], expected.uniform);
assert.deepEqual([verified.lower_bound, verified.upper_bound], expected.weighted);
assert.equal(verified.transition_trace, expected.trace);
assert.equal(verified.signed_lower_bound, expected.rank);
assert.equal(verified.shift_growth, expected.verified_shift_growth);
assert.equal(verified.normalized_deficit, expected.deficit);

const requests = {
  raw_skew_unit: { bounded: true },
  wrong_shape: { growth: { rate: growth_rate, potential: potential.slice(1) } },
  zero_entry: { growth: { rate: growth_rate, potential: ["0", ...potential.slice(1)] } },
  unit_mass: { growth: { rate: growth_rate, potential: potential.map(() => "1") } },
  underestimated_growth: { growth: { rate: "1/4", potential } },
  conflicting: { bounded: true, ...validMode }
};
const controls = Object.fromEntries(Object.entries(requests).map(([name, mode]) => {
  const report = check(calibrated, withMode(calibrated, mode));
  assert.equal(report.status, "rejected");
  assert.equal(report.failure.condition, suite.controls[name]);
  return [name, report.failure];
}));
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify({ suite, plain, skew })
}));
assert.equal(oracle.trace, expected.trace);
assert.equal(oracle.normalized_deficit, expected.deficit);
assert.equal(oracle.bound, verified.lower_bound);
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id: suite.id, limit, verified, oracle,
  certificate: valid, certificate_bytes: Buffer.byteLength(JSON.stringify(valid)) }], controls }, null, 2));
