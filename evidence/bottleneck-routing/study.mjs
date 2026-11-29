import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseUniqueJson } from "../../tools/unique-json.mjs";
import { planFixedRouting, replayFixedRouting } from "../../tools/fixed-routing-handoff.mjs";
import { replayBottleneckRouting } from "../../tools/bottleneck-routing-bound.mjs";

const file = path => new URL(path, import.meta.url);
const bytes = path => readFileSync(file(path));
const read = path => JSON.parse(bytes(path));
const sha = data => createHash("sha256").update(data).digest("hex");
const limit = 1536;
const source = "../../evidence/fixed-routing-composition/scored.json";
const { cases: [item], date, trials } = read("suite.json");
const archived = read(source).results.find(row => row.id === item.previous_case_id);
if (!archived) throw new Error("Missing prior claim");
const { query_json: query, witness_json: witness, relaxation_certificate_json: relaxation } = archived;
const prior_join = replayFixedRouting(query, { relaxationCertificate: relaxation, fixedWitness: witness });
if (JSON.stringify(prior_join) !== JSON.stringify(archived.joint) || prior_join.conclusion !== "bounded") {
  throw new Error("The previous bound join failed to reproduce");
}
const { claim } = prior_join;
const graph = JSON.parse(query);
const prompt = `Solve a synthetic fixed-pair routing subproblem from this prompt only, without tools or files. Give one compact JSON object, at most ${limit} UTF-8 bytes and no fences.\n\nThe directed DAG has vertices 0..${graph.vertex_count - 1}, ordered sources ${JSON.stringify(graph.source_vertices)}, and ordered targets ${JSON.stringify(graph.target_vertices)}. Source i must reach target i. Arcs in zero-based order [from,to,capacity,cost]: ${JSON.stringify(graph.arcs)}. Every route consumes one unit on each arc it uses. Sum the signed route costs.\n\nChoose a unit-capacity bottleneck arc to strengthen the lower bound. For each fixed pair, compute the cheapest path avoiding the chosen arc and the cheapest path using it, ignoring shared positive capacities on the other arcs for the lower bound. Exclude zero-capacity arcs. Split into the case when nobody uses the arc and the case when each source is its sole user. Use shortest-path reasoning rather than enumerating route families. Return arc_index (integer), pair_costs (array of [avoid, through] in source order), branch_bounds (array with the unused case first, then each source in order), lower_bound, and a short method. Costs are decimal strings, and null means impossible. Give the lower bound only. Do not assume a feasible original solution from the relaxed branch costs.`;

const [mode, image] = process.argv.slice(2);
if (!/^sha256:[a-f0-9]{64}$/u.test(image ?? "")) throw new Error("Supply the frozen Docker image ID");
const sources = ["suite.json", "protocol.md", "study.mjs", source, "../../package-lock.json",
  "../../tools/bottleneck-routing-bound.mjs", "../../tools/fixed-routing-handoff.mjs", "../../tools/capacitated-routing-handoff.mjs",
  "../../tools/pit-witness.mjs", "../../tools/unique-json.mjs"];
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

function certificate(arc_index, pair_costs, query_sha256 = claim.query_sha256) {
  return JSON.stringify({ schema_version: "truth-harness.bottleneck-routing-certificate.v0", query_sha256, arc_index, pair_costs });
}

function score(raw) {
  const data = parse(raw);
  const raw_sha256 = typeof raw === "string" ? sha(raw) : null;
  if (!data) return { raw_sha256, error: "missing_or_invalid_response" };
  const certificate_json = certificate(data.arc_index, data.pair_costs);
  const lower = replayBottleneckRouting(query, certificate_json);
  const joint = replayBottleneckRouting(query, certificate_json, witness);
  return { raw_sha256, certificate_json, lower, joint,
    score: { profile: lower.conclusion === "lower-bound", bounds: lower.conclusion === "lower-bound"
      && lower.lower_bound === data.lower_bound
      && JSON.stringify(lower.branches.map(branch => branch.lower_bound)) === JSON.stringify(data.branch_bounds),
    closed: joint.conclusion === "optimal" } };
}

function controls() {
  const false_profile = replayBottleneckRouting(query, certificate(2, [["5","-1"],["7","-1"],["3","0"]]), witness);
  const expanded = JSON.stringify({ ...graph, arcs: graph.arcs.map((arc, i) => i === 2 ? [arc[0],arc[1],"2",arc[3]] : arc) });
  const capacity_two = replayBottleneckRouting(expanded, certificate(2, [["5","-1"],["7","-1"],["3",null]],
    planFixedRouting(expanded).claim.query_sha256));
  const loose_branch = replayBottleneckRouting(query, certificate(9, [["-1",null],["-1",null],[null,"3"]]), witness);
  if (false_profile.failure?.condition !== "pair_cost_mismatch" || capacity_two.failure?.condition !== "bottleneck_requires_unit_capacity"
      || loose_branch.conclusion !== "bounded" || Object.hasOwn(loose_branch, "objective")) {
    throw new Error("A negative control failed its expected scope boundary");
  }
  return { false_profile, capacity_two, loose_branch };
}

if (mode === "freeze") {
  writeFileSync(file("freeze.json"), JSON.stringify(frozen, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ status: "frozen", sha256: sha(bytes("freeze.json")), prompt }, null, 2));
} else if (mode === "score") {
  if (JSON.stringify(read("freeze.json")) !== JSON.stringify(frozen)) throw new Error("Frozen inputs or prompt changed");
  const responses = read("responses.json");
  console.log(JSON.stringify({ claim, freeze_sha256: sha(bytes("freeze.json")), previous_evidence_sha256: sha(bytes(source)),
    query_json: query, fixed_witness_json: witness, prior_join,
    trials: Object.fromEntries(trials.map(id => [id, score(responses[id])])), controls: controls() }, null, 2));
} else throw new Error("Use freeze or score");
