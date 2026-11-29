import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import {
  dagCoefficientUpdateLimit, dagCostCeilingSchema, dagPacketByteLimit, dagSignedDecimal,
  dagSpectrumTermLimit, dagVertexIndex, dagVertexLimit,
  readDagReplayPacket, reweightDagAtMost
} from "./disjoint-dag-cost-spectrum.mjs";

const queryVersion = "truth-harness.three-route-spectrum.v0";
const certificateVersion = "truth-harness.three-route-spectrum-certificate.v0";
const labels = [0, 1, 2];
const collisionMasks = [3, 5, 6, 7];
const terminals = z.tuple([dagVertexIndex, dagVertexIndex, dagVertexIndex]);
// A simple DAG has at most 2^(n-2) paths for a fixed distinct endpoint pair.
const countDigits = ((1n << BigInt(labels.length * (dagVertexLimit - 2))) - 1n).toString().length;
const spectrumSchema = z.array(z.tuple([dagCostCeilingSchema, z.string().max(countDigits).regex(/^[1-9][0-9]*$/u)]))
  .max(dagSpectrumTermLimit);
const querySchema = z.strictObject({
  schema_version: z.literal(queryVersion),
  vertex_count: z.number().int().min(1).max(dagVertexLimit),
  sources: terminals,
  targets: terminals,
  edges: z.array(z.tuple([dagVertexIndex, dagVertexIndex, dagSignedDecimal(128),
    z.number().int().min(1).max(7)])).max(dagVertexLimit * (dagVertexLimit - 1) / 2)
});
const certificateSchema = z.strictObject({
  schema_version: z.literal(certificateVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  at_most: dagCostCeilingSchema.optional(),
  independent: spectrumSchema,
  first_collision: z.array(z.tuple([dagVertexIndex, z.union(collisionMasks.map(mask => z.literal(mask))),
    spectrumSchema.min(1)])).max(collisionMasks.length * dagVertexLimit),
  disjoint: spectrumSchema
});
const hash = raw => createHash("sha256").update(raw).digest("hex");
const report = details => ({
  schema_version: "truth-harness.three-route-spectrum-report.v0",
  scope: "three-fixed-commodity-pairs-on-a-topologically-numbered-signed-DAG",
  proof_checker_backed: false,
  ...details
});

function graphRows({ vertex_count, sources, targets, edges }) {
  if ([...sources, ...targets].some(vertex => vertex >= vertex_count)) {
    return { failure: { condition: "terminal_out_of_range" } };
  }
  const forward = Array.from({ length: vertex_count }, () => []);
  const seen = new Set();
  for (const [edge, [from, to, cost, mask]] of edges.entries()) {
    if (from >= vertex_count || to >= vertex_count || from >= to) {
      return { failure: { condition: "invalid_topological_arc", edge, from, to } };
    }
    const key = from * vertex_count + to;
    if (seen.has(key)) return { failure: { condition: "duplicate_arc", edge, from, to } };
    seen.add(key);
    forward[from].push([to, BigInt(cost), mask]);
  }
  return { forward };
}

export function inspectThreeRouteQuery(raw) {
  const query = readDagReplayPacket(raw, querySchema);
  if (!query) return { error: "invalid_query_shape" };
  return { query, query_sha256: hash(raw), graph: graphRows(query) };
}

function maskedForward(forward, label) {
  return forward.map(row => row.filter(([, , mask]) => mask & (1 << label))
    .map(([to, cost]) => [to, cost]));
}

function reweightBySuffix(query, { forward }, threshold, work) {
  const perCommodity = [];
  let offset = 0n;
  for (const [label, target] of query.targets.entries()) {
    const allowed = maskedForward(forward, label);
    const minimum = Array(query.vertex_count);
    minimum[target] = 0n;
    for (let from = target - 1; from >= 0; from--) {
      for (const [to, cost] of allowed[from]) {
        work.reweight_arc_checks++;
        if (minimum[to] === undefined) continue;
        const via = cost + minimum[to];
        if (minimum[from] === undefined || via < minimum[from]) minimum[from] = via;
      }
    }
    const floor = minimum[query.sources[label]];
    if (floor === undefined) return { unreachable: label };
    offset -= floor;
    perCommodity.push(allowed.map((outgoing, from) => {
      if (minimum[from] === undefined) return [];
      return outgoing.flatMap(([to, cost]) => {
        work.reweight_arc_checks++;
        if (minimum[to] === undefined) return [];
        const reduced = cost + minimum[to] - minimum[from];
        if (reduced < 0n) throw new Error("invalid_reduced_cost");
        return [[to, reduced]];
      });
    }));
  }
  return { graph: { perCommodity }, offset, maximum: BigInt(threshold) + offset };
}

class SpectrumLimit extends Error {}
const emptySpectra = () => ({ independent: [], first_collision: [], disjoint: [] });

function scoreSpectra(query, graph, work, { maximum, offset = 0n } = {}) {
  if (maximum !== undefined && maximum < 0n) return emptySpectra();
  const firstReal = labels.length;
  const firstSink = firstReal + query.vertex_count;
  const vertices = Array.from({ length: firstSink + labels.length }, (_, i) => i);
  const sinks = labels.map(i => firstSink + i);
  const empty = new Map();
  const unit = new Map([[0n, 1n]]);
  const freshRows = () => vertices.map(() => new Map());

  // The added edges have zero cost and preserve intersections on real vertices.
  const arcRows = labels.map(i => {
    const arcs = vertices.map(() => []);
    arcs[i].push([query.sources[i] + firstReal, 0n]);
    arcs[query.targets[i] + firstReal].push([sinks[i], 0n]);
    const allowed = graph.perCommodity?.[i] ?? maskedForward(graph.forward, i);
    for (const [from, outgoing] of allowed.entries()) {
      for (const [to, cost] of outgoing) {
        arcs[from + firstReal].push([to + firstReal, cost]);
      }
    }
    return arcs;
  });

  function addTerm(row, cost, delta) {
    work.coefficient_updates++;
    if (work.coefficient_updates > dagCoefficientUpdateLimit) throw new SpectrumLimit("coefficient_update_budget");
    if (maximum !== undefined && cost > maximum) {
      work.pruned_by_cost++;
      return;
    }
    const sum = (row.get(cost) ?? 0n) + delta;
    if (sum === 0n) row.delete(cost);
    else row.set(cost, sum);
    work.peak_support = Math.max(work.peak_support, row.size);
    if (row.size > work.term_budget) throw new SpectrumLimit("term_budget");
  }

  function accumulate(target, source, shift = 0n, sign = 1n) {
    for (const [cost, count] of source) addTerm(target, cost + shift, sign * count);
  }

  function product(factors) {
    if (factors.some(row => !row.size)) return new Map();
    let result = new Map(factors[0]);
    for (const factor of factors.slice(1)) {
      const next = new Map();
      for (const [cost, count] of result) {
        for (const [extra, extraCount] of factor) addTerm(next, cost + extra, count * extraCount);
      }
      result = next;
    }
    return result;
  }

  function ensureNonnegative(row) {
    if ([...row.values()].some(count => count < 0n)) throw new Error("negative_spectrum_coefficient");
    return row;
  }

  function serialize(row) {
    return [...row].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([cost, count]) => [String(cost - offset), String(count)]);
  }

  function recordRows(rows) {
    // Every recorded row is retained for all later meeting vertices.
    for (const row of rows) {
      if (row?.size) {
        work.peak_retained_states++;
        work.peak_retained_coefficients += row.size;
        work.peak_support = Math.max(work.peak_support, row.size);
      }
    }
    return rows;
  }

  function extend(label, rows, start) {
    for (let from = start; from < vertices.length; from++) {
      for (const [to, cost] of arcRows[label][from]) accumulate(rows[to], rows[from], cost);
    }
  }

  function fromVertex(label, start) {
    work.path_runs++;
    const rows = freshRows();
    rows[start] = unit;
    extend(label, rows, start);
    return recordRows(rows);
  }

  const prefixes = labels.map(label => fromVertex(label, label));
  const priorEvents = [];

  function visitCollisionPieces({ tails, skips, all }, ends, visit) {
    const suffixes = ends.map((end, i) => tails[i]?.[end] ?? empty);
    for (const outside of [2, 1, 0]) {
      const crossing = skips[outside]?.[ends[outside]] ?? empty;
      if (!crossing.size) continue;
      const piece = product(suffixes.map((suffix, i) => i === outside ? crossing : suffix));
      if (piece.size) visit(7 ^ (1 << outside), piece);
    }
    if (all.size) {
      const piece = product([all, ...suffixes]);
      if (piece.size) visit(7, piece);
    }
  }

  function beforeFirstCollision(ends) {
    const row = product(ends.map((end, label) => prefixes[label][end]));
    if (!row.size) return row;
    for (const event of priorEvents) {
      visitCollisionPieces(event, ends, (_mask, piece) => accumulate(row, piece, 0n, -1n));
    }
    return ensureNonnegative(row);
  }

  function skippingRows(outside, meeting) {
    if (!labels.every(label => label === outside || prefixes[label][meeting].size)) return;
    const rows = freshRows();
    const ends = labels.map(() => meeting);
    for (let last = 0; last < meeting; last++) {
      if (!prefixes[outside][last].size) continue;
      ends[outside] = last;
      rows[last] = beforeFirstCollision(ends);
      // A route outside the meeting set either ends before it or jumps strictly past it.
      for (const [to, cost] of arcRows[outside][last]) {
        if (to > meeting) accumulate(rows[to], rows[last], cost);
      }
    }
    extend(outside, rows, meeting + 1);
    return recordRows(rows);
  }

  for (let meeting = firstReal; meeting < firstSink; meeting++) {
    const incoming = labels.filter(label => prefixes[label][meeting].size);
    if (incoming.length < 2) continue;
    const skips = labels.map(outside => skippingRows(outside, meeting));
    const all = incoming.length === 3 ? beforeFirstCollision(labels.map(() => meeting)) : empty;
    if (!all.size && skips.every(rows => !rows?.some(row => row.size))) continue;
    recordRows([all]);
    const tails = labels.map(label => incoming.includes(label) ? fromVertex(label, meeting) : undefined);
    priorEvents.push({ vertex: meeting - firstReal, tails, skips, all });
    work.event_vertices++;
  }

  const independent = product(sinks.map((sink, label) => prefixes[label][sink]));
  const disjoint = new Map(independent);
  const first_collision = [];
  for (const event of priorEvents) {
    visitCollisionPieces(event, sinks, (mask, piece) => {
      first_collision.push([event.vertex, mask, serialize(piece)]);
      accumulate(disjoint, piece, 0n, -1n);
    });
  }
  return {
    independent: serialize(independent),
    first_collision,
    disjoint: serialize(ensureNonnegative(disjoint))
  };
}

