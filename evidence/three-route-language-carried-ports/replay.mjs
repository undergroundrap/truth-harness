import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { frozenInput } from "../three-route-language-multiple-crossings/fixtures.mjs";
import { prepareBranchedOptimum } from "../three-route-language-sparse-crossings/prepare-proof.mjs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteMultiSeries } from "../../tools/three-route-language-multi-series.mjs";
import { inspectRegularWireOptimumInputs } from "../../tools/three-route-language-optimum.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const suite_sha256 = hash(read("suite.json"));
const controls_sha256 = hash(read("transit-controls.json"));
assert.equal(suite_sha256, "f904e23d1fd7f15328befbcb75c319f8128a7f0f67d2ae881ee4605bff91d588");
assert.equal(controls_sha256, "fd0ec8d63b00cdc07f9fe69f1ca5dc02c4ee22eaade0bc910d1f73f31779370e");
const suite = json("suite.json");
const controls = json("transit-controls.json");
const width = 13;
const local = [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]];

function carriedCase(spec) {
  const original = frozenInput(spec);
  const { cuts } = original;
  const query = { ...original.query,
    edges: [...original.query.edges, [...spec.shortcut, suite.shortcut_fee, 1, suite.shortcut_letter]] };
  const raw = canonical(query);
  const uses = [spec.lane_zero_uses, spec.lane_one_uses, []];
  const paths = local.map((route, lane) => Array.from({ length: spec.blocks }, (_, block) => {
    if (lane === 0 && block === spec.shortcut_cut + 1) return [];
    const carried = lane === 0 && block === spec.shortcut_cut + 2;
    const via = carried || uses[lane].includes(block - 1) ? [width * block] : [];
    return [...via, ...route.map(vertex => width * block + vertex + 1)];
  }).flat());
  const witness = { schema_version: "truth-harness.three-route-language-witness.v0",
    query_sha256: hash(raw), cost: spec.optimum, paths };
  const falseWitness = structuredClone(witness);
  falseWitness.cost = spec.bad_capacity_claim;
  const gate = spec.shortcut[1];
  falseWitness.paths[1].splice(falseWitness.paths[1].indexOf(gate + 2), 0, gate);
  return { query, raw, cuts, witness, falseWitness, original };
}

function compare(raw, cuts, optimum, optimal_count) {
  const direct = replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost: optimum });
  const carried = replayThreeRouteMultiSeries(raw, { cuts, atMost: optimum, allowSkips: true });
  assert.equal(direct.status, "accepted");
  assert.equal(carried.status, "accepted");
  assert.equal(carried.suffix_floor, optimum);
  assert.deepEqual(carried.certificate, direct.certificate);
  assert.deepEqual(carried.certificate.disjoint, [[optimum, optimal_count]]);
  assert.ok(carried.work.carried_port_contexts > 0);
  return { direct, carried };
}

