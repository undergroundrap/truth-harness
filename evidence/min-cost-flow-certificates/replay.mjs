import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseBFlowProblem, prepareBFlowProof } from "../../tools/min-cost-flow-proof.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const { cases } = json("freeze.json");

function caseData(spec) {
  const raw = read("upstream/" + spec.id + ".in");
  assert.equal(hash(raw), spec.sha256);
  const input = parseBFlowProblem(raw);
  assert.equal(input.vertices.length, spec.vertices);
  assert.equal(input.arcs.length, spec.arcs);
  const proposal = json(spec.id + "-candidate.json");
  assert.equal(proposal.id, spec.id);
  const certificate = { query_sha256: spec.sha256, objective: proposal.optimum, flows: proposal.flows, potentials: proposal.potentials };
  return { raw, input, certificate, proposal };
}

function theoremSources() {
  const solution_source = read("../../docs/examples/lean-min-cost-flow/Model.lean").replace(/\r\n/gu, "\n");
  const binding = " := by\n  refine ⟨⟨witness, feasible, exactCost⟩, ?_⟩";
  const index = solution_source.lastIndexOf(binding);
  assert.ok(index > solution_source.indexOf("theorem bflow_certified_optimum"));
  const challenge_source = solution_source.slice(0, index) + " := by\n  sorry\n";
  return { theorem: "bflow_certified_optimum", challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source),
    challenge_source, solution_source };
}

function checkKernel(proof, receipt) {
  assert.equal(receipt.status, "accepted");
  assert.equal(receipt.proof_checker_backed, true);
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(receipt.theorem, proof.theorem);
  assert.equal(receipt.challenge_sha256, proof.challenge_sha256);
  assert.equal(receipt.submitted_source_sha256, proof.solution_sha256);
}

function alterPrice(certificate) {
  return { ...certificate, potentials: [String(BigInt(certificate.potentials[0]) - 1000000000000n), ...certificate.potentials.slice(1)] };
}

const [mode, id, control] = process.argv.slice(2);
if (mode === "--theorem") {
  assert.equal(id, undefined);
  console.log(JSON.stringify(theoremSources()));
} else if (mode !== undefined) {
  const spec = cases.find(entry => entry.id === id);
  assert.ok(spec, "Unknown frozen benchmark");
  const { raw, certificate } = caseData(spec);
  const candidate = control === "--alter-price" ? alterPrice(certificate) : certificate;
  assert.ok(control === undefined || (mode === "--proof" && control === "--alter-price"));
  if (mode === "--certificate") console.log(JSON.stringify(candidate));
  else {
    assert.equal(mode, "--proof");
    console.log(JSON.stringify(prepareBFlowProof(raw, JSON.stringify(candidate))));
  }
} else {
  const metrics = json("admission-metrics.json");
  const shared = theoremSources();
  const theoremReceipt = json("theorem-kernel.json");
  checkKernel(shared, theoremReceipt);
  const records = cases.map(spec => {
    const { raw, input, certificate, proposal } = caseData(spec);
    const { challenge_source, solution_source, ...proof } = prepareBFlowProof(raw, JSON.stringify(certificate));
    const receipt = json(spec.id + "-kernel.json");
    checkKernel(proof, receipt);
    const bytes = metrics.export_bytes[spec.id];
    assert.ok(Number.isInteger(bytes) && bytes > 0 && bytes <= 16 * 1024 * 1024);
    return { id: spec.id, vertices: spec.vertices, arcs: spec.arcs, objective: certificate.objective,
      negative_lower_bounds: input.arcs.filter(arc => arc.lower < 0n).length,
      fixed_arcs: input.arcs.filter(arc => arc.lower === arc.upper).length,
      distinct_arc_endpoint_pairs: new Set(input.arcs.map(arc => arc.source + "/" + arc.target)).size,
      synthesis: proposal.synthesis ?? "smt-primal-dual", cancelled_cycles: proposal.cancelled_cycles ?? 0, proof, receipt,
      source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes: bytes };
  });
  const { raw, certificate } = caseData(cases[0]);
  const wrong = prepareBFlowProof(raw, JSON.stringify(alterPrice(certificate)));
  assert.equal(wrong.challenge_sha256, records[0].proof.challenge_sha256);
  assert.notEqual(wrong.solution_sha256, records[0].proof.solution_sha256);
  assert.deepEqual(metrics.controls.wrong_price, { stage: "export", exit: 1, receipt_produced: false });
  assert.deepEqual(metrics.controls.wide_joint_smt, { status: "timeout", seconds: 30, receipt_produced: false });
  assert.deepEqual(metrics.controls.wide_monolithic_lean, { status: "failed", diagnostic_exit: 137, receipt_produced: false });
  console.log(JSON.stringify({ status: "replayed", cases: records, shared_theorem: theoremReceipt,
    shared_theorem_export_bytes: metrics.shared_theorem_export_bytes,
    controls: { ...metrics.controls, wrong_price: {
      ...metrics.controls.wrong_price, challenge_sha256: wrong.challenge_sha256, solution_sha256: wrong.solution_sha256
    } }
  }, null, 2));
}
