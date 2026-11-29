import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const queryVersion = "truth-harness.disjoint-dag-cost-spectrum.v0";
const certificateVersion = "truth-harness.disjoint-dag-cost-spectrum-certificate.v0";
const maxBytes = 65536;
const maxVertices = 128;
const maxTerms = 1024;
const maxCoefficientUpdates = 1000000;
const index = z.number().int().min(0).max(maxVertices - 1);
const signedDecimal = limit => z.string().max(limit).regex(/^(?:0|-?[1-9][0-9]*)$/u);
const positiveDecimal = z.string().max(100).regex(/^[1-9][0-9]*$/u);
const costCeilingSchema = signedDecimal(132);
const querySchema = z.strictObject({
  schema_version: z.literal(queryVersion),
  vertex_count: z.number().int().min(1).max(maxVertices),
  sources: z.tuple([index, index]),
  targets: z.tuple([index, index]),
  edges: z.array(z.tuple([index, index, signedDecimal(128)])).max(8128)
});
const spectrumSchema = z.array(z.tuple([signedDecimal(132), positiveDecimal])).max(maxTerms);
const certificateSchema = z.strictObject({
  schema_version: z.literal(certificateVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  at_most: costCeilingSchema.optional(),
  independent: spectrumSchema,
  first_collision: z.array(z.tuple([index, spectrumSchema.min(1)])).max(maxVertices),
  disjoint: spectrumSchema
});

const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const report = details => ({
  schema_version: "truth-harness.disjoint-dag-cost-spectrum-report.v0",
  scope: "two-fixed-pairs-on-a-topologically-numbered-signed-DAG",
  proof_checker_backed: false,
  ...details
});

function readPacket(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxBytes) return;
  try {
    const decoded = schema.safeParse(parseUniqueJson(raw, { naturalNumbersOnly: true }));
    if (decoded.success) return decoded.data;
  } catch {
    return undefined;
  }
}

function graphRows({ vertex_count, sources, targets, edges }) {
  if ([...sources, ...targets].some(terminal => terminal >= vertex_count)) {
    return { failure: { condition: "terminal_out_of_range" } };
  }
  const forward = Array.from({ length: vertex_count }, () => []);
  const backward = Array.from({ length: vertex_count }, () => []);
  const seen = new Set();
  for (const [edge, [from, to, cost]] of edges.entries()) {
    if (from >= vertex_count || to >= vertex_count || from >= to) {
      return { failure: { condition: "invalid_topological_arc", edge, from, to } };
    }
    const key = from * vertex_count + to;
    if (seen.has(key)) return { failure: { condition: "duplicate_arc", edge, from, to } };
    seen.add(key);
    const weight = BigInt(cost);
    forward[from].push([to, weight]);
    backward[to].push([from, weight]);
  }
  return { forward, backward };
}

export {
  maxVertices as dagVertexLimit, index as dagVertexIndex, readPacket as readDagReplayPacket,
  maxBytes as dagPacketByteLimit, maxTerms as dagSpectrumTermLimit,
  maxCoefficientUpdates as dagCoefficientUpdateLimit,
  costCeilingSchema as dagCostCeilingSchema, signedDecimal as dagSignedDecimal
};

export function inspectDisjointDagQuery(raw) {
  const query = readPacket(raw, querySchema);
  if (!query) return { error: "invalid_query_shape" };
  return { query, query_sha256: sha256(raw), graph: graphRows(query) };
}

export function reweightDagAtMost(query, { forward }, threshold) {
  const potential = forward.map(() => 0n);
  for (const [from, arcs] of forward.entries()) {
    for (const [to, weight] of arcs) {
      const via = potential[from] + weight;
      if (via < potential[to]) potential[to] = via;
    }
  }

  const backward = forward.map(() => []);
  const reduced = forward.map((arcs, from) => arcs.map(([to, weight, ...metadata]) => {
    const cost = weight + potential[from] - potential[to];
    if (cost < 0n) throw new Error("invalid_reduced_cost");
    backward[to].push([from, cost, ...metadata]);
    return [to, cost, ...metadata];
  }));
  const offset = query.sources.reduce((sum, source) => sum + potential[source], 0n) -
    query.targets.reduce((sum, target) => sum + potential[target], 0n);
  return { graph: { forward: reduced, backward }, offset, maximum: BigInt(threshold) + offset };
}

