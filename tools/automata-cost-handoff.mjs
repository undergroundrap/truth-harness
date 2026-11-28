import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { checkAutomataCostApplicability, inspectAutomataCostQuery, isAutomataCostClaim } from "./automata-cost-applicability.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { inspectWeightedPathCertificate, isWeightedPathLabelArray } from "./weighted-path-certificate.mjs";

const maxBytes = 65536;
const weightedVersion = "truth-harness.weighted-path-certificate.v0";
const submissionVersion = "truth-harness.automata-cost-handoff-submission.v0";
const labelsVersion = "truth-harness.automata-cost-handoff-labels.v0";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.automata-cost-handoff-report.v0",
  scope: "original-automata-query-with-checked-weighted-path-binding",
  proof_checker_backed: false,
  ...fields,
});
const steps = () => [
  { id: "product_graph", requires: [] },
  { id: "weighted_distances", requires: ["product_graph"] },
  { id: "original_claim", requires: ["product_graph", "weighted_distances"] },
];
const certificate = (graph, labels) => JSON.stringify({ schema_version: weightedVersion, ...graph, labels });

function prepare(queryRaw) {
  const input = inspectAutomataCostQuery(queryRaw);
  if (!input.graph) {
    const { status, model_sha256: query_sha256, error, checks } = input;
    return { outcome: report({ status, ...(query_sha256 ? { query_sha256 } : {}),
      ...(error ? { error } : {}), ...(checks ? { checks } : {}) }) };
  }
  const { graph, mismatch_vertices, checks } = input;
  const query_sha256 = sha(queryRaw);
  const graph_sha256 = sha(JSON.stringify(graph));
  // Even an all-null label envelope must fit before we can hand off the graph.
  if (Buffer.byteLength(certificate(graph, Array(graph.vertex_count).fill(null))) > maxBytes) {
    return { outcome: report({ status: "declined", query_sha256, graph_sha256, checks,
      error: "product_graph_exceeds_certificate_byte_limit" }) };
  }
  return { input, outcome: report({ status: "ready", query_sha256, graph_sha256, graph, mismatch_vertices, checks,
    certificate_byte_limit: maxBytes, steps: steps(),
    needs: "a weighted distance label array and a candidate claim about the original machines" }) };
}

export function planAutomataCostHandoff(queryRaw) {
  return prepare(queryRaw).outcome;
}

function readEvidence(raw, version) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxBytes) return null;
  const withClaim = version === submissionVersion;
  const fields = ["schema_version", "query_sha256", "graph_sha256", "labels"];
  if (withClaim) fields.push("claim");
  const isHash = value => typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).length !== fields.length || !fields.every(key => Object.hasOwn(value, key)) ||
        value.schema_version !== version || !isHash(value.query_sha256) ||
        !isHash(value.graph_sha256) || !isWeightedPathLabelArray(value.labels)
        || (withClaim && !isAutomataCostClaim(value.claim))) return null;
    return value;
  } catch { return null; }
}

function bindEvidence(queryRaw, evidenceRaw, version) {
  const { input, outcome } = prepare(queryRaw);
  if (outcome.status !== "ready") return { failure: outcome };
  const { query_sha256, graph_sha256 } = outcome;
  const evidence = readEvidence(evidenceRaw, version);
  const withClaim = version === submissionVersion;
  if (!evidence) return { failure: report({ status: "invalid", query_sha256, graph_sha256,
    error: withClaim ? "invalid_submission" : "invalid_labels" }) };
  const binding = { query_sha256, graph_sha256, [withClaim ? "submission_sha256" : "labels_sha256"]: sha(evidenceRaw) };
  if (evidence.query_sha256 !== query_sha256) {
    return { failure: report({ status: "rejected", ...binding, error: "query_digest_mismatch" }) };
  }
  if (evidence.graph_sha256 !== graph_sha256) {
    return { failure: report({ status: "rejected", ...binding, error: "graph_digest_mismatch" }) };
  }
  return { input, evidence, binding };
}

