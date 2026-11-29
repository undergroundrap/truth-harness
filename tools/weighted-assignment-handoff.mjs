import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { inspectWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const maxBytes = 65536;
const maxVertices = 4096;
const maxAssignments = 64;
const vertex = z.number().int().min(0).max(maxVertices - 1);
const index = z.number().int().min(0).max(maxAssignments - 1);
const vertices = z.array(vertex).min(1).max(maxAssignments);
const weight = z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u);
const price = z.string().regex(/^(?:0|-?[1-9][0-9]{0,127})$/u);
const graphSchema = z.strictObject({
  vertex_count: z.number().int().min(1).max(maxVertices),
  edges: z.array(z.tuple([vertex, vertex, weight])).max(8192),
});
const querySchema = z.strictObject({
  schema_version: z.literal("truth-harness.weighted-assignment-handoff-query.v0"),
  graph: graphSchema, source_vertices: vertices, target_vertices: vertices,
});
const digest = z.string().regex(/^[0-9a-f]{64}$/u);
const submissionFields = { query_sha256: digest, problem_json: z.string(), certificate_json: z.string() };
const compactVersion = "truth-harness.weighted-assignment-handoff-submission.v1";
const submissionV0 = z.strictObject({
  schema_version: z.literal("truth-harness.weighted-assignment-handoff-submission.v0"), ...submissionFields,
  distance_requests_json: z.array(z.string()).max(maxAssignments),
});
const submissionV1 = z.strictObject({
  schema_version: z.literal(compactVersion), ...submissionFields,
  distance_labels_json: z.array(z.string()).max(maxAssignments),
});
const distanceLabelSchema = z.strictObject({ distance: weight, rank: vertex });
const labelsSchema = z.strictObject({
  schema_version: z.literal("truth-harness.weighted-assignment-handoff-labels.v1"),
  query_sha256: digest, graph_sha256: digest, source: vertex,
  labels: z.array(z.unknown()).max(maxVertices),
});
const problemVersion = "truth-harness.assignment-problem.v0";
const problemSchema = z.strictObject({
  schema_version: z.literal(problemVersion),
  size: z.number().int().min(1).max(maxAssignments),
  edges: z.array(z.tuple([index, index, price])).max(maxAssignments ** 2),
});

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.weighted-assignment-handoff-report.v0",
  scope: "independent-nonnegative-distances-to-square-assignment",
  proof_checker_backed: false,
  ...fields,
});
const ownsOnly = (x, shape) => x && typeof x === "object" && !Array.isArray(x)
  && Object.keys(x).every(k => Object.hasOwn(shape,k));
