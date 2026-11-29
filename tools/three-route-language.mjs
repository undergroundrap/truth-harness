import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import {
  dagCoefficientUpdateLimit, dagCostCeilingSchema, dagPacketByteLimit, dagSignedDecimal, dagSpectrumTermLimit,
  dagVertexIndex, dagVertexLimit, readDagReplayPacket
} from "./disjoint-dag-cost-spectrum.mjs";

const queryVersion = "truth-harness.three-route-language-spectrum.v0";
const certificateVersion = "truth-harness.three-route-language-certificate.v0";
const state = z.number().int().min(0).max(15);
const letter = z.string().regex(/^[A-Za-z0-9_-]{1,16}$/u);
const triple = schema => z.tuple([schema, schema, schema]);
const dfa = z.strictObject({ initial: state, accepting: z.array(state).max(16),
  transitions: z.array(z.array(state).min(1).max(8)).min(1).max(16) });
const querySchema = z.strictObject({ schema_version: z.literal(queryVersion),
  vertex_count: z.number().int().min(1).max(dagVertexLimit), sources: triple(dagVertexIndex), targets: triple(dagVertexIndex),
  alphabet: z.array(letter).min(1).max(8), automata: triple(dfa),
  edges: z.array(z.tuple([dagVertexIndex, dagVertexIndex, dagSignedDecimal(128), z.number().int().min(1).max(7), letter]))
    .max(dagVertexLimit * (dagVertexLimit - 1) / 2) });
const spectrum = z.array(z.tuple([dagCostCeilingSchema, z.string().max(128).regex(/^[1-9][0-9]*$/u)]))
  .max(dagSpectrumTermLimit);
const certificateSchema = z.strictObject({ schema_version: z.literal(certificateVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u), at_most: dagCostCeilingSchema.optional(),
  independent: spectrum, first_collision: z.array(z.tuple([dagVertexIndex, z.union([3, 5, 6, 7].map(mask => z.literal(mask))),
    spectrum.min(1)])).max(4 * dagVertexLimit), disjoint: spectrum });
const hash = raw => createHash("sha256").update(raw).digest("hex");
const report = fields => ({ schema_version: "truth-harness.three-route-language-report.v0",
  scope: "signed-three-route-spectra-with-deterministic-language-and-physical-vertex-capacity",
  proof_checker_backed: false, ...fields });
const lanes = [0, 1, 2];
const serialize = row => [...row].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  .map(([cost, count]) => [String(cost), String(count)]);
class LanguageLimit extends Error {}

function parseGraph(query) {
  const { vertex_count: n, sources, targets, alphabet, automata, edges } = query;
  if ([...sources, ...targets].some(vertex => vertex >= n)) return { condition: "terminal_out_of_range" };
  const letters = new Map(alphabet.map((symbol, index) => [symbol, index]));
  if (letters.size !== alphabet.length) return { condition: "duplicate_alphabet_symbol" };
  for (const [lane, { initial, accepting, transitions }] of automata.entries()) {
    if (initial >= transitions.length || accepting.some(value => value >= transitions.length) ||
      new Set(accepting).size !== accepting.length ||
      transitions.some(row => row.length !== alphabet.length || row.some(value => value >= transitions.length))) {
      return { condition: "invalid_deterministic_transition_table", lane };
    }
  }
  const rows = lanes.map(() => Array.from({ length: n }, () => []));
  const seen = new Set();
  for (const [edge, [from, to, signed, mask, symbol]] of edges.entries()) {
    if (from >= to || to >= n) return { condition: "invalid_topological_arc", edge };
    const key = from * n + to;
    if (seen.has(key)) return { condition: "duplicate_arc", edge };
    seen.add(key);
    const index = letters.get(symbol);
    if (index === undefined) return { condition: "symbol_outside_alphabet", edge, symbol };
    const cost = BigInt(signed);
    for (const lane of lanes) if (mask & (1 << lane)) rows[lane][from].push({ to, cost, index });
  }
  return { rows };
}

