import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteLanguageSeries } from "../../tools/three-route-language-series.mjs";
import { replayThreeRouteMultiSeries } from "../../tools/three-route-language-multi-series.mjs";
import { inspectRegularWireOptimumInputs } from "../../tools/three-route-language-optimum.mjs";

import { frozenInput, suite, suite_sha256 } from "./fixtures.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const width = suite.block_width;
const supporting = ["rw_branched_separator_covers", "rw_relaxed_languages_lower"];

function sourceBundle(theorem) {
  assert.ok(supporting.includes(theorem), "unknown theorem");
  const models = "../../docs/examples/lean-three-route-wire/";
  const files = ["Model.lean", "Regular.lean", "RegularSeries.lean", "RegularMinPlus.lean", "RegularGraph.lean"];
  const base = files.map((file, index) => {
    const source = read(models + file).replace(/\r\n/gu, "\n").trimEnd();
    return index === 0 ? source : source.replace(/^import Std\n+/u, "");
  }).join("\n\n");
  const solution_source = base + "\n\n" + read(models + "RegularMulti.lean").replace(/\r\n/gu, "\n");
  const start = solution_source.indexOf("theorem " + theorem + " ");
  const body = solution_source.indexOf(" := by", start);
  assert.ok(start >= 0 && body > start);
  const challenge_source = solution_source.slice(0, body) + " := by\n  sorry\n";
  return { theorem, challenge_source, solution_source,
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source) };
}

const args = process.argv.slice(2);
if (args.length > 0) {
  assert.equal(args.length, 2, "expected --proof and a theorem or --input and a case ID");
  if (args[0] === "--proof") console.log(JSON.stringify(sourceBundle(args[1])));
  else {
    assert.equal(args[0], "--input");
    const selected = suite.cases.find(({ id }) => id === args[1]);
    assert.ok(selected, "unknown case ID");
    const { query, cuts, witness } = frozenInput(selected);
    console.log(JSON.stringify({ query, cuts, witness }));
  }
} else {
  const cases = suite.cases.map(spec => {
    const { id, optimum, optimal_count } = spec;
    const { query, raw, cuts, witness } = frozenInput(spec);
    assert.equal(query.vertex_count, spec.expected_vertices);
    assert.ok(!inspectRegularWireOptimumInputs(raw, canonical(witness)).failure);
    const multi = replayThreeRouteMultiSeries(raw, { cuts, atMost: optimum });
    const direct = replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost: optimum });
    const old = replayThreeRouteLanguageSeries(raw, { cuts, atMost: optimum, ordered: true });
    assert.equal(multi.status, "accepted");
    assert.equal(multi.suffix_floor, optimum);
    assert.equal(multi.reused_word_transformations, true);
    assert.equal(direct.status, "accepted");
    assert.deepEqual(multi.certificate, direct.certificate);
    assert.deepEqual(multi.certificate.disjoint, [[optimum, optimal_count]]);
    assert.equal(old.failure.condition, suite.controls.unique_owned_crossing);
    assert.equal(multi.separators.length, spec.blocks - 1);
    for (const cut of multi.separators) {
      assert.deepEqual(cut.owned_crossings, [2, 2, 1]);
      assert.equal(cut.crossing_products, 4);
      assert.equal(cut.distinct_port_tuples, 3);
    }
    const below = replayThreeRouteMultiSeries(raw, { cuts, atMost: String(BigInt(optimum) - 1n) });
    assert.equal(below.lower_bound, optimum);
    assert.equal(below.work.coefficients, 0);
    return { id, optimum, optimal_count, vertices: query.vertex_count, cuts, query_sha256: hash(raw),
      witness_sha256: hash(canonical(witness)), direct_work: direct.work, multi, old: old.failure,
      below: { lower_bound: below.lower_bound, coefficients: below.work.coefficients } };
  });
  const first = suite.cases[0], base = frozenInput(first);
  const falseClaim = structuredClone(base.witness);
  falseClaim.cost = suite.controls.ignoring_shared_gate.claimed_optimum;
  for (const cut of first.lane_zero_uses) {
    const gate = width * (cut + 1);
    falseClaim.paths[1].splice(falseClaim.paths[1].indexOf(gate + 2), 0, gate);
  }
  const capacity = inspectRegularWireOptimumInputs(base.raw, canonical(falseClaim)).failure;
  assert.equal(capacity.condition, suite.controls.ignoring_shared_gate.failure);
  const skip = structuredClone(base.query);
  skip.edges.push([10, 26, "-100", 1, "b"]);
  const skipped = replayThreeRouteMultiSeries(canonical(skip), { cuts: base.cuts });
  assert.equal(skipped.failure.condition, suite.controls.skipping_a_block);

  const overloaded = structuredClone(base.query);
  for (const target of [15, 16, 17]) overloaded.edges.push([10, target, "0", 1, "b"]);
  const tooMany = replayThreeRouteMultiSeries(canonical(overloaded), { cuts: base.cuts });
  assert.deepEqual(tooMany.failure, { condition: "bounded_owned_crossings_required", cut: 12, lane: 0, available: 5, maximum: 4 });

  const filled = structuredClone(base.query);
  filled.edges = filled.edges.filter(([u, v]) => !(u === 10 && v === 14) && !(u === 11 && v === 15));
  const impossible = replayThreeRouteMultiSeries(canonical(filled), { cuts: base.cuts });
  const impossibleDirect = replayThreeRouteLanguage(canonical(filled), undefined, { disjointOnly: true });
  assert.equal(impossible.conclusion, "infeasible");
  assert.deepEqual(impossible.certificate, impossibleDirect.certificate);

  const wideMonoid = structuredClone(base.query);
  wideMonoid.alphabet.push("r");
  wideMonoid.automata[0].transitions = [[1, 1, 0], [2, 0, 1], [0, 2, 1]];
  for (const lane of [1, 2]) for (const [state, row] of wideMonoid.automata[lane].transitions.entries()) row.push(state);
  const wideRaw = canonical(wideMonoid);
  const fallback = replayThreeRouteMultiSeries(wideRaw, { cuts: base.cuts });
  const fallbackDirect = replayThreeRouteLanguage(wideRaw, undefined, { disjointOnly: true });
  assert.equal(fallback.status, "accepted");
  assert.equal(fallback.reused_word_transformations, false);
  assert.deepEqual(fallback.certificate, fallbackDirect.certificate);
  const kernels = supporting.map(theorem => {
    const { challenge_sha256, solution_sha256 } = sourceBundle(theorem);
    const receipt = json(theorem + "-kernel.json");
    assert.equal(receipt.status, "accepted");
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.equal(receipt.theorem, theorem);
    assert.equal(receipt.challenge_sha256, challenge_sha256);
    assert.equal(receipt.submitted_source_sha256, solution_sha256);
    return receipt;
  });
  console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, kernels,
    controls: { capacity, skipped_block: skipped.failure, crossing_limit: tooMany.failure, all_conflict: impossible.conclusion,
      wide_monoid_fallback: { certificate_sha256: fallback.certificate_sha256, reused: fallback.reused_word_transformations } } }, null, 2));
}
