import { createHash } from "node:crypto";
import {
  dagCoefficientUpdateLimit, dagCostCeilingSchema, dagPacketByteLimit, dagSpectrumTermLimit, dagVertexLimit
} from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteLanguage, summarizeThreeRouteLanguageByFinalState } from "./three-route-language.mjs";
import { liftTransformations } from "./three-route-language-series.mjs";

const lanes = [0, 1, 2];
const crossingLimit = 4;
const canonical = value => JSON.stringify(value) + "\n";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const ascending = ([a], [b]) => a < b ? -1 : a > b ? 1 : 0;
const keyOf = ({ vertices, states }) => vertices.join(",") + ";" + states.join(",");
const report = fields => ({ schema_version: "truth-harness.three-route-multi-series-report.v0",
  scope: "signed-ordered-language-spectra-through-bounded-crossing-tuples", proof_checker_backed: false, ...fields });
class MultiSeriesLimit extends Error {}

function crossingOptions(lists, letters, carried = []) {
  const picks = lists.map((options, lane) => carried[lane] === undefined ? options : [null]);
  const allowed = [];
  for (const a of picks[0]) for (const b of picks[1]) for (const c of picks[2]) {
    const arcs = [a, b, c];
    const from = arcs.map(edge => edge?.[0] ?? null);
    const actualOrigins = from.filter(vertex => vertex !== null);
    const to = arcs.map((edge, lane) => edge?.[1] ?? carried[lane]);
    if (new Set(actualOrigins).size !== actualOrigins.length || new Set(to).size !== 3) continue;
    allowed.push({ from, to, bridgeCost: arcs.reduce((sum, edge) => sum + (edge ? BigInt(edge[2]) : 0n), 0n),
      bridgeLetters: arcs.map(edge => edge ? letters.get(edge[4]) : null) });
  }
  return { allowed, tested: picks.reduce((count, options) => count * options.length, 1) };
}

function splitRegions(query, cuts, allowSkips) {
  if (!Array.isArray(cuts) || cuts.length === 0 || cuts.some((cut, i) => !Number.isInteger(cut) || cut < 0 ||
    (i > 0 && cut <= cuts[i - 1])) || Math.max(...query.sources) > cuts[0] ||
    cuts.at(-1) >= Math.min(...query.targets)) return { failure: { condition: "invalid_serial_cuts" } };
  const bounds = [...cuts, query.vertex_count - 1];
  const blocks = bounds.map((last, i) => ({ offset: i ? cuts[i - 1] + 1 : 0, last, edges: [] }));
  const regions = Array(query.vertex_count);
  for (const [i, { offset, last }] of blocks.entries()) for (let vertex = offset; vertex <= last; vertex++) regions[vertex] = i;
  const pending = cuts.map(() => lanes.map(() => []));
  const spanning = [];
  for (const arc of query.edges) {
    const [u, v, fee, mask, symbol] = arc;
    const a = regions[u], b = regions[v];
    const block = blocks[a];
    if (a === b) {
      block.edges.push([u - block.offset, v - block.offset, fee, mask, symbol]);
      continue;
    }
    if (b !== a + 1) {
      if (!allowSkips) return { failure: { condition: "crossing_spans_multiple_blocks", arc: [u, v] } };
      spanning.push([u, v]);
    }
    for (const lane of lanes) if (mask & (1 << lane)) pending[a][lane].push(arc);
  }
  const options = [];
  const summaries = [];
  const letters = new Map(query.alphabet.map((symbol, index) => [symbol, index]));
  for (const [i, lists] of pending.entries()) {
    const lengths = lists.map(arcs => arcs.length);
    const bad = lengths.findIndex(count => (count === 0 && !allowSkips) || count > crossingLimit);
    if (bad >= 0) return { failure: { condition: "bounded_owned_crossings_required", cut: cuts[i], lane: bad,
      available: lengths[bad], maximum: crossingLimit } };
    const { allowed } = crossingOptions(lists, letters);
    options.push(allowed);
    summaries.push({ cut: cuts[i], owned_crossings: lengths, crossing_products: lengths.reduce((n, count) => n * count, 1),
      distinct_port_tuples: allowed.length });
  }
  return { blocks, options, summaries, pending, letters, spanning };
}

