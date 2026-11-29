import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "45c724f924fd6888bf4dd0dab495ec8d5b6346b20de2304554cde2ca77a78815");
const suite = JSON.parse(bytes);
const oraclePath = fileURLToPath(new URL("oracle.py", import.meta.url));
const size = suite.dimension;
const rate = BigInt(suite.lambda);
const indices = Array.from({ length: size }, (_, i) => i);
const alternating = i => i % 2 ? -1n : 1n;
const unit = (i, j) => i === j ? 1n : 0n;
const stringify = values => values.map(String);
const query = {
  schema_version: "truth-harness.weighted-automata-equivalence.v0", alphabet: suite.alphabet,
  left: {
    initial: stringify(indices.map(j => unit(0, j))),
    transitions: [indices.map(i => stringify(indices.map(j => rate * unit((i + 1) % size, j))))],
    final: stringify(indices.map(j => unit(0, j)))
  },
  right: {
    initial: stringify(indices.map(j => unit(0, j) + alternating(j))),
    transitions: [indices.map(i => stringify(indices.map(j => rate * (unit((i + 1) % size, j) + 2n * alternating(j)))))],
    final: stringify(indices.map(j => unit(0, j) - 1n))
  }
};
const queryRaw = JSON.stringify(query);
const found = findWeightedAutomataCertificate(queryRaw);
assert.equal(found.status, "accepted", JSON.stringify(found.failure ?? found.reason));
const certificate = found.certificate;
assert.equal(certificate.kind, "reachable-span");
const compactRaw = JSON.stringify(certificate);
const replay = replayWeightedAutomata(queryRaw, compactRaw);
assert.deepEqual(replay, found.verification);
assert.equal(replay.conclusion, suite.expected.conclusion);
assert.equal(replay.basis_rows, suite.expected.basis_rows);
assert.ok(Buffer.byteLength(compactRaw) <= suite.expected.compact_fits_bytes);

const denseRows = indices.map(i => {
  const power = rate ** BigInt(i);
  return stringify([...indices.map(j => power * unit(i, j)),
    ...indices.map(j => -power * (unit(i, j) + alternating(j)))]);
});
const dense = {
  schema_version: certificate.schema_version, query_sha256: certificate.query_sha256,
  kind: "span", basis: denseRows, initial_coordinates: certificate.initial_coordinates,
  transition_coordinates: certificate.transition_coordinates
};
const denseRaw = JSON.stringify(dense);
const dense_bytes = Buffer.byteLength(denseRaw);
assert.equal(dense_bytes, found.work.dense_certificate_bytes);
assert.ok(dense_bytes > suite.expected.dense_exceeds_bytes);
const denseReplay = replayWeightedAutomata(queryRaw, denseRaw);
assert.equal(denseReplay.status, "invalid");
assert.equal(denseReplay.error, "invalid_certificate_shape");

const edited = structuredClone(query);
edited.right.final = stringify(indices.map(i => suite.edit.right_final_nonzero.includes(i) ? 1n : 0n));
const changed = JSON.stringify(edited);
const counter = findWeightedAutomataCertificate(changed);
assert.equal(counter.status, "accepted");
assert.equal(counter.verification.conclusion, "inequivalent");
assert.equal(counter.verification.word.length, suite.edit.first_distinguishing_length);
assert.equal(counter.verification.left_value, suite.edit.left_value);
assert.equal(counter.verification.right_value, String(rate ** BigInt(suite.edit.right_power)));
const oracle = JSON.parse(execFileSync("python3", [oraclePath], { encoding: "utf8",
  input: JSON.stringify({ query, edited, rate: suite.lambda }) }));
assert.equal(oracle.first_distinguishing_length, suite.edit.first_distinguishing_length);

const forward = structuredClone(certificate);
forward.row_sources[1][0] = 1;
const unknown = structuredClone(certificate);
unknown.row_sources[1][1] = "b";
const wrong = structuredClone(certificate);
wrong.transition_coordinates[0][0][0] = "1";
const controls = {
  forward_basis_link: [queryRaw, forward, "forward_basis_link"],
  unknown_basis_symbol: [queryRaw, unknown, "unknown_basis_symbol"],
  wrong_closure: [queryRaw, wrong, "transition_closure"],
  stale_basis_binding: [changed, certificate, "query_digest_mismatch"]
};
const rejections = Object.fromEntries(suite.rejections.map(name => {
  const [model, packet, condition] = controls[name];
  const result = replayWeightedAutomata(model, JSON.stringify(packet));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  return [name, result];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: [{ id: suite.id, query_bytes: Buffer.byteLength(queryRaw), compact_bytes: Buffer.byteLength(compactRaw),
    dense_bytes, certificate, replay, producer: found.work, dense_replay: denseReplay, oracle }],
  edited: { certificate: counter.certificate, verification: counter.verification }, rejections }, null, 2));
