import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteLanguageSeries } from "../../tools/three-route-language-series.mjs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { prepareThreeRouteLanguageOptimum } from "../../tools/three-route-language-optimum.mjs";
import { cyclicParityBlocks } from "../three-route-language-series/parity-blocks.mjs";
import { prepareResidueTable } from "./prepare-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const suite_sha256 = hash(read("suite.json"));
const prediction_sha256 = hash(read("bridge-prediction.json"));
assert.equal(suite_sha256, "5bcc4e336535dd986cd69e146b977d363786c2dcfa2498fcf3147c3442c8d9b6");
assert.equal(prediction_sha256, "8c0449cd46b44de289e828ebedb746877f68df211685920c0df35024cd5d7798");
const { id, block_count, second_lane_fallback_surcharges: surcharges, expected } = json("suite.json");
const prediction = json("bridge-prediction.json");
const seed = json("../three-route-price-discovery/query.json");
const language = json("../three-route-language/query.json");
const bridge_costs = json("../three-route-series/suite.json").bridge_costs;
const query = cyclicParityBlocks(seed, block_count, bridge_costs, language);
const width = seed.vertex_count;
query.edges = query.edges.map(([u, v, cost, mask, label]) => u % width === seed.sources[1] &&
  v % width === seed.targets[1] && label === "a" ?
  [u, v, String(BigInt(cost) + BigInt(surcharges[Math.floor(u / width)])), mask, label] : [u, v, cost, mask, label]);
assert.equal(query.vertex_count, expected.vertex_count);
const raw = read("query.json"), changed = read("bridge-query.json");
assert.equal(raw, canonical(query));
const [from, to, label] = prediction.edit;
assert.equal(changed, canonical({ ...query, edges: query.edges.map(arc => arc[0] === from && arc[1] === to ?
  [...arc.slice(0, 4), label] : arc) }));
const configurations = [
  { raw, id, prefix: "", bridge_state: [0, 0, 0], optimum: expected.optimum, atMost: expected.optimal_cutoff,
    caps: [expected.optimal_cutoff, expected.infeasible_cutoff], terms: [[expected.optimum, expected.optimal_count]] },
  { raw: changed, id: prediction.id, prefix: "bridge-", bridge_state: [1, 0, 0], optimum: "-14",
    atMost: prediction.expected.at_most, caps: [prediction.expected.at_most, "-15"], terms: [["-14", "256"], ["0", "256"]] }
];
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("../three-route-language-series/oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify(configurations.map(({ bridge_state, atMost }) =>
    ({ seed, block_count, bridge_costs, bridge_state, second_lane_fallback_surcharges: surcharges, at_most: atMost })))
}));
const formal = read("../../docs/examples/lean-three-route-wire/RegularMinPlus.lean");
const local = {
  "10": [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]],
  "01": [[0, 3, 5, 9], [1, 10], [2, 6, 7, 11]],
  "11": [[0, 9], [1, 10], [2, 5, 8, 11]]
};
function witness(queryRaw, optimum, patterns) {
  const query_sha256 = hash(queryRaw);
  const paths = [0, 1, 2].map(lane => patterns.flatMap((pattern, stage) =>
    local[pattern][lane].map(vertex => width * stage + vertex)));
  const packet = { schema_version: "truth-harness.three-route-language-witness.v0", query_sha256, cost: optimum, paths };
  const prepared = prepareThreeRouteLanguageOptimum(queryRaw, canonical(packet),
    canonical({ schema_version: "truth-harness.three-route-language-prices.v0", query_sha256, prices: [] }));
  assert.equal(prepared.status, "bounded");
  assert.equal(prepared.upper_bound, optimum);
  return packet;
}
function summary({ certificate, residue_table, ...report }) {
  return { ...report, certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) };
}
const cases = configurations.map(({ raw, id, prefix, optimum, caps, terms, bridge_state }, index) => {
  assert.deepEqual(oracle[index].disjoint, terms);
  const table = json(prefix + "table.json");
  const experiments = caps.map((atMost, boundary) => {
    const scalar = replayThreeRouteLanguageSeries(raw, { atMost });
    const guided = replayThreeRouteLanguageSeries(raw, { atMost, residueBound: true, includeResidueTable: true });
    assert.equal(scalar.status, "accepted");
    assert.equal(guided.status, "accepted");
    assert.deepEqual(guided.initial_after_bridges, bridge_state);
    assert.equal(guided.unconditioned_floor, expected.price_unconditioned_floor);
    assert.equal(guided.residue_bound.lower_bound, optimum);
    assert.equal(guided.work.block_runs, expected.unique_local_replays);
    assert.deepEqual(scalar.certificate, guided.certificate);
    assert.deepEqual(guided.residue_table, table);
    const frontier = replayThreeRouteLanguage(raw, canonical(guided.certificate), { disjointOnly: true });
    assert.equal(frontier.status, "accepted");
    if (boundary === 0) assert.deepEqual(guided.certificate.disjoint, terms);
    else {
      assert.equal(guided.lower_bound, optimum);
      assert.equal(guided.work.convolution_updates, 0);
    }
    return { atMost, scalar: summary(scalar), guided: summary(guided), frontier: summary(frontier) };
  });
  assert.ok(experiments[0].guided.work.convolution_updates < experiments[0].scalar.work.convolution_updates);
  const { challenge_source, solution_source, ...proof } = prepareResidueTable(table, optimum, formal);
  const kernel = json(prefix + "kernel-receipt.json");
  assert.equal(kernel.status, "accepted");
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
  const termsAtCeiling = terms.reduce((sum, [, count]) => sum + BigInt(count), 0n).toString();
  return { id, optimum, terms, terms_at_ceiling: termsAtCeiling, experiments, table_sha256: hash(read(prefix + "table.json")),
    proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)],
    witness: witness(raw, optimum, prefix ? Array(block_count).fill("10") : ["01", "01", "11", "10", "10", "10", "10", "10"]) };
});
assert.ok(BigInt(cases[1].optimum) < BigInt(prediction.expected.optimum));
const corrupted = json("corrupted-table-control.json");
assert.deepEqual(corrupted, { status: "rejected", edit: "root_value_1_to_0", reason: "export_exit_1", receipt_produced: false });
console.log(JSON.stringify({ status: "replayed", suite_sha256, prediction_sha256, cases,
  controls: { corrupted_table: corrupted, bridge_prediction: { status: "refuted", claimed: prediction.expected.optimum,
    observed: cases[1].optimum, valid_fallback_count: 8 } } }, null, 2));
