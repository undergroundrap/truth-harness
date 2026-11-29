import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { prepareBFlowProof } from "../../tools/min-cost-flow-proof.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const { cases } = json("cases.json");
const optimality = "../min-cost-flow-certificates/";
const infeasibility = "../min-cost-flow-cuts/";

function bundle(spec) {
  const cut = Object.hasOwn(spec, "cut_gap");
  const raw = read((cut ? infeasibility : optimality + "upstream/") + spec.id + ".in");
  assert.equal(hash(raw), spec.sha256);
  assert.equal(Buffer.byteLength(raw), spec.bytes);
  let certificate;
  if (cut) {
    const frozen = json(infeasibility + "freeze.json").cases.find(entry => entry.id === spec.id);
    certificate = { query_sha256: spec.sha256, cut: frozen.cut, direction: frozen.direction };
  } else {
    const candidate = json(optimality + spec.id + "-candidate.json");
    certificate = { query_sha256: spec.sha256, objective: candidate.optimum,
      flows: candidate.flows, potentials: candidate.potentials };
  }
  const proof = prepareBFlowProof(raw, JSON.stringify(certificate), { bindInput: true });
  assert.equal(proof.query_sha256, spec.sha256);
  assert.equal(proof.canonical_input_bound, true);
  assert.equal(cut ? proof.cut_gap : proof.objective, cut ? spec.cut_gap : spec.objective);
  return proof;
}

function tampered(proof) {
  const original = JSON.stringify("3 5\n");
  const altered = JSON.stringify("3 4\n");
  assert.equal(proof.solution_source.split(original).length, 2);
  const solution_source = proof.solution_source.replace(original, altered);
  return { ...proof, solution_source, solution_sha256: hash(solution_source) };
}

const args = process.argv.slice(2);
if (args.length) {
  const [mode, id, control] = args;
  assert.equal(mode, "--proof");
  const spec = cases.find(entry => entry.id === id);
  assert.ok(spec, "Unknown input binding case");
  const proof = bundle(spec);
  assert.ok(control === undefined || (control === "--changed-header" && id === "example_00"));
  console.log(JSON.stringify(control ? tampered(proof) : proof));
} else {
  const records = cases.map(spec => {
    const { challenge_source, solution_source, ...prepared } = bundle(spec);
    const kernel = json(spec.id + "-kernel.json");
    assert.equal(kernel.status, "accepted");
    assert.equal(kernel.proof_checker_backed, true);
    assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
    assert.equal(kernel.theorem, prepared.theorem);
    assert.equal(kernel.challenge_sha256, prepared.challenge_sha256);
    assert.equal(kernel.submitted_source_sha256, prepared.solution_sha256);
    assert.ok(Number.isInteger(spec.export_bytes) && spec.export_bytes > 0 && spec.export_bytes <= 16 * 1024 * 1024);
    return { ...spec, prepared, kernel,
      source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] };
  });
  const control = json("changed-header.json");
  const changed = tampered(bundle(cases[0]));
  assert.equal(changed.challenge_sha256, records[0].prepared.challenge_sha256);
  assert.notEqual(changed.solution_sha256, records[0].prepared.solution_sha256);
  assert.deepEqual(control, { stage: "export", exit: 1, receipt_produced: false });
  console.log(JSON.stringify({ status: "replayed", cases: records, controls: {
    changed_header: { ...control, challenge_sha256: changed.challenge_sha256, solution_sha256: changed.solution_sha256 }
  } }, null, 2));
}
