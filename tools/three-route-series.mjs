import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { dagCoefficientUpdateLimit, dagPacketByteLimit, dagSpectrumTermLimit } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery, replayThreeRouteSpectrum } from "./three-route-spectrum.mjs";

const report = fields => ({ schema_version: "truth-harness.three-route-series-report.v0",
  scope: "exact-series-composition-across-single-mandatory-crossings-per-commodity", ...fields });
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
class SeriesLimit extends Error {}

function mandatoryCrossings(query) {
  const from = Array.from({ length: query.vertex_count }, () => []);
  const to = Array.from({ length: query.vertex_count }, () => []);
  for (const arc of query.edges) {
    from[arc[0]].push(arc);
    to[arc[1]].push(arc);
  }
  const active = [new Set(), new Set(), new Set()];
  const first = Math.max(...query.sources), last = Math.min(...query.targets);
  const mandatory = [];
  for (let cut = 0; cut < last; cut++) {
    for (const arc of to[cut]) active.forEach((arcs, label) => { if (arc[3] & (1 << label)) arcs.delete(arc); });
    for (const arc of from[cut]) active.forEach((arcs, label) => { if (arc[3] & (1 << label)) arcs.add(arc); });
    if (cut >= first && active.every(arcs => arcs.size === 1)) {
      mandatory.push({ cut, crossings: active.map(arcs => arcs.values().next().value) });
    }
  }
  return mandatory;
}

function areSeparate(left, right) {
  return left.crossings.every((arc, label) => arc[1] <= right.cut && right.crossings[label][0] > left.cut);
}

export function planThreeRouteSeries(query, cuts) {
  const candidates = mandatoryCrossings(query);
  const separators = [];
  if (cuts !== undefined) {
    if (!Array.isArray(cuts) || cuts.length === 0 || cuts.some((cut, index) => !Number.isInteger(cut) ||
      cut < 0 || (index > 0 && cut <= cuts[index - 1]))) return { failure: { condition: "invalid_serial_cuts" } };
    const byCut = new Map(candidates.map(separator => [separator.cut, separator]));
    for (const cut of cuts) {
      const separator = byCut.get(cut);
      if (!separator) return { failure: { condition: "unique_owned_crossing_required", cut } };
      if (separators.length && !areSeparate(separators.at(-1), separator)) {
        return { failure: { condition: "bridge_spans_multiple_blocks", cut } };
      }
      separators.push(separator);
    }
  } else {
    for (const separator of candidates) {
      if (!separators.length || areSeparate(separators.at(-1), separator)) separators.push(separator);
    }
    if (!separators.length) return { failure: { condition: "no_mandatory_separator" } };
  }
  const offsets = [0, ...separators.map(separator => separator.cut + 1)];
  const blocks = offsets.map((offset, index) => {
    const limit = offsets[index + 1] ?? query.vertex_count;
    const sources = separators[index - 1]?.crossings.map(arc => arc[1]) ?? query.sources;
    const targets = separators[index]?.crossings.map(arc => arc[0]) ?? query.targets;
    return { offset, query: { schema_version: query.schema_version, vertex_count: limit - offset,
      sources: sources.map(vertex => vertex - offset), targets: targets.map(vertex => vertex - offset),
      edges: query.edges.filter(([from, to]) => from >= offset && to < limit)
        .map(([from, to, cost, mask]) => [from - offset, to - offset, cost, mask]) } };
  });
  const bridgeCost = separators.reduce((sum, leg) =>
    sum + leg.crossings.reduce((cost, arc) => cost + BigInt(arc[2]), 0n), 0n);
  return { separators, blocks, bridgeCost };
}

const asTerms = terms => terms.map(row => row.map(BigInt));
const unit = [[0n, 1n]];

