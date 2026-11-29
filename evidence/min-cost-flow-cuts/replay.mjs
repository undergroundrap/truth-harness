import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkAssignmentCertificate } from "../../tools/assignment-certificate.mjs";
import { parseBFlowProblem, prepareBFlowProof } from "../../tools/min-cost-flow-proof.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const freezeRaw = read("freeze.json");
const freeze_sha256 = "3f5456272f39e29b98411871f1ec968ca8a26fc144629812de0581350bdd509b";
assert.equal(hash(freezeRaw), freeze_sha256);
const { cases } = JSON.parse(freezeRaw);
const synthetic = cases.find(spec => spec.id === "signed-lower-cut");

function readCase(spec) {
  const raw = spec === synthetic ? read(spec.id + ".in") : read("../min-cost-flow-certificates/upstream/" + spec.id + ".in");
  assert.equal(hash(raw), spec.sha256);
  return raw;
}

function cutProof(raw, cut, direction) {
  return prepareBFlowProof(raw, JSON.stringify({ query_sha256: hash(raw), cut, direction }));
}

function theoremProof() {
  const model = read("../../docs/examples/lean-min-cost-flow/Model.lean").replace(/\r\n/gu, "\n").trimEnd();
  const extra = read("../../docs/examples/lean-min-cost-flow/Cut.lean").replace(/\r\n/gu, "\n");
  const solution_source = model + "\n\n" + extra;
  const index = solution_source.lastIndexOf(" := by\n  intro existsFlow");
  assert.ok(index > solution_source.indexOf("theorem bflow_infeasible_from_floor"));
  const challenge_source = solution_source.slice(0, index) + " := by\n  sorry\n";
  return { theorem: "bflow_infeasible_from_floor", challenge_sha256: hash(challenge_source),
    solution_sha256: hash(solution_source), challenge_source, solution_source };
}

function editInput() {
  const original = readCase(synthetic);
  const { vertices } = parseBFlowProblem(original);
  const { arc_index, upper } = synthetic.feasible_edit;
  const rows = original.trimEnd().split("\n");
  const offset = 1 + vertices.length + arc_index;
  const tokens = rows[offset].split(" ");
  tokens[3] = upper;
  rows[offset] = tokens.join(" ");
  return rows.join("\n") + "\n";
}

function hallBridge() {
  const expected = json("hall-bridge.json");
  const problemRaw = read("../../fixtures/assignments/hall_problem.json");
  const certificateRaw = read("../../fixtures/assignments/hall_certificate.json");
  const assignment = checkAssignmentCertificate(problemRaw, certificateRaw);
  assert.equal(assignment.status, "accepted");
  assert.equal(assignment.conclusion, "infeasible");
  assert.equal(assignment.problem_sha256, expected.problem_sha256);
  assert.equal(assignment.certificate_sha256, expected.certificate_sha256);
  assert.deepEqual(assignment.witness.rows, expected.expected_rows);
  assert.deepEqual(assignment.witness.neighbor_columns, expected.expected_neighbors);
  assert.equal(assignment.witness.deficiency, expected.expected_deficiency);
  const { size, edges } = JSON.parse(problemRaw);
  const raw = [
    `${2 * size} ${edges.length}`,
    ...Array(size).fill("1"), ...Array(size).fill("-1"),
    ...edges.map(([row, column, cost]) => `${row} ${size + column} 0 1 ${cost}`)
  ].join("\n") + "\n";
  const cut = [...assignment.witness.rows, ...assignment.witness.neighbor_columns.map(column => size + column)];
  assert.deepEqual(cut, expected.expected_flow_cut);
  const proof = cutProof(raw, cut, "upper");
  assert.equal(proof.cut_gap, String(assignment.witness.deficiency));
  return { assignment, cut, proof };
}