const args = process.argv.slice(2);
if (args.length > 0) {
  const [command, id, control] = args;
  assert.ok(args.length === 2 || (command === "--proof" && args.length === 3 && control === "--missing-carried-port"));
  const selected = suite.cases.find(spec => spec.id === id);
  assert.ok(selected, "unknown frozen case ID");
  const { query, raw, witness, cuts } = carriedCase(selected);
  if (command === "--proof") console.log(JSON.stringify(prepareBranchedOptimum(raw, canonical(witness), cuts,
    { allowSkips: true, missingCell: Boolean(control) })));
  else {
    assert.equal(command, "--input");
    console.log(JSON.stringify({ query, witness, cuts }));
  }
} else {
  const { export_bytes, missing_carried_port } = json("admission-metrics.json");
  const cases = suite.cases.map((spec, index) => {
    const { id, optimum, optimal_count, expected_vertices } = spec;
    const { query, raw, cuts, witness, falseWitness, original } = carriedCase(spec);
    assert.equal(query.vertex_count, expected_vertices);
    const { direct, carried } = compare(raw, cuts, optimum, optimal_count);
    assert.deepEqual(carried.spanning_arcs, [spec.shortcut]);
    const old = replayThreeRouteMultiSeries(raw, { cuts, atMost: optimum });
    assert.deepEqual(old.failure, { condition: suite.controls.reject_without_crossing_support, arc: spec.shortcut });
    const fallback = replayThreeRouteLanguage(original.raw, undefined, { disjointOnly: true, atMost: spec.no_shortcut_optimum });
    assert.equal(fallback.objective, spec.no_shortcut_optimum);
    const falseClaim = inspectRegularWireOptimumInputs(raw, canonical(falseWitness)).failure;
    assert.deepEqual(falseClaim, { condition: suite.controls.shared_future_vertex, lane: 1, vertex: spec.shortcut[1] });
    const below = replayThreeRouteMultiSeries(raw, { cuts, atMost: String(BigInt(optimum) - 1n), allowSkips: true });
    assert.equal(below.lower_bound, optimum);
    assert.equal(below.work.coefficients, 0);
    const { challenge_source, solution_source, ...proof } = prepareBranchedOptimum(raw, canonical(witness), cuts, { allowSkips: true });
    const kernel = json("kernel-" + expected_vertices + ".json");
    assert.equal(kernel.status, "accepted");
    assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
    assert.equal(kernel.theorem, proof.theorem);
    assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
    assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
    assert.ok(Number.isInteger(export_bytes[index]) && export_bytes[index] <= 16 * 1024 * 1024);
    return { id, vertices: expected_vertices, optimum, optimal_count, query_sha256: hash(raw), witness_sha256: hash(canonical(witness)),
      direct_work: direct.work, carried, old: old.failure, no_shortcut: fallback.objective,
      false_claim: { alleged: falseWitness.cost, failure: falseClaim }, lower_cutoff: below.lower_bound,
      proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes: export_bytes[index] };
  });
  const first = carriedCase(suite.cases[0]);
  const bad = prepareBranchedOptimum(first.raw, canonical(first.witness), first.cuts, { allowSkips: true, missingCell: true });
  assert.equal(bad.challenge_sha256, cases[0].proof.challenge_sha256);
  assert.notEqual(bad.solution_sha256, cases[0].proof.solution_sha256);
  assert.equal(bad.state_counts[2], cases[0].proof.state_counts[2] - 1);
  assert.deepEqual(missing_carried_port, { status: "rejected", stage: "export", exit: 1, receipt_produced: false });
  const extra = controls.cases.map(spec => {
    const edges = [...first.query.edges, [controls.second_shortcut_origin, spec.second_destination,
      controls.second_shortcut_fee, 2, controls.second_shortcut_letter]];
    const { carried } = compare(canonical({ ...first.query, edges }), first.cuts, spec.optimum, spec.optimal_count);
    return { id: spec.id, optimum: carried.objective, optimal_count: carried.optimal_count, certificate_sha256: carried.certificate_sha256 };
  });
  const all = controls.all_lanes_in_transit;
  const emptyBlock = { schema_version: "truth-harness.three-route-language-spectrum.v0",
    vertex_count: all.vertex_count, sources: all.sources, targets: all.targets, alphabet: ["a"],
    automata: [0, 1, 2].map(() => ({ initial: 0, accepting: [0], transitions: [[0]] })), edges: all.arcs };
  const { carried } = compare(canonical(emptyBlock), all.cuts, all.optimum, all.optimal_count);
  assert.deepEqual(carried.separators[1].owned_crossings, [0, 0, 0]);
  console.log(JSON.stringify({ status: "replayed", suite_sha256, controls_sha256, cases, controls: {
    missing_carried_port: { ...missing_carried_port, challenge_sha256: bad.challenge_sha256, solution_sha256: bad.solution_sha256 },
    two_shortcuts: extra, all_lanes_in_transit: { optimum: carried.objective, count: carried.optimal_count,
      certificate_sha256: carried.certificate_sha256 } } }, null, 2));
}