export function replayThreeRouteSeries(queryRaw, { cuts, termBudget = dagSpectrumTermLimit } = {}) {
  if (!Number.isInteger(termBudget) || termBudget < 1 || termBudget > dagSpectrumTermLimit) {
    return report({ status: "invalid", error: "invalid_term_budget" });
  }
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const reject = failure => report({ status: "rejected", query_sha256, failure });
  if (graph.failure) return reject(graph.failure);
  const plan = planThreeRouteSeries(query, cuts);
  if (plan.failure) return reject(plan.failure);
  const { separators, blocks, bridgeCost } = plan;
  const work = { term_budget: termBudget, block_count: blocks.length, block_runs: 0, block_coefficient_updates: 0,
    convolution_updates: 0, peak_block_retained_coefficients: 0, peak_convolution_support: 0 };
  const limit = reason => report({ status: "limited", query_sha256, reason, work });
  const cache = new Map();
  const spectra = [];
  const block_receipts = [];
  for (const block of blocks) {
    const raw = canonical(block.query);
    let replay = cache.get(raw);
    if (!replay) {
      replay = replayThreeRouteSpectrum(raw, undefined, { termBudget });
      if (replay.status === "limited") return limit(replay.reason);
      if (replay.status !== "accepted") return reject({ condition: "block_replay_failed", block: block.offset });
      work.block_runs++;
      work.block_coefficient_updates += replay.work.coefficient_updates;
      work.peak_block_retained_coefficients = Math.max(work.peak_block_retained_coefficients,
        replay.work.peak_retained_coefficients);
      if (work.block_coefficient_updates > dagCoefficientUpdateLimit) return limit("coefficient_update_budget");
      cache.set(raw, replay);
    }
    const { independent, disjoint, first_collision } = replay.certificate;
    spectra.push({ independent: asTerms(independent), disjoint: asTerms(disjoint), first_collision });
    block_receipts.push({ offset: block.offset, query_sha256: replay.query_sha256,
      certificate_sha256: replay.certificate_sha256, ...(replay.objective !== undefined ? { optimum: replay.objective } : {}) });
  }

  function multiply(left, right) {
    const terms = new Map();
    for (const [a, ca] of left) for (const [b, cb] of right) {
      work.convolution_updates++;
      if (work.block_coefficient_updates + work.convolution_updates > dagCoefficientUpdateLimit) {
        throw new SeriesLimit("coefficient_update_budget");
      }
      terms.set(a + b, (terms.get(a + b) ?? 0n) + ca * cb);
      if (terms.size > termBudget) throw new SeriesLimit("term_budget");
    }
    work.peak_convolution_support = Math.max(work.peak_convolution_support, terms.size);
    return [...terms];
  }
  const emit = terms => terms.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([cost, count]) => [String(cost + bridgeCost), String(count)]);

  let independent, disjoint, first_collision;
  try {
    const before = [unit];
    for (const block of spectra) before.push(multiply(before.at(-1), block.disjoint));
    const after = Array(spectra.length + 1);
    after[spectra.length] = unit;
    for (let index = spectra.length - 1; index >= 0; index--) {
      after[index] = multiply(spectra[index].independent, after[index + 1]);
    }
    independent = emit(after[0]);
    disjoint = emit(before.at(-1));
    first_collision = spectra.flatMap((block, index) => {
      const outside = multiply(before[index], after[index + 1]);
      return block.first_collision.map(([vertex, mask, terms]) =>
        [vertex + blocks[index].offset, mask, emit(multiply(asTerms(terms), outside))]).filter(row => row[2].length);
    });
  } catch (error) {
    if (error instanceof SeriesLimit) return limit(error.message);
    throw error;
  }
  const certificate = { schema_version: "truth-harness.three-route-spectrum-certificate.v0",
    query_sha256, independent, first_collision, disjoint };
  const packed = JSON.stringify(certificate);
  const certificate_bytes = Buffer.byteLength(packed);
  if (certificate_bytes > dagPacketByteLimit) return limit("certificate_byte_budget");
  const triple_count = String(disjoint.reduce((sum, [, count]) => sum + BigInt(count), 0n));
  const optimum = disjoint[0];
  return report({ status: "accepted", query_sha256, separators, bridge_cost: String(bridgeCost), block_receipts, work,
    triple_count, ...(optimum ? { objective: optimum[0], optimal_count: optimum[1] } : {}), certificate_bytes,
    certificate_sha256: hash(packed), certificate });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 1 || !args[0] || args[0].startsWith("--")) {
    result = report({ status: "invalid", error: "Usage: three-route-series.mjs <query.json|->" });
  } else {
    try {
      result = replayThreeRouteSeries(await boundedInput(args[0]));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
