import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const requestVersion = "truth-harness.weighted-path-certificate.v0";
const reportVersion = "truth-harness.weighted-path-certificate-report.v0";
const vertexLimit = 4096;
const index = z.number().int().min(0).max(vertexLimit - 1);
const cost = z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u);
const labelSchema = z.strictObject({ distance: cost, rank: index });
const requestSchema = z.strictObject({
  schema_version: z.literal(requestVersion),
  vertex_count: z.number().int().min(1).max(vertexLimit),
  source: index,
  edges: z.array(z.tuple([index, index, cost])).max(8192),
  labels: z.array(labelSchema.nullable()).max(vertexLimit)
});
const report = fields => ({
  schema_version: reportVersion,
  scope: "nonnegative-integer-weight-distance-certificate-conditions",
  proof_checker_backed: false,
  ...fields
});

function rejectUnknownFields(value, shape, path) {
  if (value && typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).some(key => !Object.hasOwn(shape, key))) {
    throw new Error(`Invalid weighted path certificate at ${path} (unrecognized_keys)`);
  }
}

export function isWeightedPathLabelArray(value) {
  return Array.isArray(value) && value.length <= vertexLimit && value.every(label => label === null
    || (label && typeof label === "object" && !Array.isArray(label)
      && Object.keys(label).length === 2 && Object.hasOwn(label, "distance") && Object.hasOwn(label, "rank")
      && typeof label.distance === "string" && typeof label.rank === "number"
      && labelSchema.safeParse(label).success));
}

function readRequest(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > 65536) {
    throw new Error("Expected certificate JSON text of at most 65536 bytes");
  }
  const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
  rejectUnknownFields(value, requestSchema.shape, "$");
  if (Array.isArray(value?.labels)) {
    for (const [i, label] of value.labels.entries()) rejectUnknownFields(label, labelSchema.shape, `labels.${i}`);
  }
  const parsed = requestSchema.safeParse(value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`Invalid weighted path certificate at ${first.path.join(".") || "$"} (${first.code})`);
  }
  const input = parsed.data;
  if (input.labels.length !== input.vertex_count) throw new Error("labels must have one entry per vertex");
  if (input.source >= input.vertex_count) throw new Error("source must be a vertex");
  for (const [i, [from, to]] of input.edges.entries()) {
    if (from >= input.vertex_count || to >= input.vertex_count) throw new Error(`edges.${i} must name existing vertices`);
  }
  return input;
}

function checkRequest({ vertex_count, source, edges, labels }, requestHash, predecessorEdges) {
  const context = { request_sha256: requestHash,
    vertex_count, edge_count: edges.length, source };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (labels[source]?.distance !== "0") {
    return reject({ condition: "source_zero", vertex: source, label: labels[source], expected_distance: "0" });
  }

  const distances = labels.map(label => label === null ? null : BigInt(label.distance));
  const rankedPredecessor = new Uint8Array(vertex_count);
  for (const [edge_index, [from, to, weight]] of edges.entries()) {
    if (distances[from] === null) continue;
    const bound = distances[from] + BigInt(weight);
    if (distances[to] === null || distances[to] > bound) {
      return reject({ condition: "edge_bound", reason: distances[to] === null ? "unlabeled_successor" : "bound_exceeded",
        edge_index, from, to, weight, from_label: labels[from], label: labels[to], upper_bound: String(bound) });
    }
    if (distances[to] === bound && labels[from].rank < labels[to].rank) {
      if (predecessorEdges && !rankedPredecessor[to] && to !== source) predecessorEdges[to] = edge_index;
      rankedPredecessor[to] = 1;
    }
  }

  let labeled_count = 0;
  for (const [vertex, label] of labels.entries()) {
    if (label === null) continue;
    if (vertex !== source && !rankedPredecessor[vertex]) {
      return reject({ condition: "ranked_tight_predecessor", vertex, label });
    }
    labeled_count += 1;
  }
  return report({ status: "accepted", ...context, labeled_count, unlabeled_count: vertex_count - labeled_count });
}

export function inspectWeightedPathCertificate(raw, { withPredecessors = false } = {}) {
  const request = readRequest(raw);
  const predecessors = withPredecessors ? Array(request.vertex_count).fill(null) : undefined;
  const verdict = checkRequest(request, createHash("sha256").update(raw).digest("hex"), predecessors);
  return verdict.status === "accepted" && predecessors
    ? { request, report: verdict, predecessor_edge_indices: predecessors }
    : { request, report: verdict };
}

export function checkWeightedPathCertificate(raw) {
  return inspectWeightedPathCertificate(raw).report;
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0].startsWith("--")) {
      throw new Error("Usage: weighted-path-certificate.mjs <request.json|->");
    }
    const result = checkWeightedPathCertificate(await boundedInput(args[0]));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === "accepted" ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify(report({ status: "invalid", error: error.message }), null, 2));
    process.exitCode = 2;
  }
}
