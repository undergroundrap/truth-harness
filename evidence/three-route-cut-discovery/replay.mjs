import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { discoverThreeRouteCut } from "../../tools/three-route-cut-discovery.mjs";
import { prepareThreeRouteCutOptimum } from "../../tools/three-route-cut-optimum.mjs";
import { replayThreeRoutePriceMixture } from "../../tools/three-route-price-ceiling.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { replayThreeRouteWitness } from "../../tools/three-route-witness.mjs";
import { liftParityToInteriorCut, liftRelaxedFamilies } from "../three-route-cut-optimum/later-graph.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "eee22651251815cbce77cf9760acfffd62b29e85717199fc0eeb870445e26559");
const frozen = json("suite.json"), { expected } = frozen;
const prior = "../three-route-price-discovery/";
const query = liftParityToInteriorCut(json(prior + "query.json"), frozen.pay_and_refund, frozen.prefix_vertices_per_chain);
const queryRaw = read("query.json"), witnessRaw = read("witness.json"), mixtureRaw = read("mixture.json");
assert.equal(queryRaw, canonical(query));
assert.equal(query.vertex_count, expected.vertex_count);

const exact = replayThreeRouteSpectrum(queryRaw);
assert.equal(exact.status, "accepted");
assert.equal(exact.objective, expected.optimum);
assert.equal(exact.triple_count, expected.feasible_count);
const independent = exact.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n);
assert.equal(String(independent), expected.independent_count);
const reference = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
], { encoding: "utf8", input: JSON.stringify([{ query, cutoffs: [], enumerate_paths: true }]) }))[0];
for (const field of ["independent", "first_collision", "disjoint"]) {
  assert.deepEqual(exact.certificate[field], reference.full[field]);
  assert.deepEqual(exact.certificate[field], reference.exhaustive[field]);
}
assert.equal(replayThreeRouteWitness(queryRaw, witnessRaw).upper_bound, expected.optimum);
const originalMixture = json(prior + "mixture.json");
const families = [3, 4].flatMap(origin => liftRelaxedFamilies(originalMixture.families, origin,
  frozen.prefix_vertices_per_chain));
assert.equal(mixtureRaw, canonical({ ...originalMixture, query_sha256: exact.query_sha256, families }));
const ceiling = replayThreeRoutePriceMixture(queryRaw, mixtureRaw);
assert.equal(ceiling.status, "accepted");
assert.equal(ceiling.integer_price_ceiling, expected.price_ceiling);

const maxSolverQueries = frozen.solver_query_budget;
const blind = discoverThreeRouteCut(queryRaw, witnessRaw, { maxSolverQueries });
const guided = discoverThreeRouteCut(queryRaw, witnessRaw, { mixtureRaw, maxSolverQueries });
assert.equal(blind.status, expected.blind_status);
assert.equal(blind.reason, "solver_query_budget");
assert.equal(blind.lower_bound, expected.price_ceiling);
assert.equal(blind.upper_bound, expected.optimum);
assert.equal(guided.status, expected.guided_status);
assert.equal(guided.selected_cut, expected.selected_cut);
assert.equal(guided.verification.branch_bounds.length, expected.selected_cut_branch_count);
assert.ok(guided.work.solver_queries <= expected.at_most_solver_queries_guided);
assert.equal(blind.work.max_solver_queries, guided.work.max_solver_queries);

const saved = prepareThreeRouteCutOptimum(queryRaw, witnessRaw, read("cut-prices.json"));
assert.equal(saved.status, "prepared");
assert.equal(saved.lower_bound, expected.optimum);
assert.equal(saved.upper_bound, expected.optimum);
const kernel = json("kernel-receipt.json");
assert.equal(kernel.status, "accepted");
assert.equal(kernel.theorem, saved.theorem);
assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
assert.equal(kernel.challenge_sha256, saved.challenge_sha256);
assert.equal(kernel.submitted_source_sha256, saved.solution_sha256);
const { verification, price_packet, ...guidedSearch } = guided;
const { challenge_source, solution_source, ...preparation } = saved;
const invalidMixture = discoverThreeRouteCut(queryRaw, witnessRaw, {
  mixtureRaw: canonical({ ...JSON.parse(mixtureRaw), query_sha256: "0".repeat(64) }), maxSolverQueries
});
assert.equal(invalidMixture.status, "rejected");
assert.equal(invalidMixture.failure.condition, "checked_mixture_required");
assert.equal(invalidMixture.failure.mixture.failure.condition, "query_digest_mismatch");
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{
  id: frozen.id, optimum: exact.objective, feasible_count: exact.triple_count, independent_count: String(independent),
  ceiling, blind, guided: guidedSearch, saved_cut_prices: json("cut-prices.json"), preparation, kernel
}], controls: { invalid_mixture: invalidMixture.failure } }, null, 2));
