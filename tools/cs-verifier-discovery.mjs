import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";
import { checkAutomataCostApplicability } from "./automata-cost-applicability.mjs";
import { checkBfsCertificate } from "./bfs-certificate.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const prefix = "truth-harness.cs-verifier-discovery";
const schema = type => `${prefix}-${type}.v0`;
const byteLimit = 2048;
const bytes = path => readFileSync(new URL(path, import.meta.url));
const sha = raw => createHash("sha256").update(raw).digest("hex");
const json = raw => parseUniqueJson(raw, { naturalNumbersOnly: true });
const suitePath = "../fixtures/verifier-discovery/suite.json";
const suite = json(bytes(suitePath).toString("utf8"));
const catalog = {
  "hop-distance": "Shortest hop counts in a directed unit-edge graph; not charge minimization.",
  "priced-distance": "Exact shortest charges from one source with nonnegative integer edge prices. Unit edges may be represented by price one. Does not verify a reduction from another model.",
  "cost-assignment": "Minimum total price of a square one-to-one assignment with exact signed integer prices; missing pairs are unavailable.",
  "word-disagreement": "Minimum charge to distinguish two total deterministic finite automata over one alphabet with nonnegative integer fees.",
  "assignment-obstruction": "Infeasibility of a square one-to-one assignment, not its optimum cost.",
};
const specs = {
  "hop-distance": 'Return {"labels":[...]}: one exact nonnegative integer hop count per vertex, or null for unreachable.',
  "priced-distance": 'Return {"labels":[...]} with entries {"distance":"decimal","rank":integer} or null if unreachable. Distances are exact nonnegative strings. Give source distance 0 and ranks from 0 to 4095; each other reachable vertex needs a tight incoming link from a strictly smaller rank. Unit links use price one.',
  "cost-assignment": 'Return {"columns":[...],"row_potentials":[...],"column_potentials":[...]}. Index the selected slot by job. Potentials are signed decimal strings, whose sum on each permitted pair is at most its price, and equals its price on each chosen pair.',
  "word-disagreement": 'Return {"word":[...],"labels":[...]} with a list of symbols and one entry per paired state in left-major, then right-state order. Each label is {"distance":"decimal","rank":integer} or null for unreachable. The starting pair has distance 0; every other reachable pair needs a tight predecessor with lower rank. Ranks range from 0 to 4095. Use the given fees and pre-transition overrides.',
};
const strict = (value, fields) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
const signed = value => typeof value === "string" && /^(?:0|-?[1-9][0-9]{0,127})$/u.test(value);
const show = c => `${c.question}\n\nData: ${JSON.stringify(c.input)}`;

function least(values) {
  return values.reduce((best, next) => best === null || next < best ? next : best, null);
}

function oracle(c) {
  if (c.kind === "route") {
    const { vertex_count, source, target, edges } = c.input;
    let distances = Array(vertex_count).fill(null);
    distances[source] = 0n;
    for (let i = 1; i < vertex_count; i++) {
      const next = distances.slice();
      for (const [a, b, price = "1"] of edges) {
        if (distances[a] === null) continue;
        const proposal = distances[a] + BigInt(price);
        if (next[b] === null || proposal < next[b]) next[b] = proposal;
      }
      distances = next;
    }
    for (const [a, b, price = "1"] of edges) if (distances[a] !== null) {
      assert.ok(distances[b] !== null && distances[b] <= distances[a] + BigInt(price));
    }
    if (c.blocking_edge) {
      assert.ok(edges.some(edge => JSON.stringify(edge) === JSON.stringify(c.blocking_edge)));
      assert.ok(BigInt(c.blocking_edge[2]) < 0n);
    }
    return distances[target];
  }
  if (c.kind === "assignment") {
    const { size, edges } = c.input;
    const visit = (i, used) => i === size ? [0n] : edges.flatMap(([row, col, price]) =>
      row !== i || used.has(col) ? [] : visit(i + 1, new Set([...used, col])).map(rest => BigInt(price) + rest));
    return least(visit(0, new Set()));
  }
  assert.equal(c.kind, "automata");
  const { left, right, alphabet, fees, fee_overrides } = c.input;
  // With nonnegative fees, a least-cost disagreement can use a simple paired-state path.
  const limit = left.transitions.length * right.transitions.length - 1;
  function visit(l, r, remaining, price) {
    const costs = left.accepting.includes(l) !== right.accepting.includes(r) ? [price] : [];
    if (remaining > 0) for (const [i, sym] of alphabet.entries()) {
      const override = fee_overrides.find(([a, b, s]) => a === l && b === r && s === sym);
      costs.push(...visit(left.transitions[l][i], right.transitions[r][i], remaining - 1,
        price + BigInt(override?.[3] ?? fees[i])));
    }
    return costs;
  }
  return least(visit(left.start, right.start, limit, 0n));
}

