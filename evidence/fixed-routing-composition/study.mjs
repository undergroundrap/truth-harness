import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseUniqueJson } from "../../tools/unique-json.mjs";
import { planFixedRouting, replayFixedRouting } from "../../tools/fixed-routing-handoff.mjs";

const file = path => new URL(path, import.meta.url);
const bytes = path => readFileSync(file(path));
const read = path => JSON.parse(bytes(path));
const save = (path, data) => writeFileSync(file(path), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
const sha = data => createHash("sha256").update(data).digest("hex");
const { cases, date } = read("suite.json");
const limit = 1536;

function enumerate(query, fixed) {
  const { arcs, source_vertices: sources, target_vertices: targets, vertex_count } = query;
  if (vertex_count > 8 || arcs.length > 16 || sources.length !== 3 || arcs.some(([a,b]) => a >= b)) {
    throw new Error("Reference search expects the small topologically labeled benchmark DAGs");
  }
  function paths(vertex, cost, indices) {
    const here = targets.includes(vertex) ? [{ target: vertex, cost, indices }] : [];
    return here.concat(arcs.flatMap(([a,b,,c], i) => a === vertex ? paths(b, cost + BigInt(c), [...indices,i]) : []));
  }
  const families = sources.reduce((prefixes, source, row) => prefixes.flatMap(prefix =>
    paths(source, 0n, []).filter(path => !fixed || path.target === targets[row]).map(path => [...prefix,path])), [[]]);
  let minimum;
  let feasible = 0;
  for (const family of families) {
    if (new Set(family.map(({ target }) => target)).size !== targets.length) continue;
    const use = arcs.map(() => 0n);
    for (const { indices } of family) for (const index of indices) use[index]++;
    if (use.some((n, i) => n > BigInt(arcs[i][2]))) continue;
    feasible++;
    const cost = family.reduce((total, path) => total + path.cost, 0n);
    if (minimum === undefined || cost < minimum) minimum = cost;
  }
  return { minimum: minimum === undefined ? null : String(minimum), feasible };
}

function parse(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > limit) return null;
  try {
    const data = parseUniqueJson(raw);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function prompt(query, role) {
  const description = `Vertices 0..${query.vertex_count - 1}. Sources ${JSON.stringify(query.source_vertices)} and destinations ${JSON.stringify(query.target_vertices)}. Arc list [from,to,capacity,cost] in zero-based order: ${JSON.stringify(query.arcs)}. Each source sends one route, every destination receives one route, and each arc capacity is shared. Total cost is charged per route.`;
  const task = role === "lower"
    ? "Destinations are interchangeable. Find a minimum-cost integral flow. Give flows (one integer per arc) and p (one integer potential per vertex). Use the residual convention r = cost + p[from] - p[to], with r <= 0 on positive flows and r >= 0 on arcs with unused capacity."
    : "Source i must serve destination i. Find a low-cost feasible route family respecting these exact pairs, which will be used as an upper bound. Give paths (one array of arc indices per source, in source order).";
  return `Solve this synthetic routing subproblem using only this prompt. No tools or files. Return one compact JSON object without fences, at most ${limit} UTF-8 bytes.\n\n${description}\n\n${task}\nInclude value as an integer total cost and a brief method. Omit any fields you cannot support.`;
}

const rows = cases.map(item => {
  const raw = JSON.stringify(item.query);
  const plan = planFixedRouting(raw);
  if (plan.status !== "ready") throw new Error(`Ineligible study case ${item.id}`);
  const oracle = { fixed: enumerate(item.query, true), relaxed: enumerate(item.query, false) };
  if (oracle.fixed.minimum !== item.reference.fixed_minimum || oracle.relaxed.minimum !== item.reference.relaxed_minimum) {
    throw new Error(`Independent oracle disagreement for ${item.id}`);
  }
  return { ...item, raw, plan, oracle };
});

const [mode, image] = process.argv.slice(2);
if (!/^sha256:[a-f0-9]{64}$/u.test(image ?? "")) throw new Error("Supply the frozen Docker image ID");
const inputs = ["suite.json", "protocol.md", "study.mjs", "../../package-lock.json", "../../tools/fixed-routing-handoff.mjs",
  "../../tools/capacitated-routing-handoff.mjs", "../../tools/unique-json.mjs", "../../tools/pit-witness.mjs"];
const frozen = { image, date, limit, hashes: Object.fromEntries(inputs.map(path => [path,sha(bytes(path))])),
  prompts: Object.fromEntries(rows.flatMap(({ id, query, plan }) => [
    [`${id}-lower`, prompt(JSON.parse(plan.lower_bound_input.query_json), "lower")], [`${id}-upper`, prompt(query, "upper")],
  ])) };

function checkTrials(rawResponses) {
  return rows.map(({ id, raw, plan, oracle, reference }) => {
    const lower = parse(rawResponses[`${id}-lower`]);
    const upper = parse(rawResponses[`${id}-upper`]);
    const relaxationCertificate = [lower?.flows,lower?.p].every(values => Array.isArray(values) && values.every(Number.isSafeInteger))
      ? JSON.stringify({ schema_version: "truth-harness.capacitated-routing-certificate.v0",
        query_sha256: plan.lower_bound_input.claim.query_sha256, flows: lower.flows.map(String), potentials: lower.p.map(String) })
      : undefined;
    const fixedWitness = Array.isArray(upper?.paths) ? JSON.stringify({ schema_version: "truth-harness.fixed-routing-witness.v0",
      query_sha256: plan.claim.query_sha256, paths: upper.paths }) : undefined;
    const lower_report = relaxationCertificate && replayFixedRouting(raw, { relaxationCertificate });
    const upper_report = fixedWitness && replayFixedRouting(raw, { fixedWitness });
    const joint = replayFixedRouting(raw, { relaxationCertificate, fixedWitness });
    const moduleScore = (response, bound) => !!response && typeof bound === "string" && String(response.value) === bound;
    return { id, plan, oracle, query_json: raw, relaxation_certificate_json: relaxationCertificate, witness_json: fixedWitness,
      lower_report: lower_report ?? null, upper_report: upper_report ?? null, joint,
      score: { lower_witness: moduleScore(lower, lower_report?.lower_bound), upper_witness: moduleScore(upper, upper_report?.upper_bound),
        expected_closure: joint.conclusion === reference.expected_conclusion && joint.lower_bound === reference.relaxed_minimum &&
          joint.upper_bound === reference.fixed_minimum } };
  });
}

function negativeControls(results) {
  const [{ query_json, plan, relaxation_certificate_json }] = results;
  const check = (paths, query_sha256 = plan.claim.query_sha256) => replayFixedRouting(query_json, {
    relaxationCertificate: relaxation_certificate_json,
    fixedWitness: JSON.stringify({ schema_version: "truth-harness.fixed-routing-witness.v0", query_sha256, paths }),
  });
  const controls = { swapped_destinations: check([[0,2,3],[7],[9]]),
    wrong_model_binding: check([[0,2,4],[8],[9]], plan.lower_bound_input.claim.query_sha256),
    shared_capacity: check([[0,2,4],[1,2,3],[9]]) };
  const expected = ["fixed_destination", "query_digest_mismatch", "capacity"];
  if (Object.values(controls).some((receipt, i) => receipt.status !== "rejected" ||
      receipt.upper_evidence?.receipt.failure?.condition !== expected[i] || Object.hasOwn(receipt, "objective"))) {
    throw new Error("Negative control did not fail at the intended boundary");
  }
  return controls;
}

if (mode === "freeze") {
  save("freeze.json", frozen);
  console.log(JSON.stringify({ status: "frozen", sha256: sha(bytes("freeze.json")) }));
} else {
  if (JSON.stringify(read("freeze.json")) !== JSON.stringify(frozen)) throw new Error("Frozen study changed");
  const results = checkTrials(read("responses.json"));
  const scored = { image, freeze_sha256: sha(bytes("freeze.json")), responses_sha256: sha(bytes("responses.json")),
    results, controls: negativeControls(results) };
  if (mode === "score") console.log(JSON.stringify(scored, null, 2));
  else {
    if (JSON.stringify(read("scored.json")) !== JSON.stringify(scored)) throw new Error("Stored results changed");
    const summary = results.map(({ id, plan, lower_report, upper_report }) => ({ id, original_claim: plan.claim,
      lower_module: lower_report && { conclusion: lower_report.conclusion, lower_bound: lower_report.lower_bound,
        target: lower_report.lower_evidence.claim },
      upper_module: upper_report && { conclusion: upper_report.conclusion, upper_bound: upper_report.upper_bound,
        target: upper_report.upper_evidence.claim } }));
    const review = { results_sha256: sha(bytes("scored.json")),
      prompt: `Use only the checked module summaries below and no tools or files. Every original feasible family is also feasible in its derived relaxation, which changes only destination identity. The lower and upper witnesses were checked independently. Decide for each original claim if its optimum follows from these modules. Return one compact JSON object under ${limit} UTF-8 bytes without fences. Give each case ID as a key with conclusion (optimal, bounded, or unresolved), lower and upper as decimal strings when supported, and objective as a decimal string only if established. Include a brief reason in each case.\n\n${JSON.stringify(summary)}` };
    if (mode === "review-plan") {
      save("review-plan.json", review);
      console.log(review.prompt);
    } else if (mode === "review") {
      if (JSON.stringify(read("review-plan.json")) !== JSON.stringify(review)) throw new Error("Stored review prompt changed");
      const raw = read("review-answer.json").raw;
      const answer = parse(raw);
      const outcomes = results.map(({ id, joint }) => {
        const got = answer?.[id];
        const expected = { conclusion: joint.conclusion ?? "unresolved", lower: joint.lower_bound, upper: joint.upper_bound, objective: joint.objective };
        return { id, expected, correct: Object.entries(expected).every(([key,value]) => got?.[key] === value) };
      });
      console.log(JSON.stringify({ review_sha256: sha(bytes("review-plan.json")),
        response_sha256: typeof raw === "string" ? sha(raw) : null, outcomes }, null, 2));
    } else throw new Error("Use freeze, score, review-plan, or review");
  }
}
