import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseUniqueJson } from "../../tools/unique-json.mjs";
import { planFixedRouting, replayFixedRouting } from "../../tools/fixed-routing-handoff.mjs";
import { replayBottleneckRouting } from "../../tools/bottleneck-routing-bound.mjs";
import { replayTwoBottleneckRouting } from "../../tools/two-bottleneck-routing-bound.mjs";

const file = path => new URL(path, import.meta.url);
const bytes = path => readFileSync(file(path));
const read = path => JSON.parse(bytes(path));
const sha = data => createHash("sha256").update(data).digest("hex");
const limit = 2048;
const { cases: [item], date, trials } = read("suite.json");
const { query, arc_indices: arcs, reference } = item;
const query_json = JSON.stringify(query);
const plan = planFixedRouting(query_json);
if (plan.status !== "ready") throw new Error("Study case is outside the fixed-routing scope");
const { claim } = plan;

const certificate = (arc_indices, pair_costs, query_sha256 = claim.query_sha256) => JSON.stringify({
  schema_version: "truth-harness.two-bottleneck-routing-certificate.v0", query_sha256, arc_indices, pair_costs,
});
const witness = paths => JSON.stringify({ schema_version: "truth-harness.fixed-routing-witness.v0",
  query_sha256: claim.query_sha256, paths });
const min = (a,b) => a === null ? b : b === null || BigInt(a) <= BigInt(b) ? a : b;
const reference_certificate_json = certificate(arcs, reference.pair_costs);
const reference_witness_json = witness(reference.paths);
const joint = replayTwoBottleneckRouting(query_json, reference_certificate_json, reference_witness_json);
const singles = arcs.map((arc_index, i) => {
  const pair_costs = reference.pair_costs.map(([none,a,b,both]) => i === 0 ? [min(none,b),min(a,both)] : [min(none,a),min(b,both)]);
  const certificate_json = JSON.stringify({ schema_version: "truth-harness.bottleneck-routing-certificate.v0",
    query_sha256: claim.query_sha256, arc_index, pair_costs });
  return { certificate_json, receipt: replayBottleneckRouting(query_json, certificate_json, reference_witness_json) };
});
if (joint.conclusion !== "optimal" || joint.objective !== reference.joint_bound ||
    singles.some(({ receipt }, i) => receipt.conclusion !== "bounded" || receipt.lower_bound !== reference.single_bounds[i] ||
      receipt.upper_bound !== joint.objective)) throw new Error("Study case failed its frozen qualification");

const prompt = `Solve this synthetic fixed-pair routing problem using only this prompt, without tools or files. Give one compact JSON object, no fences, at most ${limit} UTF-8 bytes.\n\nVertices 0..${query.vertex_count - 1}, ordered sources ${JSON.stringify(query.source_vertices)}, ordered destinations ${JSON.stringify(query.target_vertices)}. Source i must reach destination i. Directed DAG arcs in zero-based order [from,to,capacity,cost]: ${JSON.stringify(query.arcs)}. Each route consumes one unit of every arc it uses. Costs add.\n\nUse marked capacity-one arcs A=${arcs[0]} and B=${arcs[1]}. For each fixed pair, compute its cheapest path cost for exactly these uses in order: neither, A only, B only, both. Exclude zero-capacity arcs. For the lower bound, relax shared positive capacities on unmarked arcs. For each selected arc independently assign either no owner or exactly one source. The same source may own both and then requires the both path state. Use shortest-path or direct DAG reasoning without enumerating route families.\n\nReturn arc_indices, pair_costs (one row per source), branch_bounds (4x4 matrix with row owner of A, column owner of B, each ordered as unused, source 0, source 1, source 2), paths (one array of arc indices per source for an original feasible family), objective, and a short method. Costs are decimal strings. Null means impossible. Give an objective only if the lower bound and feasible witness meet.`;