export function replayThreeRouteSpectrum(queryRaw, certificateRaw, {
  atMost, termBudget = dagSpectrumTermLimit, potential = "shared"
} = {}) {
  if (!Number.isInteger(termBudget) || termBudget < 1 || termBudget > dagSpectrumTermLimit) {
    return report({ status: "invalid", error: "invalid_term_budget" });
  }
  if (atMost !== undefined && !dagCostCeilingSchema.safeParse(atMost).success) {
    return report({ status: "invalid", error: "invalid_cost_ceiling" });
  }
  if (potential !== "shared" && potential !== "suffix") {
    return report({ status: "invalid", error: "invalid_potential" });
  }
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const context = { query_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (graph.failure) return reject(graph.failure);
  let submitted;
  if (certificateRaw !== undefined) {
    submitted = readDagReplayPacket(certificateRaw, certificateSchema);
    if (!submitted) return report({ status: "invalid", ...context, error: "invalid_certificate_shape" });
    context.certificate_sha256 = hash(certificateRaw);
    if (submitted.query_sha256 !== context.query_sha256) return reject({ condition: "query_digest_mismatch" });
    if (atMost !== undefined && submitted.at_most !== atMost) return reject({ condition: "cost_ceiling_mismatch" });
  }
  const work = {
    term_budget: termBudget, coefficient_updates: 0, pruned_by_cost: 0, reweight_arc_checks: 0, path_runs: 0,
    event_vertices: 0, peak_support: 0, peak_retained_states: 0, peak_retained_coefficients: 0
  };
  const threshold = atMost ?? submitted?.at_most;
  let computed;
  try {
    if (threshold === undefined) computed = scoreSpectra(query, graph, work);
    else {
      const suffix = potential === "suffix";
      const reduced = suffix ? reweightBySuffix(query, graph, threshold, work) : reweightDagAtMost(query, graph, threshold);
      if (!suffix) work.reweight_arc_checks = 2 * query.edges.length;
      context.cost_ceiling = { at_most: threshold, ...(suffix ? { potential } : {}) };
      if (reduced.unreachable !== undefined) {
        context.cost_ceiling.unreachable_commodity = reduced.unreachable;
        computed = emptySpectra();
      } else {
        context.cost_ceiling.shift = String(reduced.offset);
        context.cost_ceiling.reduced_at_most = String(reduced.maximum);
        computed = scoreSpectra(query, reduced.graph, work, reduced);
      }
    }
  } catch (error) {
    if (error instanceof SpectrumLimit) return report({ status: "limited", ...context, reason: error.message, work });
    if (!["negative_spectrum_coefficient", "invalid_reduced_cost"].includes(error.message)) throw error;
    return report({ status: "invalid", ...context, error: error.message });
  }
  const certificate = {
    schema_version: certificateVersion, query_sha256: context.query_sha256,
    ...(threshold === undefined ? {} : { at_most: threshold }), ...computed
  };
  const canonical = JSON.stringify(certificate);
  if (Buffer.byteLength(canonical, "utf8") > dagPacketByteLimit) {
    return report({ status: "limited", ...context, reason: "certificate_byte_budget", work });
  }
  if (submitted) {
    for (const field of ["independent", "first_collision", "disjoint"]) {
      if (!isDeepStrictEqual(submitted[field], computed[field])) return reject({ condition: "spectrum_mismatch", field });
    }
  }
  const total = computed.disjoint.reduce((sum, [, count]) => sum + BigInt(count), 0n).toString();
  const first = computed.disjoint[0];
  return report({
    status: "accepted", ...context, certificate_sha256: context.certificate_sha256 ?? hash(canonical),
    ...(threshold === undefined ? { triple_count: total } : { triple_count_at_or_below: total }),
    ...(first ? { conclusion: "optimal", objective: first[0], optimal_count: first[1] } :
      threshold === undefined ? { conclusion: "infeasible" } :
        { conclusion: "no-triple-at-or-below", lower_bound: String(BigInt(threshold) + 1n) }),
    work, certificate
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const options = {};
  const flags = new Map([["--term-budget", "termBudget"], ["--at-most", "atMost"], ["--potential", "potential"]]);
  while (flags.has(args[0]) && options[flags.get(args[0])] === undefined) {
    const name = flags.get(args.shift());
    const value = args.shift() ?? "";
    options[name] = name === "termBudget" ? (/^[1-9][0-9]*$/u.test(value) ? Number(value) : NaN) : value;
  }
  let result;
  if (args.length < 1 || args.length > 2 || args.some(arg => arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid",
      error: "Usage: three-route-spectrum.mjs [--term-budget integer] [--at-most integer] [--potential shared|suffix] <query.json|-> [certificate.json|-]" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      const certificate = args.length === 2 ? await boundedInput(args[1]) : undefined;
      result = replayThreeRouteSpectrum(query, certificate, options);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
