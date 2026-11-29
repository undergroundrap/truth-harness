import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planCapacitatedRouting, replayCapacitatedRouting } from "../../tools/capacitated-routing-handoff.mjs";
import { hash, proofSources, smtSource } from "./model.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const frozenRaw = read("freeze.json");
const freezeSha256 = "08424bc5a09dd9eaa7cf3ebea4e51eec5450bd2bba0058d87a571fe39c0dce21";
assert.equal(hash(frozenRaw), freezeSha256);
const { cases } = JSON.parse(frozenRaw);
const candidates = JSON.parse(read("candidates.json"));

function unitTerminalQuery({ vertex_count, arcs, balances }) {
  assert.ok(arcs.every(([, , lower]) => lower === 0));
  const originalArcs = arcs.map(([from, to, , cap, cost]) => [from, to, String(cap), String(cost)]);
  const sources = [], targets = [], attachments = [], leafParents = [];
  for (const [vertex, balance] of balances.entries()) {
    for (let unit = 0; unit < Math.abs(balance); unit++) {
      const leaf = vertex_count + attachments.length;
      leafParents.push(vertex);
      if (balance > 0) {
        sources.push(leaf);
        attachments.push([leaf, vertex, "1", "0"]);
      } else {
        targets.push(leaf);
        attachments.push([vertex, leaf, "1", "0"]);
      }
    }
  }
  const query = { schema_version: "truth-harness.capacitated-routing-query.v0",
    vertex_count: vertex_count + attachments.length, arcs: [...originalArcs, ...attachments],
    source_vertices: sources, target_vertices: targets, pairing: "interchangeable" };
  return { raw: JSON.stringify(query) + "\n", leafParents };
}

function augmentCertificate(query, flow, potential) {
  return JSON.stringify({ schema_version: "truth-harness.capacitated-routing-certificate.v0",
    query_sha256: hash(query.raw), flows: [...flow.map(String), ...query.leafParents.map(() => "1")],
    potentials: [...potential, ...query.leafParents.map(parent => potential[parent])].map(String) }) + "\n";
}

function checkFeasibleCost({ arcs, balances }, flow) {
  const net = balances.map(() => 0);
  let cost = 0;
  assert.equal(flow.length, arcs.length);
  for (const [i, [from, to, lower, upper, price]] of arcs.entries()) {
    assert.ok(Number.isSafeInteger(flow[i]) && lower <= flow[i] && flow[i] <= upper);
    net[from] += flow[i];
    net[to] -= flow[i];
    cost += price * flow[i];
  }
  assert.deepEqual(net, balances);
  return String(cost);
}

const [mode, id, option] = process.argv.slice(2);
if (mode !== undefined) {
  const problem = cases.find(entry => entry.id === id);
  assert.ok(problem, "Unknown published case");
  const candidate = candidates[id];
  if (mode === "--proof") {
    assert.ok(option === undefined || (option === "--wrong-witness" && problem.expected.suboptimal_flow));
    console.log(JSON.stringify(proofSources(problem, candidate, option ? problem.expected.suboptimal_flow : undefined)));
  } else if (mode === "--smt") {
    assert.ok(option === "solve" || option === "below");
    process.stdout.write(smtSource(problem, option === "below" ? candidate.objective : undefined));
  } else {
    assert.equal(mode, "--query");
    assert.equal(option, undefined);
    process.stdout.write(unitTerminalQuery(problem).raw);
  }
} else {
  const controls = JSON.parse(read("controls.json"));
  assert.deepEqual(controls, { wrong_witness: { stage: "export", exit: 1, receipt_produced: false },
    no_cheaper_flow: { z3: "unsat", cvc5: "unsat" } });
  const scored = cases.map(problem => {
    const { id, source, expected } = problem;
    const candidate = candidates[id];
    const { objective, flow, potential, export_bytes } = candidate;
    assert.equal(checkFeasibleCost(problem, flow), objective);
    const { challenge_source, solution_source, ...proof } = proofSources(problem, candidate);
    const kernel = JSON.parse(read(id + "-kernel.json"));
    assert.equal(kernel.status, "accepted");
    assert.equal(kernel.proof_checker_backed, true);
    assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
    assert.equal(kernel.theorem, proof.theorem);
    assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
    assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
    assert.ok(export_bytes > 0 && export_bytes < 16 * 1024 * 1024);
    const query = unitTerminalQuery(problem);
    const plan = planCapacitatedRouting(query.raw);
    const record = { id, source, original_vertices: problem.vertex_count, original_arcs: problem.arcs.length,
      unit_terminal_leaves: query.leafParents.length, objective, flow, plan_status: plan.status, kernel,
      proof_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes };
    if (expected.dag_route === "inapplicable") {
      assert.equal(plan.status, expected.dag_route);
      assert.equal(plan.error, expected.dag_rejection);
      return { ...record, plan_error: plan.error, no_cheaper_flow: controls.no_cheaper_flow };
    }
    assert.equal(plan.status, "ready");
    assert.equal(objective, expected.objective);
    assert.equal(checkFeasibleCost(problem, expected.suboptimal_flow), expected.suboptimal_objective);
    const certificate = augmentCertificate(query, flow, potential);
    const receipt = replayCapacitatedRouting(query.raw, certificate);
    assert.equal(receipt.status, "replayed");
    assert.equal(receipt.objective, objective);
    assert.equal(receipt.lower_bound, objective);
    const rejected = replayCapacitatedRouting(query.raw, augmentCertificate(query, expected.suboptimal_flow, potential));
    assert.equal(rejected.status, expected.suboptimal_replay);
    assert.equal(rejected.failure.condition, "residual_cost");
    const bad = proofSources(problem, candidate, expected.suboptimal_flow);
    assert.equal(bad.challenge_sha256, proof.challenge_sha256);
    assert.notEqual(bad.solution_sha256, proof.solution_sha256);
    return { ...record, dag_replay: receipt, suboptimal_flow: rejected, wrong_witness: controls.wrong_witness };
  });
  console.log(JSON.stringify({ status: "replayed", frozen_sha256: freezeSha256, cases: scored }, null, 2));
}