function bundle(id) {
  if (id === "cut-theorem") return theoremProof();
  const spec = cases.find(entry => entry.id === id);
  if (spec) return cutProof(readCase(spec), spec.cut, spec.direction);
  if (id === "signed-lower-opposite") return cutProof(readCase(synthetic), synthetic.alternate_cut, synthetic.alternate_direction);
  if (id === "signed-lower-bad-cut") return cutProof(readCase(synthetic), synthetic.bad_cut, synthetic.direction);
  if (id === "signed-lower-edited-cut") return cutProof(editInput(), synthetic.cut, synthetic.direction);
  if (id === "signed-lower-edited-optimum") {
    const raw = editInput();
    return prepareBFlowProof(raw, JSON.stringify({ query_sha256: hash(raw), objective: "13",
      flows: synthetic.feasible_edit.flow, potentials: ["0", "-2", "4", "4"] }));
  }
  assert.equal(id, "assignment-hall-bridge", "unknown proof case");
  return hallBridge().proof;
}

function bindReceipt(id, proof, metrics) {
  const kernel = json(id + "-kernel.json");
  assert.equal(kernel.status, "accepted");
  assert.equal(kernel.proof_checker_backed, true);
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.theorem, proof.theorem);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
  const export_bytes = metrics.export_bytes[id];
  assert.ok(Number.isInteger(export_bytes) && export_bytes > 0 && export_bytes <= 16 * 1024 * 1024);
  const { challenge_source, solution_source, ...prepared } = proof;
  return { prepared, kernel, export_bytes, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] };
}

const [mode, id] = process.argv.slice(2);
if (mode !== undefined) {
  assert.equal(mode, "--proof");
  console.log(JSON.stringify(bundle(id)));
} else {
  const metrics = json("admission-metrics.json");
  const records = cases.map(spec => {
    const proof = bundle(spec.id);
    assert.equal(proof.cut_gap, spec.expected_gap);
    return { id: spec.id, cut: spec.cut, direction: spec.direction, gap: proof.cut_gap, ...bindReceipt(spec.id, proof, metrics) };
  });
  const [local] = records.filter(record => record.id === synthetic.id);
  const alternate = bundle("signed-lower-opposite");
  assert.equal(alternate.challenge_sha256, local.prepared.challenge_sha256);
  assert.equal(alternate.cut_gap, local.gap);
  const raw = readCase(synthetic);
  const singleton_violations = parseBFlowProblem(raw).vertices.flatMap(v => ["upper", "lower"]
    .map(direction => BigInt(cutProof(raw, [v], direction).cut_gap))).filter(gap => gap > 0n).length;
  assert.equal(singleton_violations, synthetic.expected_singleton_violations);
  const wrong = bundle("signed-lower-bad-cut");
  const edited = bundle("signed-lower-edited-cut");
  assert.equal(wrong.challenge_sha256, local.prepared.challenge_sha256);
  assert.equal(wrong.cut_gap, "-3");
  assert.equal(edited.cut_gap, "0");
  const editedOptimum = bundle("signed-lower-edited-optimum");
  assert.equal(editedOptimum.query_sha256, edited.query_sha256);
  assert.equal(editedOptimum.objective, "13");
  const refusal = { stage: "export", exit: 1, receipt_produced: false };
  assert.deepEqual(metrics.rejected, { nonviolating_cut: refusal, feasible_edit_cut: refusal });
  const bridge = hallBridge();
  console.log(JSON.stringify({ status: "replayed", freeze_sha256,
    published: records.filter(record => record.id !== synthetic.id), in_house: [local],
    theorem: bindReceipt("cut-theorem", theoremProof(), metrics),
    controls: {
      alternate_direction: bindReceipt("signed-lower-opposite", alternate, metrics), singleton_violations,
      nonviolating_cut: { ...refusal, gap: wrong.cut_gap, solution_sha256: wrong.solution_sha256 },
      feasible_edit_cut: { ...refusal, gap: edited.cut_gap, query_sha256: edited.query_sha256 },
      feasible_edit_optimum: bindReceipt("signed-lower-edited-optimum", editedOptimum, metrics),
      assignment_hall_bridge: { assignment: bridge.assignment, cut: bridge.cut, gap: bridge.proof.cut_gap,
        ...bindReceipt("assignment-hall-bridge", bridge.proof, metrics) }
    } }, null, 2));
}