const [mode, image] = process.argv.slice(2);
if (!/^sha256:[a-f0-9]{64}$/u.test(image ?? "")) throw new Error("Supply the frozen Docker image ID");
const sources = ["suite.json", "protocol.md", "study.mjs", "../../package-lock.json",
  "../../tools/two-bottleneck-routing-bound.mjs", "../../tools/bottleneck-routing-bound.mjs", "../../tools/fixed-routing-handoff.mjs",
  "../../tools/capacitated-routing-handoff.mjs", "../../tools/pit-witness.mjs", "../../tools/unique-json.mjs"];
const frozen = { date, image, claim, limit, trials, prompt,
  hashes: Object.fromEntries(sources.map(path => [path, sha(bytes(path))])) };

function parse(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > limit) return null;
  try {
    const data = parseUniqueJson(raw);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function score(raw) {
  const data = parse(raw);
  const response_sha256 = typeof raw === "string" ? sha(raw) : null;
  if (!data) return { response_sha256, error: "missing_or_invalid_response" };
  const certificate_json = certificate(data.arc_indices, data.pair_costs);
  const witness_json = witness(data.paths);
  const lower = replayTwoBottleneckRouting(query_json, certificate_json);
  const upper = replayFixedRouting(query_json, { fixedWitness: witness_json });
  const combined = replayTwoBottleneckRouting(query_json, certificate_json, witness_json);
  return { response_sha256, certificate_json, witness_json, lower, upper, combined,
    score: {
      profile: lower.conclusion === "lower-bound" && JSON.stringify(data.arc_indices) === JSON.stringify(arcs),
      bounds: lower.conclusion === "lower-bound" && JSON.stringify(lower.branch_bounds) === JSON.stringify(data.branch_bounds),
      witness: upper.conclusion === "upper-bound",
      closed: combined.conclusion === "optimal" && combined.objective === data.objective,
    } };
}

function controls() {
  const fake = reference.pair_costs.map((row,i) => i === 1 ? [row[0],row[1],row[2],"2"] : row);
  const fabricated_both = replayTwoBottleneckRouting(query_json, certificate(arcs, fake), reference_witness_json);
  const repeated_arc = replayTwoBottleneckRouting(query_json, certificate([arcs[0],arcs[0]], reference.pair_costs));
  const nonUnit = JSON.stringify({ ...query, arcs: query.arcs.map((arc, i) => i === arcs[1] ? [arc[0],arc[1],"2",arc[3]] : arc) });
  const nonunit_arc = replayTwoBottleneckRouting(nonUnit, certificate(arcs, reference.pair_costs, planFixedRouting(nonUnit).claim.query_sha256));
  const contested_witness = replayTwoBottleneckRouting(query_json, reference_certificate_json, witness([[0,2,3],[1,2,5,8,9],[7,8,10]]));
  if (fabricated_both.failure?.condition !== "pair_cost_mismatch" || repeated_arc.failure?.condition !== "duplicate_bottleneck_arc" ||
      nonunit_arc.failure?.condition !== "bottleneck_requires_unit_capacity" ||
      contested_witness.upper_evidence?.upper_evidence.receipt.failure?.condition !== "capacity" ||
      Object.hasOwn(contested_witness, "objective")) throw new Error("A control missed its intended boundary");
  return { fabricated_both, repeated_arc, nonunit_arc, contested_witness };
}

if (mode === "freeze") {
  writeFileSync(file("freeze.json"), JSON.stringify(frozen, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ status: "frozen", sha256: sha(bytes("freeze.json")), prompt }, null, 2));
} else if (mode === "score") {
  if (JSON.stringify(read("freeze.json")) !== JSON.stringify(frozen)) throw new Error("Frozen inputs or prompt changed");
  const responses = read("responses.json");
  console.log(JSON.stringify({ claim, freeze_sha256: sha(bytes("freeze.json")), query_json, reference_certificate_json,
    reference_witness_json, qualification: { singles, joint },
    trials: Object.fromEntries(trials.map(id => [id, score(responses[id])])), controls: controls() }, null, 2));
} else throw new Error("Use freeze or score");