export function replayAutomataCostHandoff(queryRaw, submissionRaw) {
  const { input, evidence, binding, failure } = bindEvidence(queryRaw, submissionRaw, submissionVersion);
  if (failure) return failure;
  const { schema_version: _, ...model } = input.model;
  const modelRaw = JSON.stringify({ schema_version: "truth-harness.automata-cost-instance.v0", ...model,
    claim: evidence.claim });
  const certificateRaw = certificate(input.graph, evidence.labels);
  if (Buffer.byteLength(modelRaw) > maxBytes || Buffer.byteLength(certificateRaw) > maxBytes) {
    return report({ status: "invalid", ...binding, error: "replay_input_exceeds_byte_limit" });
  }
  const instance = checkAutomataCostApplicability(modelRaw, certificateRaw);
  return report({ status: instance.status === "accepted" ? "replayed" : instance.status,
    ...binding, model_sha256: sha(modelRaw), certificate_sha256: sha(certificateRaw), steps: steps(), instance });
}

function recoverClaim(input, checked) {
  const { graph, model, mismatch_vertices } = input;
  const { labels, edges } = checked.request;
  let target_vertex = null, best = null;
  for (const vertex of mismatch_vertices) {
    if (labels[vertex] === null) continue;
    const cost = BigInt(labels[vertex].distance);
    if (best === null || cost < best) {
      best = cost;
      target_vertex = vertex;
    }
  }
  if (target_vertex === null) {
    return { claim: { kind: "no_distinguishing_word" }, target_vertex, path_edge_indices: [] };
  }

  const path_edge_indices = [];
  for (let v = target_vertex; v !== graph.source;) {
    const edgeIndex = checked.predecessor_edge_indices[v];
    const edge = edges[edgeIndex];
    if (!edge || edge[1] !== v || path_edge_indices.length >= graph.vertex_count - 1) return null;
    path_edge_indices.push(edgeIndex);
    v = edge[0];
  }
  path_edge_indices.reverse();
  // The product has exactly one edge per pair and symbol, in alphabet order.
  const word = path_edge_indices.map(i => model.alphabet[i % model.alphabet.length]);
  return { claim: { kind: "least_cost", word, cost: String(best) }, target_vertex, path_edge_indices };
}

export function recoverAutomataCostHandoff(queryRaw, labelsRaw) {
  const { input, evidence, binding, failure } = bindEvidence(queryRaw, labelsRaw, labelsVersion);
  if (failure) return failure;
  let checked;
  try {
    checked = inspectWeightedPathCertificate(certificate(input.graph, evidence.labels), { withPredecessors: true });
  } catch { return report({ status: "invalid", ...binding, error: "invalid_weighted_certificate" }); }
  if (checked.report.status !== "accepted") {
    return report({ status: "rejected", ...binding, error: "weighted_certificate_rejected",
      weighted_certificate: checked.report });
  }
  const recovered = recoverClaim(input, checked);
  if (!recovered) return report({ status: "unverified", ...binding, error: "missing_checked_predecessor_chain" });
  const { query_sha256, graph_sha256 } = binding;
  const submission_json = JSON.stringify({ schema_version: submissionVersion, query_sha256, graph_sha256,
    labels: evidence.labels, claim: recovered.claim });
  const replay = replayAutomataCostHandoff(queryRaw, submission_json);
  if (replay.status !== "replayed") {
    return report({ status: replay.status, ...binding, error: "recovered_claim_not_replayed", replay });
  }
  return report({ status: "recovered", ...binding, ...recovered, submission_json, replay });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...args] = process.argv.slice(2);
  let result;
  if (!((mode === "plan" && args.length === 1) || (["recover","replay"].includes(mode) && args.length === 2))
      || args.some(a => a.startsWith("--")) || args.filter(a => a === "-").length > 1) {
    result = report({ status: "invalid",
      error: "Usage: automata-cost-handoff.mjs plan <query.json|-> OR recover <query.json|-> <labels.json|-> OR replay <query.json|-> <submission.json|->" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      result = mode === "plan" ? planAutomataCostHandoff(query)
        : (mode === "recover" ? recoverAutomataCostHandoff : replayAutomataCostHandoff)(query, await boundedInput(args[1]));
    } catch { result = report({ status: "invalid", error: "input_read_failed" }); }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = ["ready","recovered","replayed"].includes(result.status) ? 0 : result.status === "invalid" ? 2 : 1;
}