export function inspectThreeRouteLanguage(queryRaw) {
  const query = readDagReplayPacket(queryRaw, querySchema);
  if (!query) return { error: "invalid_query_shape" };
  const graph = parseGraph(query);
  return { query, query_sha256: hash(queryRaw), graph };
}

function acceptingSuffixes(query, rows, work) {
  return query.automata.map(({ accepting, transitions }, lane) => {
    const target = query.targets[lane];
    const costs = Array.from({ length: query.vertex_count + 1 }, () => Array(transitions.length));
    costs[query.vertex_count].fill(0n);
    for (const state of accepting) costs[target][state] = 0n;
    for (let from = target - 1; from >= 0; from--) {
      for (const { to, cost, index } of rows[lane][from]) {
        for (const [state, row] of transitions.entries()) {
          work.suffix_transition_checks++;
          const tail = costs[to][row[index]];
          if (tail === undefined) continue;
          const candidate = cost + tail;
          if (costs[from][state] === undefined || candidate < costs[from][state]) costs[from][state] = candidate;
        }
      }
    }
    return costs;
  });
}

function frontier(query, rows, suffix, ceiling, work) {
  const { vertex_count: done, sources, targets, automata } = query;
  const pending = Array.from({ length: done + 1 }, () => new Map());
  const transitions = automata.map(({ transitions }) => transitions);
  const independent = new Map(), disjoint = new Map(), collisions = new Map();
  let liveStates = 0, liveTerms = 0;

  function addCost(row, cost, amount) {
    if (++work.coefficient_updates > dagCoefficientUpdateLimit) throw new LanguageLimit("coefficient_update_budget");
    const existed = row.has(cost);
    row.set(cost, (row.get(cost) ?? 0n) + amount);
    work.peak_row_support = Math.max(work.peak_row_support, row.size);
    if (row.size > work.term_budget) throw new LanguageLimit("term_budget");
    return existed ? 0 : 1;
  }

  function insert(positions, states, event, cost, count) {
    if (++work.candidate_cost_checks > dagCoefficientUpdateLimit) throw new LanguageLimit("candidate_cost_budget");
    const tails = lanes.map(lane => suffix[lane][positions[lane]][states[lane]]);
    if (tails.includes(undefined)) return;
    if (ceiling !== undefined && cost + tails[0] + tails[1] + tails[2] > ceiling) {
      work.pruned_by_cost++;
      return;
    }
    const next = Math.min(...positions);
    if (next === done) {
      addCost(independent, cost, count);
      if (event === 0) addCost(disjoint, cost, count);
      else {
        if (!collisions.has(event)) collisions.set(event, new Map());
        addCost(collisions.get(event), cost, count);
      }
      return;
    }
    const key = positions.join(",") + "/" + states.join(",") + "/" + event;
    const layer = pending[next];
    if (!layer.has(key)) {
      layer.set(key, { positions: [...positions], states: [...states], event, counts: new Map() });
      liveStates++;
    }
    liveTerms += addCost(layer.get(key).counts, cost, count);
    work.peak_pending_states = Math.max(work.peak_pending_states, liveStates);
    work.peak_pending_coefficients = Math.max(work.peak_pending_coefficients, liveTerms);
  }

  insert(sources, automata.map(({ initial }) => initial), 0, 0n, 1n);
  for (let vertex = 0; vertex < done; vertex++) {
    const layer = pending[vertex];
    for (const [key, { positions, states, event, counts }] of layer) {
      layer.delete(key);
      liveStates--;
      liveTerms -= counts.size;
      work.expanded_states++;
      const active = lanes.filter(lane => positions[lane] === vertex);
      const currentEvent = event || (active.length > 1 ? (vertex + 1) * 8 + active.reduce((mask, lane) => mask | (1 << lane), 0) : 0);
      const choices = active.map(lane => {
        if (vertex === targets[lane]) return [[done, 0n, 0]];
        return rows[lane][vertex].flatMap(({ to, cost, index }) => {
          const nextState = transitions[lane][states[lane]][index];
          return suffix[lane][to][nextState] === undefined ? [] : [[to, cost, nextState]];
        });
      });
      const nextPositions = [...positions], nextStates = [...states];
      function advance(index, extra) {
        if (index === active.length) {
          if (++work.successor_bundles > dagCoefficientUpdateLimit) throw new LanguageLimit("successor_bundle_budget");
          for (const [cost, count] of counts) insert(nextPositions, nextStates, currentEvent, cost + extra, count);
          return;
        }
        const lane = active[index];
        for (const [to, cost, state] of choices[index]) {
          nextPositions[lane] = to;
          nextStates[lane] = state;
          advance(index + 1, extra + cost);
        }
      }
      advance(0, 0n);
    }
  }
  return { independent: serialize(independent), first_collision: [...collisions].sort(([a], [b]) => a - b)
    .map(([event, row]) => [Math.floor(event / 8) - 1, event % 8, serialize(row)]), disjoint: serialize(disjoint) };
}

