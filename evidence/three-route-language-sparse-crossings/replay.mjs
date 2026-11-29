import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frozenInput, suite, suite_sha256 } from "../three-route-language-multiple-crossings/fixtures.mjs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteMultiSeries } from "../../tools/three-route-language-multi-series.mjs";
import { prepareBranchedOptimum } from "./prepare-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const args = process.argv.slice(2);
if (args.length > 0) {
  const [flag, id, control] = args;
  assert.ok(args.length === 2 || (args.length === 3 && control === "--missing-cell"));
  assert.equal(flag, "--proof");
  const selected = suite.cases.find(spec => spec.id === id);
  assert.ok(selected, "unknown frozen case ID");
  const { raw, witness, cuts } = frozenInput(selected);
  console.log(JSON.stringify(prepareBranchedOptimum(raw, canonical(witness), cuts, { missingCell: !!control })));
} else {
  const { export_bytes, missing_successor } = json("admission-metrics.json");
  const cases = suite.cases.map((spec, index) => {
    const { id, optimum, optimal_count, expected_vertices } = spec;
    const { raw, witness, cuts } = frozenInput(spec);
    const { challenge_source, solution_source, ...proof } = prepareBranchedOptimum(raw, canonical(witness), cuts);
    const kernel = json("kernel-" + expected_vertices + ".json");
    assert.equal(kernel.status, "accepted");
    assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
    assert.equal(kernel.theorem, proof.theorem);
    assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
    assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
    const direct = replayThreeRouteLanguage(raw, undefined, { atMost: optimum, disjointOnly: true });
    const multi = replayThreeRouteMultiSeries(raw, { atMost: optimum, cuts });
    assert.equal(direct.status, "accepted");
    assert.equal(multi.status, "accepted");
    assert.deepEqual(direct.certificate, multi.certificate);
    assert.deepEqual(direct.certificate.disjoint, [[optimum, optimal_count]]);
    assert.ok(Number.isInteger(export_bytes[index]) && export_bytes[index] > 0 && export_bytes[index] <= 16 * 1024 * 1024);
    return { id, optimum, optimal_count, vertices: expected_vertices, proof, kernel, certificate_sha256: multi.certificate_sha256,
      source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes: export_bytes[index] };
  });
  const first = frozenInput(suite.cases[0]);
  const missing = prepareBranchedOptimum(first.raw, canonical(first.witness), first.cuts, { missingCell: true });
  assert.equal(missing.challenge_sha256, cases[0].proof.challenge_sha256);
  assert.notEqual(missing.solution_sha256, cases[0].proof.solution_sha256);
  assert.equal(missing.state_counts[1], cases[0].proof.state_counts[1] - 1);
  assert.deepEqual(missing_successor, { status: "rejected", stage: "export", exit: 1, receipt_produced: false });
  console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, controls: {
    missing_successor: { ...missing_successor, challenge_sha256: missing.challenge_sha256, solution_sha256: missing.solution_sha256 }
  } }, null, 2));
}