class SpectrumLimit extends Error {}

function orderedTerms(row, offset) {
  return [...row].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([cost, count]) => [String(cost - offset), String(count)]);
}

function checkNonnegative(row) {
  for (const count of row.values()) {
    if (count < 0n) throw new Error("negative_spectrum_coefficient");
  }
}

function computeSpectra(query, { forward, backward }, work, { maximum, offset = 0n } = {}) {
  if (maximum !== undefined && maximum < 0n) return { independent: [], first_collision: [], disjoint: [] };
  const { sources, targets } = query;
  const vertices = [...forward.keys()];

  function addTerm(row, exponent, delta) {
    work.coefficient_updates++;
    if (work.coefficient_updates > maxCoefficientUpdates) throw new SpectrumLimit("coefficient_update_budget");
    if (maximum !== undefined && exponent > maximum) {
      work.pruned_by_cost++;
      return;
    }
    const value = (row.get(exponent) ?? 0n) + delta;
    if (value === 0n) row.delete(exponent);
    else row.set(exponent, value);
    work.peak_support = Math.max(work.peak_support, row.size);
    if (row.size > work.term_budget) throw new SpectrumLimit("term_budget");
  }

  function pathSums(start, reverse = false) {
    work.path_runs++;
    const rows = vertices.map(() => new Map());
    rows[start].set(0n, 1n);
    work.peak_support = Math.max(work.peak_support, 1);
    const graph = reverse ? backward : forward;
    const step = reverse ? -1 : 1;
    for (let from = start; from >= 0 && from < graph.length; from += step) {
      for (const [to, cost] of graph[from]) {
        for (const [prior, count] of rows[from]) addTerm(rows[to], prior + cost, count);
      }
    }
    return rows;
  }

  function multiply(left, right) {
    const result = new Map();
    for (const [x, countX] of left) {
      for (const [y, countY] of right) addTerm(result, x + y, countX * countY);
    }
    return result;
  }

  function subtract(target, removal) {
    for (const [cost, count] of removal) addTerm(target, cost, -count);
  }

  const [leftPrefixes, rightPrefixes] = sources.map(source => pathSums(source));
  const [leftSuffixes, rightSuffixes] = targets.map(target => pathSums(target, true));
  const independent = multiply(leftPrefixes[targets[0]], rightPrefixes[targets[1]]);
  const disjoint = new Map(independent);
  const partitions = [];
  for (const vertex of vertices) {
    if (![leftPrefixes, rightPrefixes, leftSuffixes, rightSuffixes].every(rows => rows[vertex].size)) continue;
    work.common_vertices++;
    const firstHere = multiply(leftPrefixes[vertex], rightPrefixes[vertex]);
    for (const { prefix, onward } of partitions) {
      const tails = onward[vertex];
      if (tails.size) subtract(firstHere, multiply(prefix, multiply(tails, tails)));
    }
    checkNonnegative(firstHere);
    if (!firstHere.size) continue;
    const contribution = multiply(firstHere, multiply(leftSuffixes[vertex], rightSuffixes[vertex]));
    subtract(disjoint, contribution);
    partitions.push({ vertex, prefix: firstHere, onward: pathSums(vertex), contribution });
  }
  checkNonnegative(disjoint);
  return {
    independent: orderedTerms(independent, offset),
    first_collision: partitions.filter(({ contribution }) => contribution.size)
      .map(({ vertex, contribution }) => [vertex, orderedTerms(contribution, offset)]),
    disjoint: orderedTerms(disjoint, offset)
  };
}