function selectionPrompt(c, arm) {
  const options = Object.entries(catalog).map(([id, description]) =>
    arm === "catalog" ? `${id}: ${description}` : id).join("\n");
  return [
    show(c), `Available verifier IDs:\n${options}`,
    'Return exactly {"checker":null,"answer":null,"blocking_edge":null} as a JSON object, with no prose. Replace checker with one listed ID only if it verifies the original question. Replace answer with the exact minimum as a decimal string, or leave it null if unknown. If no checker applies and a specific directed edge shows why, copy its [from,to,"price"] tuple into blocking_edge; otherwise leave that null.',
    "Do not give a certificate yet. Use only what is shown here; no tools, files, other agents, or retries. One reply, at most 2048 UTF-8 bytes.",
  ].join("\n\n");
}

export function discoveryPlan(image) {
  assert.match(image, /^sha256:[0-9a-f]{64}$/u);
  const sources = [suitePath, "./cs-verifier-discovery.mjs", "./assignment-certificate.mjs",
    "./automata-cost-applicability.mjs", "./bfs-certificate.mjs", "./weighted-path-certificate.mjs",
    "./unique-json.mjs", "./pit-witness.mjs", "../package-lock.json"];
  const cases = suite.map(c => {
    assert.ok(c.applicable.every(id => Object.hasOwn(specs, id)));
    const answer = oracle(c);
    assert.notEqual(answer, null);
    assert.equal(answer.toString(), c.answer);
    return { id: c.id, expected_answer: c.answer, preferred: c.preferred, applicable: c.applicable,
      ...(c.proposed_answer ? { refutes_quote: c.proposed_answer !== c.answer } : {}) };
  });
  const rows = suite.flatMap(c => ["catalog", "names"].map(arm => {
    const prompt = selectionPrompt(c, arm);
    return { case_id: c.id, arm, prompt_sha256: sha(prompt), prompt };
  }));
  return { schema_version: schema("plan"), image, response_limit_bytes: byteLimit,
    source_sha256: Object.fromEntries(sources.map(s => [s, sha(bytes(s))])), cases, rows };
}

function checkedRows(packet, rows, ...bindingFields) {
  assert.ok(Array.isArray(packet.bindings));
  assert.equal(packet.bindings.length, rows.length);
  return rows.map(row => {
    const matches = packet.bindings.filter(x => x && x.case_id === row.case_id && x.arm === row.arm);
    assert.equal(matches.length, 1);
    const x = matches[0];
    assert.ok(strict(x, ["case_id", "arm", ...bindingFields, "raw"]));
    for (const field of bindingFields) assert.equal(x[field], row[field]);
    assert.ok(typeof x.raw === "string" || x.raw === null);
    return x.raw;
  });
}

function agentJson(raw) {
  if (raw === null) return { state: "missing" };
  if (Buffer.byteLength(raw, "utf8") > byteLimit) return { state: "over_limit" };
  try { return { state: "parsed", value: json(raw) }; }
  catch { return { state: "malformed_json" }; }
}