export function replayThreeRouteMultiSeries(raw, { cuts, atMost, termBudget = dagSpectrumTermLimit, allowSkips = false } = {}) {
  if (typeof allowSkips !== "boolean") return report({ status: "invalid", error: "invalid_allow_skips" });
  if (!Number.isInteger(termBudget) || termBudget < 1 || termBudget > dagSpectrumTermLimit) {
    return report({ status: "invalid", error: "invalid_term_budget" });
  }
  if (atMost !== undefined && !dagCostCeilingSchema.safeParse(atMost).success) {
    return report({ status: "invalid", error: "invalid_cost_ceiling" });
  }
  const input = inspectThreeRouteLanguage(raw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256 } = input;
  const reject = failure => report({ status: "rejected", query_sha256, failure });
  if (input.graph.condition) return reject(input.graph);
  const plan = splitRegions(query, cuts, allowSkips);
  if (plan.failure) return reject(plan.failure);
  const { blocks, options, summaries, pending, letters, spanning } = plan;
  const automata = query.automata.map(dfa => dfa.accepting.length === dfa.transitions.length ?
    { initial: 0, accepting: [0], transitions: [query.alphabet.map(() => 0)] } : dfa);
  const lifted = automata.map(({ transitions }) => liftTransformations(transitions));
  const reusable = lifted.every(Boolean) ? lifted.map(({ dfa }) => dfa) : undefined;
  const initial = { vertices: query.sources, states: automata.map(dfa => dfa.initial) };
  const terminal = { vertices: [], states: [] };
  const cap = atMost === undefined ? undefined : BigInt(atMost);
  const work = { term_budget: termBudget, block_replays: 0, block_coefficient_updates: 0, cut_branch_checks: 0,
    suffix_probes: 0, boundary_states: 0, coefficients: 0, peak_pending_coefficients: 0,
    ...(allowSkips ? { carried_port_contexts: 0, carrying_options_tested: 0 } : {}) };
  const cache = new Map();
  const boundLayers = Array.from({ length: blocks.length }, () => new Map());
  let total = 0;
  function spend(field, amount = 1) {
    work[field] += amount;
    total += amount;
    if (total > dagCoefficientUpdateLimit) throw new MultiSeriesLimit("coefficient_update_budget");
  }
  function resolve(index, current, cut) {
    const { offset, last, edges } = blocks[index];
    let vertexCount = last - offset + 1;
    const sources = current.vertices.map(vertex => vertex <= last ? vertex - offset : vertexCount++);
    const targets = cut?.from ?? query.targets;
    if (vertexCount > dagVertexLimit) throw new MultiSeriesLimit("local_placeholder_vertex_budget");
    const local = { ...query, vertex_count: vertexCount, edges,
      sources, targets: targets.map((v, lane) => v === null ? sources[lane] : v - offset),
      automata: reusable ?? automata.map(({ transitions, accepting }, lane) => ({ initial: current.states[lane],
        accepting: cut ? transitions.map((_, state) => state) : accepting, transitions })) };
    const canonicalQuery = canonical(local);
    if (!cache.has(canonicalQuery)) {
      const replay = summarizeThreeRouteLanguageByFinalState(canonicalQuery, { termBudget });
      if (replay.status === "limited") throw new MultiSeriesLimit(replay.reason);
      if (replay.status !== "accepted") throw new Error("invalid reconstructed block");
      work.block_replays++;
      spend("block_coefficient_updates", replay.work.coefficient_updates);
      cache.set(canonicalQuery, replay.disjoint_by_final_state.map(([states, terms]) => [states, terms.map(term => term.map(BigInt))]));
    }
    return cache.get(canonicalQuery);
  }
  function finish(index, current) {
    if (index === blocks.length) return { bound: 0n };
    const key = keyOf(current), layer = boundLayers[index];
    if (layer.has(key)) return layer.get(key);
    work.boundary_states++;
    let bound;
    const usable = [];
    let choices = options[index] ?? [null];
    if (allowSkips && pending[index]) {
      const carried = current.vertices.map(vertex => vertex > blocks[index].last ? vertex : undefined);
      if (carried.some(vertex => vertex !== undefined)) {
        const { allowed, tested } = crossingOptions(pending[index], letters, carried);
        work.carried_port_contexts++;
        spend("carrying_options_tested", tested);
        choices = allowed;
      }
    }
    for (const cut of choices) {
      spend("cut_branch_checks");
      for (const [signature, terms] of resolve(index, current, cut)) {
        spend("suffix_probes");
        const finishStates = reusable ? signature.map((id, lane) => lifted[lane].maps[id][current.states[lane]]) : signature;
        if (!cut && !finishStates.every((state, lane) => automata[lane].accepting.includes(state))) continue;
        const next = cut ? { vertices: cut.to, states: finishStates.map((state, lane) =>
          cut.bridgeLetters[lane] === null ? state : automata[lane].transitions[state][cut.bridgeLetters[lane]]) } : terminal;
        const suffix = finish(index + 1, next).bound;
        if (suffix === undefined) continue;
        const charge = cut?.bridgeCost ?? 0n;
        const candidate = terms[0][0] + charge + suffix;
        if (bound === undefined || candidate < bound) bound = candidate;
        usable.push({ next, suffix, charge, terms });
      }
    }
    const entry = { bound, usable };
    layer.set(key, entry);
    return entry;
  }
  let final, root;
  try {
    root = finish(0, initial).bound;
    let frontier = root !== undefined && (cap === undefined || root <= cap) ?
      [{ state: initial, costs: new Map([[0n, 1n]]) }] : [];
    for (const index of blocks.keys()) {
      const next = new Map();
      for (const { state, costs } of frontier) for (const move of finish(index, state).usable) {
        const key = keyOf(move.next);
        for (const [a, x] of costs) for (const [b, y] of move.terms) {
          spend("coefficients");
          const cost = a + b + move.charge;
          if (cap !== undefined && cost + move.suffix > cap) continue;
          if (!next.has(key)) next.set(key, { state: move.next, costs: new Map() });
          const row = next.get(key).costs;
          row.set(cost, (row.get(cost) ?? 0n) + x * y);
          if (row.size > termBudget) throw new MultiSeriesLimit("term_budget");
        }
      }
      frontier = [...next.values()];
      work.peak_pending_coefficients = Math.max(work.peak_pending_coefficients,
        frontier.reduce((sum, row) => sum + row.costs.size, 0));
    }
    final = frontier[0]?.costs ?? new Map();
  } catch (error) {
    if (error instanceof MultiSeriesLimit) return report({ status: "limited", query_sha256, reason: error.message, work });
    throw error;
  }
  const disjoint = [...final].sort(ascending).map(term => term.map(String));
  const certificate = { schema_version: "truth-harness.three-route-language-disjoint-certificate.v0",
    query_sha256, ...(atMost === undefined ? {} : { at_most: atMost }), disjoint };
  const bytes = JSON.stringify(certificate);
  if (Buffer.byteLength(bytes) > dagPacketByteLimit) return report({ status: "limited", query_sha256, reason: "certificate_byte_budget", work });
  const best = disjoint[0];
  return report({ status: "accepted", query_sha256, separators: summaries, work, reused_word_transformations: Boolean(reusable),
    ...(allowSkips ? { scope: "signed-ordered-language-spectra-with-carried-ports", spanning_arcs: spanning } : {}),
    ...(root === undefined ? {} : { suffix_floor: String(root) }), certificate, certificate_sha256: hash(bytes),
    ...(best ? { conclusion: "optimal", objective: best[0], optimal_count: best[1] } : cap === undefined ?
      { conclusion: "infeasible" } : { conclusion: "no-triple-at-or-below", lower_bound: String(cap + 1n) }) });
}
