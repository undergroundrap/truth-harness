import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { carriedCase, suite, suite_sha256 } from "../three-route-language-carried-ports/fixtures.mjs";
import { auditCarriedPorts } from "../three-route-language-carried-ports/audit.mjs";
import { prepareBranchedOptimum } from "../three-route-language-sparse-crossings/prepare-proof.mjs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const support = ["rw_threshold_split_unique", "rw_canonical_route_values_unique",
  "rw_all_states_accept_equivalent", "rw_concatenate_across_cut"];

function identitySources(theorem) {
  assert.ok(support.includes(theorem));
  const models = "../../docs/examples/lean-three-route-wire/";
  const load = file => read(models + file).replace(/\r\n/gu, "\n");
  const base = ["Model.lean", "Regular.lean", "RegularSeries.lean", "RegularMinPlus.lean", "RegularGraph.lean"]
    .map((file, index) => index ? load(file).trimEnd().replace(/^import Std\n+/u, "") : load(file).trimEnd()).join("\n\n");
  const solution_source = base + "\n\n" + ["RegularMulti.lean", "RegularSparse.lean", "RegularTransit.lean", "RegularIdentity.lean"]
    .map(load).join("\n\n");
  const start = solution_source.indexOf("theorem " + theorem + " ");
  const body = solution_source.indexOf(" := by", start);
  assert.ok(start >= 0 && body > start);
  const challenge_source = solution_source.slice(0, body) + " := by\n  sorry\n";
  return { theorem, challenge_source, solution_source,
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source) };
}

function verifyIdentity(proof, kernel) {
  assert.equal(kernel.status, "accepted");
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.theorem, proof.theorem);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
}

function countSources(spec, { corruptCount = false, physicalUpper = false } = {}) {
  const { raw, witness, cuts } = carriedCase(spec);
  return prepareBranchedOptimum(raw, canonical(witness), cuts,
    { allowSkips: true, expectedCount: spec.optimal_count, corruptCount, physicalUpper });
}

const args = process.argv.slice(2);
if (args.length > 0) {
  const [flag, id, control] = args;
  assert.ok(args.length === 2 || (flag === "--proof" && args.length === 3 && control === "--wrong-count"));
  if (flag === "--identity") console.log(JSON.stringify(identitySources(id)));
  else {
    assert.ok(flag === "--proof" || flag === "--physical-upper");
    const selected = suite.cases.find(spec => spec.id === id);
    assert.ok(selected, "unknown frozen case ID");
    console.log(JSON.stringify(countSources(selected, { corruptCount: Boolean(control), physicalUpper: flag === "--physical-upper" })));
  }
} else {
  const { export_bytes, physical_upper_export_bytes, corrupted_count } = json("admission-metrics.json");
  const cases = suite.cases.map((spec, index) => {
    const { id, optimum, optimal_count, expected_vertices } = spec;
    const { challenge_source, solution_source, ...counted } = countSources(spec);
    const kernel = json("kernel-" + expected_vertices + ".json");
    verifyIdentity(counted, kernel);
    assert.equal(counted.count, optimal_count);
    const { raw } = carriedCase(spec);
    const direct = replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost: optimum });
    assert.equal(direct.status, "accepted");
    assert.deepEqual(direct.certificate.disjoint, [[optimum, optimal_count]]);
    const optimumReceipt = JSON.parse(read("../three-route-language-carried-ports/kernel-" + expected_vertices + ".json"));
    assert.equal(optimumReceipt.status, "accepted");
    assert.ok(Number.isInteger(export_bytes[index]) && export_bytes[index] > 0 && export_bytes[index] <= 16 * 1024 * 1024);
    const { challenge_source: upperChallenge, solution_source: upperSolution, ...upper } = countSources(spec, { physicalUpper: true });
    const upperKernel = json("physical-upper-" + expected_vertices + "-kernel.json");
    verifyIdentity(upper, upperKernel);
    const upperBytes = physical_upper_export_bytes[index];
    assert.ok(Number.isInteger(upperBytes) && upperBytes > 0 && upperBytes <= 16 * 1024 * 1024);
    return { id, vertices: expected_vertices, optimum, transition_histories: optimal_count,
      independent_physical_route_count: direct.optimal_count, direct_certificate_sha256: direct.certificate_sha256,
      counted, kernel, canonical_optimum_proof_sha256: optimumReceipt.submitted_source_sha256,
      physical_upper: { ...upper, kernel: upperKernel, source_bytes: [Buffer.byteLength(upperChallenge), Buffer.byteLength(upperSolution)],
        export_bytes: upperBytes },
      source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes: export_bytes[index] };
  });
  const identities = support.map(theorem => {
    const proof = identitySources(theorem);
    const kernel = json(theorem + "-kernel.json");
    verifyIdentity(proof, kernel);
    return kernel;
  });
  const bad = countSources(suite.cases[0], { corruptCount: true });
  assert.equal(bad.challenge_sha256, cases[0].counted.challenge_sha256);
  assert.notEqual(bad.solution_sha256, cases[0].counted.solution_sha256);
  assert.deepEqual(corrupted_count, { status: "rejected", stage: "export", exit: 1, receipt_produced: false });
  const audit = auditCarriedPorts();
  assert.deepEqual(audit, { graphs: 160, spanningInputs: 160, comparisons: 480, empty_cutoffs: 431, nonempty: 49 });
  console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, identities, audit, controls: {
    corrupted_count: { ...corrupted_count, challenge_sha256: bad.challenge_sha256, solution_sha256: bad.solution_sha256 }
  } }, null, 2));
}
