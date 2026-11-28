import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { checkAutomataCostApplicability, inspectAutomataCostQuery, isAutomataCostClaim } from "./automata-cost-applicability.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { isWeightedPathLabelArray } from "./weighted-path-certificate.mjs";

const maxBytes = 65536;
const weightedVersion = "truth-harness.weighted-path-certificate.v0";
const submissionVersion = "truth-harness.automata-cost-handoff-submission.v0";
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

function readSubmission(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxBytes) return null;
  const fields = ["schema_version", "query_sha256", "graph_sha256", "labels", "claim"];
  const isHash = value => typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).length !== fields.length || !fields.every(key => Object.hasOwn(value, key)) ||
        value.schema_version !== submissionVersion || !isHash(value.query_sha256) ||
        !isHash(value.graph_sha256) || !isWeightedPathLabelArray(value.labels)
        || !isAutomataCostClaim(value.claim)) return null;
    return value;
  } catch { return null; }
}

export function replayAutomataCostHandoff(queryRaw, submissionRaw) {
  const { input, outcome } = prepare(queryRaw);
  if (outcome.status !== "ready") return outcome;
  const { query_sha256, graph_sha256 } = outcome;
  const submission = readSubmission(submissionRaw);
  if (!submission) return report({ status: "invalid", query_sha256, graph_sha256, error: "invalid_submission" });
  const binding = { query_sha256, graph_sha256, submission_sha256: sha(submissionRaw) };
  if (submission.query_sha256 !== query_sha256) {
    return report({ status: "rejected", ...binding, error: "query_digest_mismatch" });
  }
  if (submission.graph_sha256 !== graph_sha256) {
    return report({ status: "rejected", ...binding, error: "graph_digest_mismatch" });
  }

  const { schema_version: _, ...model } = input.model;
  const modelRaw = JSON.stringify({ schema_version: "truth-harness.automata-cost-instance.v0", ...model,
    claim: submission.claim });
  const certificateRaw = certificate(input.graph, submission.labels);
  if (Buffer.byteLength(modelRaw) > maxBytes || Buffer.byteLength(certificateRaw) > maxBytes) {
    return report({ status: "invalid", ...binding, error: "replay_input_exceeds_byte_limit" });
  }
  const instance = checkAutomataCostApplicability(modelRaw, certificateRaw);
  return report({ status: instance.status === "accepted" ? "replayed" : instance.status,
    ...binding, model_sha256: sha(modelRaw), certificate_sha256: sha(certificateRaw), steps: steps(), instance });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...args] = process.argv.slice(2);
  let result;
  if (!((mode === "plan" && args.length === 1) || (mode === "replay" && args.length === 2))
      || args.some(a => a.startsWith("--")) || args.filter(a => a === "-").length > 1) {
    result = report({ status: "invalid",
      error: "Usage: automata-cost-handoff.mjs plan <query.json|-> OR replay <query.json|-> <submission.json|->" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      result = mode === "plan" ? planAutomataCostHandoff(query)
        : replayAutomataCostHandoff(query, await boundedInput(args[1]));
    } catch { result = report({ status: "invalid", error: "input_read_failed" }); }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "ready" || result.status === "replayed" ? 0 : result.status === "invalid" ? 2 : 1;
}
