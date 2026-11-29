import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseBFlowProblem, prepareBFlowProof } from "../../tools/min-cost-flow-proof.mjs";
import { fixedLoopProof } from "./fixed-scale.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const base = "../min-cost-flow-certificates/";
const { parent_sha256, stress } = json("freeze.json");

function publicCase(id) {
  const raw = read(base + "upstream/" + id + ".in");
  const candidate = json(base + id + "-candidate.json");
  const certificate = { query_sha256: hash(raw), objective: candidate.optimum, flows: candidate.flows, potentials: candidate.potentials };
  return { raw, certificate };
}

function scaleControl() {
  const { raw: original, certificate: parent } = publicCase("handmade_03");
  assert.equal(parent.query_sha256, parent_sha256);
  const rows = Array.from({ length: stress.added_fixed_self_loops }, (_, i) => ({
    vertex: (37 * i + 5) % stress.vertices,
    flow: i % 7 - 3,
    cost: i % 11 - 5
  }));
  const raw = original.replace(/^82 501\n/u, "82 1000\n") +
    rows.map(({ vertex, flow, cost }) => `${vertex} ${vertex} ${flow} ${flow} ${cost}\n`).join("");
  const query_sha256 = hash(raw);
  const costOffset = rows.reduce((sum, row) => sum + BigInt(row.flow * row.cost), 0n);
  const objective = String(BigInt(parent.objective) + costOffset);
  const certificate = { query_sha256, objective, flows: [...parent.flows, ...rows.map(row => String(row.flow))],
    potentials: parent.potentials };
  assert.equal(query_sha256, "3b9f9c1ea4d56d89fcfa36080b184773e5aa4c49570396ae9b63f63595499ed1");
  assert.equal(String(costOffset), "-1");
  return { raw, certificate };
}

function theoremProof() {
  const model = read("../../docs/examples/lean-min-cost-flow/Model.lean").replace(/\r\n/gu, "\n").trimEnd();
  const balance = read("../../docs/examples/lean-min-cost-flow/Balance.lean").replace(/\r\n/gu, "\n");
  const solution_source = model + "\n\n" + balance;
  const at = solution_source.lastIndexOf(" := by\n  intro index present");
  assert.ok(at > solution_source.indexOf("theorem bflow_net_vector_sound"));
  const challenge_source = solution_source.slice(0, at) + " := by\n  sorry\n";
  return { theorem: "bflow_net_vector_sound", challenge_source, solution_source,
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source) };
}

function bundle(id, baseline = false, withoutPriceCache = false) {
  if (id === "balance-theorem") return theoremProof();
  if (id === "fixed-loop-reduction") return fixedLoopProof(publicCase("handmade_03"), scaleControl());
  const stressCase = id === "fixed-loop-scale";
  const changed = id === "changed-balance";
  const { raw, certificate } = stressCase ? scaleControl() : publicCase(changed ? "example_00" : id);
  if (changed) certificate.flows[4] = "1";
  const proof = prepareBFlowProof(raw, JSON.stringify(certificate), {
    sparseBalances: !baseline, bindInput: id === "example_00", checkedPriceCache: stressCase && !baseline && !withoutPriceCache
  });
  const graph = parseBFlowProblem(raw);
  return { ...proof, vertices: graph.vertices.length, arcs: graph.arcs.length };
}

function kernelEvidence(id, proof) {
  const evidence = json("admission-metrics.json");
  const receipt = json(id + "-kernel.json");
  assert.equal(receipt.status, "accepted");
  assert.equal(receipt.proof_checker_backed, true);
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(receipt.theorem, proof.theorem);
  assert.equal(receipt.challenge_sha256, proof.challenge_sha256);
  assert.equal(receipt.submitted_source_sha256, proof.solution_sha256);
  const { solution_source, challenge_source, ...prepared } = proof;
  const export_bytes = evidence.export_bytes[id];
  assert.ok(Number.isInteger(export_bytes) && export_bytes > 0 && export_bytes <= 16 * 1024 * 1024);
  return { prepared, receipt, export_bytes, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] };
}

const [mode, id, option] = process.argv.slice(2);
if (mode !== undefined) {
  assert.equal(mode, "--proof");
  assert.ok(option === undefined || (option === "--baseline" && ["handmade_03", "fixed-loop-scale"].includes(id)) ||
    (option === "--without-price-cache" && id === "fixed-loop-scale"));
  console.log(JSON.stringify(bundle(id, option === "--baseline", option === "--without-price-cache")));
} else {
  const evidence = json("admission-metrics.json");
  const parent = bundle("handmade_03");
  const primary = kernelEvidence("handmade_03", parent);
  const old = json(base + "scored.json").cases.find(entry => entry.id === "handmade_03");
  assert.equal(primary.prepared.objective, old.objective);
  assert.equal(primary.prepared.query_sha256, old.proof.query_sha256);
  const changed = bundle("changed-balance");
  const original = publicCase("example_00");
  const correct = prepareBFlowProof(original.raw, JSON.stringify(original.certificate), { sparseBalances: true, checkedPriceCache: false });
  assert.equal(changed.challenge_sha256, correct.challenge_sha256);
  assert.notEqual(changed.solution_sha256, correct.solution_sha256);
  assert.deepEqual(evidence.changed_balance, { stage: "export", exit: 1, receipt_produced: false });
  const control = bundle("fixed-loop-scale");
  assert.equal(control.objective, "-6684940");
  assert.equal(control.arcs, 1000);
  const scale = kernelEvidence("fixed-loop-scale", control);
  const withoutCache = bundle("fixed-loop-scale", false, true);
  assert.equal(control.query_sha256, withoutCache.query_sha256);
  assert.equal(control.objective, withoutCache.objective);
  assert.deepEqual(evidence.stress_runs.slice(0, 2).map(run => [run.status, run.receipt_produced]),
    [["timeout", false], ["timeout", false]]);
  assert.equal(evidence.stress_runs.at(-1).status, "accepted");
  const baselineProof = bundle("fixed-loop-scale", true);
  assert.equal(baselineProof.query_sha256, control.query_sha256);
  assert.equal(baselineProof.objective, control.objective);
  assert.equal(baselineProof.solution_sha256, evidence.baseline.solution_sha256);
  assert.equal(evidence.baseline.status, "timeout");
  assert.equal(evidence.baseline.receipt_produced, false);
  console.log(JSON.stringify({ status: "replayed", cases: [
    { id: "handmade_03", ...primary, conservation: {
      old_arc_inspections: parent.vertices * parent.arcs, checked_endpoint_updates: 2 * parent.arcs,
      balance_checkpoints: Math.ceil(parent.arcs / 16)
    }, old_export_bytes: old.export_bytes },
    { id: "example_00", ...kernelEvidence("example_00", bundle("example_00")) },
    { id: "fixed-loop-scale", ...scale, vertices: control.vertices, arcs: control.arcs,
      old_arc_inspections: control.vertices * control.arcs, checked_endpoint_updates: 2 * control.arcs,
      runs: evidence.stress_runs, timed_out_solution_sha256: withoutCache.solution_sha256,
      baseline: evidence.baseline,
      fixed_loop_reduction: kernelEvidence("fixed-loop-reduction", bundle("fixed-loop-reduction")) }
  ], theorem: kernelEvidence("balance-theorem", theoremProof()), controls: {
    changed_balance: { ...evidence.changed_balance, challenge_sha256: changed.challenge_sha256,
      solution_sha256: changed.solution_sha256 }
  } }, null, 2));
}
