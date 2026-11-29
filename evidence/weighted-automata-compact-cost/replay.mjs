import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const suiteBytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(suiteBytes).digest("hex");
assert.equal(suite_sha256, "0c184adf566bb225444f0df5f43b37a1fac39add4eb8af528881214aa1755fa1");
const suite = JSON.parse(suiteBytes);
const rate = BigInt(suite.rate), states = Array.from({ length: suite.states_per_model }, (_, i) => i), n = states.length;
const delta = (i, j) => i === j ? 1n : 0n;
const alternating = i => i % 2 ? -1n : 1n;
const identity = states.map(i => states.map(j => delta(i, j)));
const change = sign => identity.map(row => row.map((entry, j) => entry + sign * alternating(j)));
const B = change(1n), Binverse = change(-1n);
const dot = (first, second) => first.reduce((total, entry, i) => total + entry * second[i], 0n);
const apply = (row, matrix) => states.map(j => dot(row, matrix.map(entries => entries[j])));
const matmul = (first, second) => first.map(row => apply(row, second));
const cycle = wrap => states.map(i => states.map(j => delta((i + 1) % n, j) * rate * (i === n - 1 ? wrap : 1n)));
const stationary = identity.map(row => row.map(entry => entry * BigInt(suite.stationary_weight)));
const actual = suite.wrap_weights.map(weight => cycle(BigInt(weight)));
const start = identity[0];
const finish = identity[n - 1];
const stringify = (initial, transitions, final) => ({
  initial: initial.map(String), transitions: transitions.map(matrix => matrix.map(row => row.map(String))),
  final: final.map(String)
});
const left = stringify(start, [actual[0], stationary], finish);
const right = stringify(B[0], [matmul(matmul(Binverse, actual[1]), B), stationary], Binverse.map(row => dot(row, finish)));
const query = { schema_version: "truth-harness.weighted-automata-equivalence.v0", alphabet: suite.alphabet,
  left, right, letter_costs: suite.letter_costs };
const raw = JSON.stringify(query);
const found = findWeightedAutomataCertificate(raw);
assert.equal(found.status, "accepted", JSON.stringify(found));
const cert = found.certificate;
assert.equal(cert.kind, "reachable-cost-word");
assert.deepEqual(cert.word, Array(31).fill("a"));
const compact = JSON.stringify(cert);
const exact = replayWeightedAutomata(raw, compact);
assert.deepEqual(exact, found.verification);
for (const key of ["minimum_cost", "basis_rows", "left_value", "right_value"]) assert.equal(exact[key], suite.expected[key]);
assert.ok(Buffer.byteLength(compact) <= suite.expected.dense_limit);

const decoded = [left, right].map(model => model.transitions.map(matrix => matrix.map(row => row.map(BigInt))));
const rows = [];
for (const source of cert.row_sources) {
  if (!source) rows.push([...left.initial.map(BigInt), ...right.initial.map(value => -BigInt(value))]);
  else {
    const [index, symbol] = source;
    const letter = suite.alphabet.indexOf(symbol);
    rows.push([...apply(rows[index].slice(0, n), decoded[0][letter]),
      ...apply(rows[index].slice(n), decoded[1][letter])]);
  }
}
const { row_sources, initial_coordinates, transition_coordinates, ...header } = cert;
const dense = JSON.stringify({ ...header, kind: "cost-word", basis: rows.map(row => row.map(String)),
  initial_coordinates, transition_coordinates });
const dense_bytes = Buffer.byteLength(dense);
assert.equal(dense_bytes, found.work.dense_certificate_bytes);
assert.ok(dense_bytes > suite.expected.dense_limit);
const dense_replay = replayWeightedAutomata(raw, dense);
assert.equal(dense_replay.status, "invalid");

const forward = structuredClone(cert);
forward.row_sources[1][0] = 1;
const unknown = structuredClone(cert);
unknown.row_sources[1][1] = "c";
const missing = structuredClone(cert);
missing.transition_coordinates[0][0] = null;
const changed = structuredClone(query);
changed.left.final[0] = "1";
const controls = Object.fromEntries([
  ["forward_basis_link", raw, forward], ["unknown_basis_symbol", raw, unknown],
  ["missing_transition", raw, missing], ["false_cost", raw, { ...cert, cost: "30" }],
  ["stale_binding", JSON.stringify(changed), cert]
].map(([name, input, packet]) => {
  const report = replayWeightedAutomata(input, JSON.stringify(packet));
  assert.equal(report.status, "rejected");
  assert.equal(report.failure.condition, suite.controls[name]);
  return [name, report.failure];
}));
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify({ suite, left, right, word: cert.word })
}));
assert.deepEqual(oracle.values, [exact.left_value, exact.right_value]);
assert.equal(oracle.minimum_cost, exact.minimum_cost);
const audit = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL("audit.mjs", import.meta.url))],
  { encoding: "utf8" }));
assert.deepEqual(audit, { equivalent: 116, inequivalent: 396, free_letter_cases: 214, zero_minimum: 366, words: 10740 });
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id: suite.id, certificate: cert,
  query_bytes: Buffer.byteLength(raw), compact_bytes: Buffer.byteLength(compact), dense_bytes,
  dense_replay, replay: exact, discovery: found.work, oracle }], controls, audit }, null, 2));