function read(raw, ...schemas) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > maxBytes) return null;
  try {
    const data = parseUniqueJson(raw, { naturalNumbersOnly: true });
    const schema = schemas.find(candidate => candidate.shape.schema_version.safeParse(data?.schema_version).success);
    if (!schema || !ownsOnly(data,schema.shape) || (schema === querySchema && !ownsOnly(data.graph,graphSchema.shape))) return null;
    const parsed = schema.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function orderedEdges(edges) {
  return [...edges].sort((a,b) => a[0]-b[0] || a[1]-b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
}
function graphKey({ vertex_count, edges }) {
  return JSON.stringify({ vertex_count, edges: orderedEdges(edges) });
}
function readAssignmentProblem(raw) {
  const problem = read(raw, problemSchema);
  if (!problem) return null;
  const pairs = new Set();
  for (const [row,column] of problem.edges) {
    const pair = row * maxAssignments + column;
    if (row >= problem.size || column >= problem.size || pairs.has(pair)) return null;
    pairs.add(pair);
  }
  return problem;
}

function prepare(queryRaw) {
  const query = read(queryRaw, querySchema);
  if (!query) return { failure: report({ status: "invalid", error: "invalid_query" }) };
  const { graph, source_vertices, target_vertices } = query;
  const query_sha256 = sha(queryRaw);
  if (source_vertices.length !== target_vertices.length ||
      [source_vertices,target_vertices].some(xs => new Set(xs).size !== xs.length) ||
      [...source_vertices,...target_vertices].some(v => v >= graph.vertex_count) ||
      graph.edges.some(([u,v]) => u >= graph.vertex_count || v >= graph.vertex_count)) {
    return { failure: report({ status: "invalid", query_sha256, error: "invalid_query_dimensions" }) };
  }
  const graph_key = graphKey(graph);
  return { query, graph_key, binding: { query_sha256, graph_sha256: sha(graph_key) } };
}

export function planWeightedAssignmentHandoff(queryRaw) {
  const { query, binding, failure } = prepare(queryRaw);
  if (failure) return failure;
  const { graph, source_vertices, target_vertices } = query;
  return report({ status: "ready", ...binding, graph, source_vertices, target_vertices,
    distance_request_count: source_vertices.length, packet_byte_limit: maxBytes });
}

function expandLabels(raw, graph, binding) {
  const packet = read(raw,labelsSchema);
  if (!packet) return { status: "invalid", error: "invalid_distance_labels" };
  const { source, labels } = packet;
  const detail = { source, labels_sha256: sha(raw) };
  if (packet.query_sha256 !== binding.query_sha256) return { status: "rejected", error: "labels_query_digest_mismatch", detail };
  if (packet.graph_sha256 !== binding.graph_sha256) return { status: "rejected", error: "labels_graph_digest_mismatch", detail };

  // Do not let reconstruction coerce an invalid raw value into a null label.
  if (!labels.every(label => label === null ||
      (ownsOnly(label,distanceLabelSchema.shape) && distanceLabelSchema.safeParse(label).success))) {
    return { status: "invalid", error: "invalid_distance_labels", detail };
  }
  const requestRaw = JSON.stringify({ schema_version: "truth-harness.weighted-path-certificate.v0",
    ...graph, source, labels });
  if (Buffer.byteLength(requestRaw) > maxBytes) {
    return { status: "invalid", error: "reconstructed_distance_request_exceeds_byte_limit", detail };
  }
  return { requestRaw, detail };
}

export function replayWeightedAssignmentHandoff(queryRaw, submissionRaw) {
  const { query, graph_key, binding, failure } = prepare(queryRaw);
  if (failure) return failure;
  const submission = read(submissionRaw, submissionV0, submissionV1);
  if (!submission) return report({ status: "invalid", ...binding, error: "invalid_submission" });
  const compact = submission.schema_version === compactVersion;
  const context = { ...(compact ? { schema_version: "truth-harness.weighted-assignment-handoff-report.v1" } : {}),
    ...binding, submission_sha256: sha(submissionRaw) };
  const fail = (status, error, detail = {}) => report({ status, ...context, error, ...detail });
  if (submission.query_sha256 !== binding.query_sha256) return fail("rejected","query_digest_mismatch");
  const { source_vertices, target_vertices } = query;
  const size = source_vertices.length;
  const inputs = compact ? submission.distance_labels_json : submission.distance_requests_json;
  if (inputs.length !== size) return fail("rejected","distance_source_count_mismatch");

  const distances = new Map();
  for (const [request_index,raw] of inputs.entries()) {
    const expanded = compact ? expandLabels(raw,query.graph,binding) : { requestRaw: raw };
    const detail = { request_index, ...expanded.detail };
    if (expanded.error) return fail(expanded.status,expanded.error,detail);
    let checked;
    try {
      checked = inspectWeightedPathCertificate(expanded.requestRaw);
    } catch {
      return fail("invalid","invalid_distance_request",detail);
    }
    const { source, labels } = checked.request;
    if (!source_vertices.includes(source)) return fail("rejected","unexpected_distance_source",{ ...detail, source });
    if (distances.has(source)) return fail("rejected","duplicate_distance_source",{ ...detail, source });
    if (!compact && graphKey(checked.request) !== graph_key) return fail("rejected","distance_graph_mismatch",{ request_index, source });
    if (checked.report.status !== "accepted") {
      return fail("rejected","distance_certificate_rejected",{ ...detail, source, distance_receipt: checked.report });
    }
    distances.set(source,{ labels, receipt: checked.report, labels_sha256: expanded.detail?.labels_sha256 });
  }

  // Edge prices come only from the accepted receipt for their declared row.
  const edges = source_vertices.flatMap((source,row) => {
    const { labels } = distances.get(source);
    return target_vertices.flatMap((target,column) => labels[target] === null ? [] : [[row,column,labels[target].distance]]);
  });
  const assignment_problem = { schema_version: problemVersion, size, edges };
  const supplied = readAssignmentProblem(submission.problem_json);
  if (!supplied) return fail("invalid","invalid_assignment_problem");
  const derivedRaw = JSON.stringify(assignment_problem);
  const derived_problem_sha256 = sha(derivedRaw);
  if (JSON.stringify({ schema_version: supplied.schema_version, size: supplied.size, edges: orderedEdges(supplied.edges) }) !== derivedRaw) {
    return fail("rejected","assignment_problem_mismatch",{ derived_problem_sha256, problem_sha256: sha(submission.problem_json) });
  }
  const assignment = checkAssignmentCertificate(submission.problem_json, submission.certificate_json);
  if (assignment.status !== "accepted") return fail(assignment.status,"assignment_certificate_not_accepted",{ assignment });
  const distance_receipts = source_vertices.map(source => distances.get(source).receipt);
  const labelBindings = compact ? { distance_inputs: source_vertices.map(source => {
    const { labels_sha256, receipt } = distances.get(source);
    return { source, labels_sha256, request_sha256: receipt.request_sha256 };
  }) } : {};
  return report({ status: "replayed", ...context, derived_problem_sha256, assignment_problem,
    distance_receipts, ...labelBindings, assignment });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode,...args] = process.argv.slice(2);
  let result;
  if (!((mode === "plan" && args.length === 1) || (mode === "replay" && args.length === 2)) ||
      args.some(a => a.startsWith("--")) || args.filter(a => a === "-").length > 1) {
    result = report({ status: "invalid",
      error: "Usage: weighted-assignment-handoff.mjs plan <query.json|-> OR replay <query.json|-> <submission.json|->" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      result = mode === "plan" ? planWeightedAssignmentHandoff(query) :
        replayWeightedAssignmentHandoff(query,await boundedInput(args[1]));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result,null,2));
  process.exitCode = ["ready","replayed"].includes(result.status) ? 0 : result.status === "invalid" ? 2 : 1;
}