export function replayThreeRouteLanguage(queryRaw, certificateRaw, { atMost, termBudget = dagSpectrumTermLimit } = {}) {
  if (!Number.isInteger(termBudget) || termBudget < 1 || termBudget > dagSpectrumTermLimit) {
    return report({ status: "invalid", error: "invalid_term_budget" });
  }
  if (atMost !== undefined && !dagCostCeilingSchema.safeParse(atMost).success) {
    return report({ status: "invalid", error: "invalid_cost_ceiling" });
  }
  const input = inspectThreeRouteLanguage(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const reject = failure => report({ status: "rejected", query_sha256, failure });
  if (graph.condition) return reject(graph);
  let submitted;
  if (certificateRaw !== undefined) {
    submitted = readDagReplayPacket(certificateRaw, certificateSchema);
    if (!submitted) return report({ status: "invalid", query_sha256, error: "invalid_certificate_shape" });
    if (submitted.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });
    if (atMost !== undefined && submitted.at_most !== atMost) return reject({ condition: "cost_ceiling_mismatch" });
  }
  const cap = atMost ?? submitted?.at_most;
  const work = { term_budget: termBudget, coefficient_updates: 0, suffix_transition_checks: 0, pruned_by_cost: 0,
    candidate_cost_checks: 0, successor_bundles: 0, expanded_states: 0,
    peak_pending_states: 0, peak_pending_coefficients: 0, peak_row_support: 0 };
  let result;
  try {
    const suffix = acceptingSuffixes(query, graph.rows, work);
    result = frontier(query, graph.rows, suffix, cap === undefined ? undefined : BigInt(cap), work);
  } catch (error) {
    if (error instanceof LanguageLimit) return report({ status: "limited", query_sha256, reason: error.message, work });
    throw error;
  }
  if (submitted) for (const field of ["independent", "first_collision", "disjoint"]) {
    if (!isDeepStrictEqual(submitted[field], result[field])) return reject({ condition: "spectrum_mismatch", field });
  }
  const certificate = { schema_version: certificateVersion, query_sha256, ...(cap === undefined ? {} : { at_most: cap }), ...result };
  const bytes = JSON.stringify(certificate);
  if (Buffer.byteLength(bytes) > dagPacketByteLimit) return report({ status: "limited", query_sha256, reason: "certificate_byte_budget", work });
  const count = String(result.disjoint.reduce((sum, [, count]) => sum + BigInt(count), 0n));
  const optimum = result.disjoint[0];
  return report({ status: "accepted", query_sha256, work, certificate, certificate_sha256: hash(bytes),
    ...(cap === undefined ? { triple_count: count } : { triple_count_at_or_below: count }),
    ...(optimum ? { conclusion: "optimal", objective: optimum[0], optimal_count: optimum[1] } :
      cap === undefined ? { conclusion: "infeasible" } : { conclusion: "no-triple-at-or-below", lower_bound: String(BigInt(cap) + 1n) }) });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let atMost;
  if (args[0] === "--at-most") {
    args.shift();
    atMost = args.shift() ?? "";
  }
  let result;
  if (args.length < 1 || args.length > 2 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: three-route-language.mjs [--at-most N] <query.json|-> [certificate.json|-]" });
  } else {
    try {
      const [query, certificate] = await Promise.all(args.map(input => boundedInput(input)));
      result = replayThreeRouteLanguage(query, certificate, { atMost });
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
