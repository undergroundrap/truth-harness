import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";
import { prepareNonnegativeRealization, preparePeriodicRealization } from "../weighted-automata-nonnegative/periodic.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "ff4c5af6ce317bc8075b8e08fa131799cb7f132c3b6bd95af2877f48172f18bf");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));

function reflectionInput({ alphabet, reflection_axes, outputs }) {
  const states = [0, 1, 2, 3];
  const upper = { initial: ["1", "0", "0", "0"], final: outputs,
    transitions: reflection_axes.map(axis => states.map(i =>
      states.map(j => j === (axis - i + 4) % 4 ? "1" : "0"))) };
  const words = [[], ["a"], ["b"], ["a", "b"]];
  return prepareNonnegativeRealization(alphabet, upper, words, words.slice().reverse());
}

function check(frozen) {
  const { id, half_period, low, word, expected } = frozen;
  const input = frozen.kind === "reflections" ? reflectionInput(frozen) :
    preparePeriodicRealization(suite.alphabet, half_period, low);
  const { prefixes, suffixes, inverse } = input.unrestricted.certificate;
  const certificate = { ...input.certificate, prefixes, suffixes, transition_trace: { word, inverse } };
  const raw = JSON.stringify(certificate);
  const shifted = replayWeightedAutomataMinimum(input.query, raw);
  assert.equal(shifted.status, "accepted", id + " " + JSON.stringify(shifted.failure));
  assert.equal(shifted.transition_trace, expected.shifted_trace);
  assert.equal(shifted.signed_lower_bound, expected.signed_states);
  assert.equal(shifted.lower_bound, expected.lower_bound);
  assert.equal(shifted.upper_bound, expected.upper_bound);
  const oracle = JSON.parse(execFileSync("python3", [oraclePath], {
    encoding: "utf8", input: JSON.stringify({ ...frozen, steps: word.length })
  }));
  assert.equal(oracle.trace, shifted.transition_trace);
  assert.equal(oracle.state_count, shifted.signed_lower_bound);
  const prior = replayWeightedAutomataMinimum(input.query, JSON.stringify({
    ...input.certificate, trace_weights: input.certificate.prefixes.map(() => "1")
  }));
  assert.equal(prior.status, "accepted");
  assert.equal(prior.minimum_nonnegative_states, undefined);
  let individual;
  if (frozen.kind === "reflections") {
    const checkShift = shift => replayWeightedAutomataMinimum(input.query, JSON.stringify({
      ...certificate, transition_trace: { inverse, word: shift }
    }));
    individual = {
      letters: frozen.alphabet.map(letter => checkShift([letter])),
      squares: frozen.alphabet.map(letter => checkShift([letter, letter]))
    };
    for (const packet of [...individual.letters, ...individual.squares]) {
      assert.equal(packet.failure.condition, "shifted_trace_nonnegative");
    }
    assert.deepEqual(individual.letters.map(packet => packet.failure.trace), expected.individual_traces);
    assert.deepEqual(individual.squares.map(packet => packet.failure.trace), expected.squared_traces);
    assert.deepEqual(oracle.individual_traces, expected.individual_traces);
    assert.deepEqual(oracle.squared_traces, expected.squared_traces);
  }
  return { input, score: { id, certificate, certificate_bytes: Buffer.byteLength(raw), shifted, prior, oracle, individual } };
}
const runs = suite.cases.map(check);
const [first, second] = runs;
const cert = first.score.certificate;
const nonneg = { ...cert, transition_trace: { ...cert.transition_trace, word: suite.controls.nonnegative_shift } };
const inverse = structuredClone(cert);
inverse.transition_trace.inverse[0].fill("0");
const unknown = { ...cert, transition_trace: { ...cert.transition_trace, word: ["b"] } };
const controls = Object.fromEntries([
  ["nonnegative_shift_result", first.input.query, nonneg],
  ["wrong_inverse", first.input.query, inverse],
  ["unknown_symbol", first.input.query, unknown],
  ["stale", second.input.query, cert]
].map(([name, query, packet]) => {
  const result = replayWeightedAutomataMinimum(query, JSON.stringify(packet));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, suite.controls[name]);
  return [name, result];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: runs.map(({ score }) => score), controls }, null, 2));