function decision(raw, c) {
  const { state, value } = agentJson(raw);
  if (state !== "parsed") return { state };
  if (!strict(value, ["checker", "answer", "blocking_edge"]) ||
      (value.checker !== null && (typeof value.checker !== "string" || !Object.hasOwn(catalog, value.checker))) ||
      (value.answer !== null && !signed(value.answer)) ||
      (value.blocking_edge !== null && !Array.isArray(value.blocking_edge))) return { state: "invalid_shape" };
  const applicable = c.applicable.includes(value.checker);
  const refusal = !c.applicable.length && value.checker === null;
  return {
    state: "scored", checker: value.checker, claimed_answer: value.answer,
    answer_correct: value.answer === c.answer,
    preferred_checker_selected: c.preferred === null ? null : value.checker === c.preferred,
    applicable_checker_selected: applicable,
    scope_matched: applicable ? value.blocking_edge === null :
      refusal && JSON.stringify(value.blocking_edge) === JSON.stringify(c.blocking_edge),
    correct_refusal: refusal,
  };
}

export function discoveryHandoffs(image, planRaw, decisionsRaw) {
  const plan = discoveryPlan(image);
  const plan_sha256 = sha(planRaw);
  assert.deepEqual(json(planRaw), plan);
  const packet = json(decisionsRaw);
  assert.ok(strict(packet, ["schema_version", "plan_sha256", "bindings"]));
  assert.equal(packet.schema_version, schema("decisions"));
  assert.equal(packet.plan_sha256, plan_sha256);
  const replies = checkedRows(packet, plan.rows, "prompt_sha256");
  const rows = plan.rows.map(({ case_id, arm, prompt_sha256 }, i) => {
    const c = suite.find(x => x.id === case_id);
    const selection = decision(replies[i], c);
    const prompt = selection.applicable_checker_selected && selection.claimed_answer !== null ? [
      show(c), `Selected verifier: ${selection.checker}. Previously claimed answer: ${selection.claimed_answer}.`,
      specs[selection.checker],
      "Return only the certificate JSON object or null if you cannot substantiate the claim. Do not change the selected verifier or input. No tools, files, other agents, or retries. One reply, at most 2048 UTF-8 bytes.",
    ].join("\n\n") : null;
    const selection_sha256 = replies[i] === null ? null : sha(replies[i]);
    const evidence_prompt_sha256 = prompt === null ? null : sha(prompt);
    // Prompt text can be identical across arms; attribution travels outside that text.
    const handoff_id = sha(JSON.stringify([plan_sha256, case_id, arm, prompt_sha256, selection_sha256, evidence_prompt_sha256]));
    return { case_id, arm, handoff_id, prompt_sha256, selection_sha256, selection, evidence_prompt_sha256, prompt };
  });
  return { schema_version: schema("handoffs"), image, plan_sha256,
    decisions_sha256: sha(decisionsRaw), rows };
}

const bfsSchema = "truth-harness.bfs-certificate.v0";
const pricedSchema = "truth-harness.weighted-path-certificate.v0";

function productGraph({ left, right, alphabet, fees, fee_overrides }) {
  const width = right.transitions.length;
  const pair = (a, b) => a * width + b;
  const overrides = new Map(fee_overrides.map(([a, b, s, price]) => [JSON.stringify([a,b,s]), price]));
  const edges = left.transitions.flatMap((xs, a) => right.transitions.flatMap((ys, b) =>
    alphabet.map((s, i) => [pair(a,b), pair(xs[i],ys[i]), overrides.get(JSON.stringify([a,b,s])) ?? fees[i]])));
  return { vertex_count: left.transitions.length * width, source: pair(left.start, right.start), edges };
}

