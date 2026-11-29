import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayDisjointDagSpectrum } from "../../tools/disjoint-dag-cost-spectrum.mjs";
import { exhaustiveSpectrum } from "../disjoint-dag-cost-spectrum/oracle.mjs";

const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(frozen).digest("hex");
assert.equal(suite_sha256, "665c8e7bcfeb8fd0d2b4894aa445107b16f020f88808f52eb10669d624d121a5");
const suite = JSON.parse(frozen);

function queryOf({ vertex_count, sources, targets, edges, decoys }) {
  const optional = Array.from({ length: decoys.count }, (_, index) => {
    const vertex = decoys.start + index;
    const cost = String(BigInt(decoys.base_cost) + BigInt(index));
    return [[sources[0], vertex, cost], [vertex, targets[0], "0"]];
  }).flat();
  return { schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0",
    vertex_count, sources, targets, edges: [...edges, ...optional] };
}

const fields = ["independent", "first_collision", "disjoint"];
function bucketPrefix(oracle, atMost) {
  const keep = row => row.filter(([cost]) => BigInt(cost) <= BigInt(atMost));
  return {
    independent: keep(oracle.independent),
    first_collision: oracle.first_collision.map(([vertex, row]) => [vertex, keep(row)])
      .filter(([, row]) => row.length),
    disjoint: keep(oracle.disjoint)
  };
}

function checkedCap(raw, atMost, termBudget, oracle) {
  const found = replayDisjointDagSpectrum(raw, undefined, { atMost, termBudget });
  assert.equal(found.status, "accepted");
  const bytes = JSON.stringify(found.certificate);
  const replay = replayDisjointDagSpectrum(raw, bytes, { termBudget });
  assert.deepEqual(replay, found);
  const expected = bucketPrefix(oracle, atMost);
  for (const field of fields) assert.deepEqual(replay.certificate[field], expected[field]);
  return { certificate_bytes: Buffer.byteLength(bytes), replay };
}

const prepared = suite.cases.map(problem => {
  const query = queryOf(problem);
  const oracle = exhaustiveSpectrum(query);
  const raw = JSON.stringify(query);
  return { problem, raw, oracle };
});

const cases = prepared.map(({ problem, raw, oracle }) => {
  const { expected } = problem;
  const full = replayDisjointDagSpectrum(raw);
  assert.equal(full.status, "accepted");
  assert.equal(full.objective, expected.optimum);
  assert.equal(full.pair_count, expected.full_pair_count);
  for (const field of fields) assert.deepEqual(full.certificate[field], oracle[field]);

  const limited_full = replayDisjointDagSpectrum(raw, undefined, { termBudget: expected.term_budget });
  assert.equal(limited_full.status, "limited");
  assert.equal(limited_full.reason, "term_budget");
  const capped = checkedCap(raw, expected.certificate_cap, expected.term_budget, oracle);
  assert.equal(capped.replay.conclusion, "optimal");
  assert.equal(capped.replay.objective, expected.optimum);
  assert.equal(capped.replay.cost_ceiling.shift, expected.shift);
  for (const field of fields) assert.deepEqual(capped.replay.certificate[field], expected[field + "_at_most"]);
  assert.ok(BigInt(suite.controls.naive_prefix_cost) > BigInt(expected.certificate_cap));
  return {
    id: problem.id, oracle_pairs: oracle.route_pairs, full: {
      objective: full.objective, pair_count: full.pair_count, work: full.work,
      certificate_bytes: Buffer.byteLength(JSON.stringify(full.certificate))
    }, limited_full, capped
  };
});

const { raw, oracle } = prepared[0];
const { capped, full } = cases[0];
const controls = Object.fromEntries(["too_low", "negative_adjusted_cap", "includes_second", "full_covering_cap"]
  .map(name => [name, checkedCap(raw, suite.controls[name], undefined, oracle)]));
for (const name of ["too_low", "negative_adjusted_cap"]) {
  const result = controls[name].replay;
  assert.equal(result.conclusion, "no-pair-at-or-below");
  assert.equal(result.pair_count_at_or_below, "0");
  assert.equal(result.lower_bound, String(BigInt(suite.controls[name]) + 1n));
  assert.equal(result.objective, undefined);
}
assert.equal(controls.negative_adjusted_cap.replay.work.coefficient_updates, 0);
assert.equal(controls.includes_second.replay.pair_count_at_or_below, "2");
assert.equal(controls.full_covering_cap.replay.pair_count_at_or_below, full.pair_count);
const fixed = capped.replay.certificate;
const additions = { ...fixed, disjoint: [...fixed.disjoint, ["-8", "1"]] };
const failures = {
  wrong_cap: [fixed, { atMost: suite.controls.too_low }, "cost_ceiling_mismatch"],
  coefficient_above_cap: [additions, {}, "spectrum_mismatch"],
  altered_query_digest: [{ ...fixed, query_sha256: "0".repeat(64) }, {}, "query_digest_mismatch"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [certificate, options, condition] = failures[name];
  const checked = replayDisjointDagSpectrum(raw, JSON.stringify(certificate), options);
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, condition);
  return [name, checked];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, controls, rejections }, null, 2));