export function replayDisjointDagSpectrum(queryRaw, certificateRaw, { termBudget = maxTerms, atMost } = {}) {
  if (!Number.isInteger(termBudget) || termBudget < 1 || termBudget > maxTerms) {
    return report({ status: "invalid", error: "invalid_term_budget" });
  }
  if (atMost !== undefined && !costCeilingSchema.safeParse(atMost).success) {
    return report({ status: "invalid", error: "invalid_cost_ceiling" });
  }
  const input = inspectDisjointDagQuery(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;

  let submitted;
  const context = { query_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (graph.failure) return reject(graph.failure);
  if (certificateRaw !== undefined) {
    submitted = readPacket(certificateRaw, certificateSchema);
    if (!submitted) return report({ status: "invalid", ...context, error: "invalid_certificate_shape" });
    context.certificate_sha256 = sha256(certificateRaw);
    if (submitted.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });
    if (atMost !== undefined && submitted.at_most !== atMost) return reject({ condition: "cost_ceiling_mismatch" });
  }

  const work = { term_budget: termBudget, peak_support: 0, coefficient_updates: 0, path_runs: 0, common_vertices: 0 };
  const threshold = atMost ?? submitted?.at_most;
  let computed;
  try {
    if (threshold === undefined) computed = computeSpectra(query, graph, work);
    else {
      const reduced = reweightDagAtMost(query, graph, threshold);
      context.cost_ceiling = { at_most: threshold, shift: String(reduced.offset), reduced_at_most: String(reduced.maximum) };
      work.pruned_by_cost = 0;
      work.reweight_arc_checks = 2 * query.edges.length;
      computed = computeSpectra(query, reduced.graph, work, reduced);
    }
  } catch (error) {
    if (error instanceof SpectrumLimit) return report({ status: "limited", ...context, reason: error.message, work });
    if (error.message !== "negative_spectrum_coefficient" && error.message !== "invalid_reduced_cost") throw error;
    return report({ status: "invalid", ...context, error: error.message });
  }

  const certificate = { schema_version: certificateVersion, query_sha256,
    ...(threshold === undefined ? {} : { at_most: threshold }), ...computed };
  const canonical = JSON.stringify(certificate);
  if (Buffer.byteLength(canonical, "utf8") > maxBytes) {
    return report({ status: "limited", ...context, reason: "certificate_byte_budget", work });
  }
  if (submitted) {
    for (const field of ["independent", "first_collision", "disjoint"]) {
      if (!isDeepStrictEqual(submitted[field], computed[field])) {
        return reject({ condition: "spectrum_mismatch", field });
      }
    }
  }

  const pair_count = computed.disjoint.reduce((sum, [, count]) => sum + BigInt(count), 0n).toString();
  const first = computed.disjoint[0];
  return report({
    status: "accepted", ...context, certificate_sha256: context.certificate_sha256 ?? sha256(canonical),
    ...(threshold === undefined ? { pair_count } : { pair_count_at_or_below: pair_count }), work,
    ...(first ? { conclusion: "optimal", objective: first[0], optimal_count: first[1] } :
      threshold === undefined ? { conclusion: "infeasible" } :
        { conclusion: "no-pair-at-or-below", lower_bound: String(BigInt(threshold) + 1n) }),
    certificate
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const options = {};
  const flags = new Map([["--term-budget", "termBudget"], ["--at-most", "atMost"]]);
  while (flags.has(args[0]) && options[flags.get(args[0])] === undefined) {
    const name = flags.get(args.shift());
    const value = args.shift() ?? "";
    options[name] = name === "termBudget" ? (/^[1-9][0-9]*$/u.test(value) ? Number(value) : NaN) : value;
  }
  let result;
  if (args.length < 1 || args.length > 2 || args.some(arg => arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid",
      error: "Usage: disjoint-dag-cost-spectrum.mjs [--term-budget integer] [--at-most integer] <query.json|-> [certificate.json|-]" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      const certificate = args.length === 2 ? await boundedInput(args[1]) : undefined;
      result = replayDisjointDagSpectrum(query, certificate, options);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