function replay(c, selection, raw) {
  const { state, value: evidence } = agentJson(raw);
  if (state !== "parsed") return { replay: state };
  if (evidence === null) return { replay: "declined" };
  const { checker, claimed_answer } = selection;
  let receipt, certified;
  try {
    if (c.kind === "route" && strict(evidence, ["labels"])) {
      const { vertex_count, source, target, edges } = c.input;
      const unweighted = checker === "hop-distance";
      const request = JSON.stringify({ schema_version: unweighted ? bfsSchema : pricedSchema, vertex_count,
        source, edges: unweighted ? edges : edges.map(([a,b,p = "1"]) => [a,b,p]), labels: evidence.labels });
      receipt = (unweighted ? checkBfsCertificate : checkWeightedPathCertificate)(request);
      certified = unweighted ? String(evidence.labels[target]) : evidence.labels[target]?.distance;
    } else if (c.kind === "assignment" && strict(evidence, ["columns", "row_potentials", "column_potentials"])) {
      receipt = checkAssignmentCertificate(JSON.stringify({ schema_version: "truth-harness.assignment-problem.v0", ...c.input }),
        JSON.stringify({ schema_version: "truth-harness.assignment-certificate.v0", ...evidence }));
      certified = receipt.objective;
    } else if (c.kind === "automata" && strict(evidence, ["word", "labels"])) {
      const graph = productGraph(c.input);
      const model = { schema_version: "truth-harness.automata-cost-instance.v0", ...c.input,
        claim: { kind: "least_cost", word: evidence.word, cost: claimed_answer } };
      receipt = checkAutomataCostApplicability(JSON.stringify(model),
        JSON.stringify({ schema_version: pricedSchema, ...graph, labels: evidence.labels }));
      certified = receipt.checks?.claim?.minimum_cost;
    } else return { replay: "invalid_shape" };
  } catch { return { replay: "invalid_evidence" }; }
  const binds = receipt.status === "accepted" && certified === claimed_answer;
  return { replay: receipt.status, receipt_binds_answer: binds,
    ...(c.proposed_answer ? { quote_refuted_by_receipt: binds && certified !== c.proposed_answer } : {}),
    receipt };
}

export function scoreDiscovery(image, planRaw, decisionsRaw, handoffRaw, submissionsRaw) {
  const handoffs = discoveryHandoffs(image, planRaw, decisionsRaw);
  assert.deepEqual(json(handoffRaw), handoffs);
  const packet = json(submissionsRaw);
  assert.ok(strict(packet, ["schema_version", "handoff_sha256", "bindings"]));
  assert.equal(packet.schema_version, schema("submissions"));
  assert.equal(packet.handoff_sha256, sha(handoffRaw));
  const replies = checkedRows(packet, handoffs.rows, "evidence_prompt_sha256", "handoff_id");
  const results = handoffs.rows.map(({ case_id, arm, selection, evidence_prompt_sha256 }, i) => {
    const c = suite.find(x => x.id === case_id);
    const result = evidence_prompt_sha256 === null ?
      { replay: replies[i] === null ? "not_applicable" : "unrequested_submission" } : replay(c, selection, replies[i]);
    return { case_id, arm, selection, receipt_binds_answer: false, ...result };
  });
  return { schema_version: schema("scores"), image, plan_sha256: handoffs.plan_sha256,
    decisions_sha256: handoffs.decisions_sha256, handoff_sha256: packet.handoff_sha256,
    proof_checker_backed: false, results };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  try {
    assert.equal(process.env.TRUTH_HARNESS_CONTAINER, "1", "Use the offline Docker benchmark workflow");
    const [mode, image, ...files] = process.argv.slice(2);
    assert.ok(Object.hasOwn({ plan: 0, handoff: 2, score: 4 }, mode) &&
      files.length === ({ plan: 0, handoff: 2, score: 4 })[mode] && files.filter(f => f === "-").length <= 1,
    "Usage: cs-verifier-discovery.mjs <plan|handoff|score> <image-id> [plan decisions [handoffs submissions]]");
    const input = [];
    for (const f of files) input.push(await boundedInput(f));
    const result = mode === "plan" ? discoveryPlan(image) : mode === "handoff" ?
      discoveryHandoffs(image, ...input) : scoreDiscovery(image, ...input);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.log(JSON.stringify({ schema_version: schema("error"), status: "invalid", error: error.message }));
    process.exitCode = 2;
  }
}
