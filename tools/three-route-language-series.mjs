import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { dagCoefficientUpdateLimit, dagCostCeilingSchema, dagPacketByteLimit, dagSignedDecimal, dagSpectrumTermLimit } from "./disjoint-dag-cost-spectrum.mjs";
import { dagLanguageStateLimit, inspectThreeRouteLanguage, summarizeThreeRouteLanguageByFinalState } from "./three-route-language.mjs";
import { planThreeRouteSeries } from "./three-route-series.mjs";

const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const lanes = [0, 1, 2];
const origin = [0, 0, 0];
const report = fields => ({ schema_version: "truth-harness.three-route-language-series-report.v0",
  scope: "disjoint-spectra-through-mandatory-bridges-and-cyclic-state-translations", proof_checker_backed: false, ...fields });
class TransferLimit extends Error {}
const markerFeeSchema = dagSignedDecimal(128);

function residueIndex([a, b, c], sizes) {
  return (a * sizes[1] + b) * sizes[2] + c;
}

export function liftTransformations(transitions) {
  const identity = transitions.map((_, state) => state);
  const maps = [identity], ids = new Map([[identity.join(","), 0]]), next = [];
  for (const transformation of maps) {
    const row = [];
    for (const symbol of transitions[0].keys()) {
      const composed = transformation.map(state => transitions[state][symbol]);
      const key = composed.join(",");
      if (!ids.has(key)) {
        if (maps.length >= dagLanguageStateLimit) return undefined;
        ids.set(key, maps.length);
        maps.push(composed);
      }
      row.push(ids.get(key));
    }
    next.push(row);
  }
  return { maps, dfa: { initial: 0, accepting: next.map((_, state) => state), transitions: next } };
}

function markedFeePlans(blocks, maximumMarks) {
  const groups = new Map();
  for (const [index, { query }] of blocks.entries()) {
    const key = JSON.stringify([query.vertex_count, query.sources, query.targets,
      query.edges.map(([from, to, , mask, letter]) => [from, to, mask, letter])]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index);
  }
  const plans = Array(blocks.length);
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const base = blocks[group[0]].query;
    const differing = base.edges.flatMap((edge, index) =>
      group.some(block => blocks[block].query.edges[index][2] !== edge[2]) ? [index] : []);
    if (!differing.length || differing.length > maximumMarks) continue;
    const positions = new Map(differing.map((edgeIndex, bit) => [edgeIndex, bit]));
    // A vertex-disjoint triple uses any physical arc at most once.
    const span = base.edges.reduce((total, edge, index) => {
      if (positions.has(index)) return total;
      const value = BigInt(edge[2]);
      return total + (value < 0n ? -value : value);
    }, 0n);
    const stride = 2n * span + 1n;
    const tags = differing.map((_, bit) => stride * (1n << BigInt(bit)));
    if (!tags.every(tag => markerFeeSchema.safeParse(String(tag)).success)) continue;
    const edges = base.edges.map((edge, index) => positions.has(index) ?
      [edge[0], edge[1], String(tags[positions.get(index)]), edge[3], edge[4]] : edge);
    for (const block of group) {
      const marks = differing.map((index, bit) => {
        const [u, v, fee] = blocks[block].query.edges[index];
        return { arc: [u, v], fee: BigInt(fee), tag: tags[bit] };
      });
      plans[block] = { query: { ...base, edges }, span, stride, marks };
    }
  }
  return plans;
}

function repriceTerms(rows, { span, stride, marks }, work) {
  const signatureLimit = 1n << BigInt(marks.length);
  return rows.map(({ states, terms }) => {
    const updated = new Map();
    for (const [encoded, count] of terms) {
      if (++work.price_profile_terms + work.block_coefficient_updates > dagCoefficientUpdateLimit) {
        throw new TransferLimit("coefficient_update_budget");
      }
      const shifted = encoded + span;
      const signature = shifted / stride;
      if (shifted < 0n || signature >= signatureLimit) throw new TransferLimit("marked_cost_outside_signed_interval");
      const base = encoded - stride * signature;
      const actual = marks.reduce((cost, { fee }, bit) =>
        (signature & (1n << BigInt(bit))) === 0n ? cost : cost + fee, base);
      updated.set(actual, (updated.get(actual) ?? 0n) + count);
    }
    return { states, terms: [...updated].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0) };
  });
}

function markedFeeSummary({ span, stride, marks }) {
  const serialized = marks.map(({ arc, tag, fee }) => ({ arc, tagged_cost: String(tag), actual_cost: String(fee) }));
  if (marks.length === 1) {
    const [{ arc, tagged_cost, actual_cost }] = serialized;
    return { arc, signed_span: String(span), tagged_cost, actual_cost };
  }
  return { signed_span: String(span), stride: String(stride), marked_arcs: serialized };
}

function orderedSuffixBounds(transfers, sizes, start, accepts, bridgeCost, advance, work) {
  const layers = Array.from({ length: transfers.length + 1 }, () => new Map());
  function visit(index, state) {
    const key = residueIndex(state, sizes), layer = layers[index];
    if (layer.has(key)) return layer.get(key);
    let minimum;
    if (index === transfers.length) {
      if (accepts(state)) minimum = bridgeCost;
    } else {
      for (const { states, terms } of transfers[index].rows) {
        if (++work.ordered_bound_trials + work.block_coefficient_updates + (work.price_profile_terms ?? 0) > dagCoefficientUpdateLimit) {
          throw new TransferLimit("coefficient_update_budget");
        }
        const suffix = visit(index + 1, advance(index, state, states));
        if (suffix === undefined) continue;
        const candidate = terms[0][0] + suffix;
        if (minimum === undefined || candidate < minimum) minimum = candidate;
      }
      if (minimum !== undefined) work.ordered_bound_cells++;
    }
    layer.set(key, minimum);
    return minimum;
  }
  visit(0, start);
  return (index, state) => layers[index].get(residueIndex(state, sizes));
}

function residueSuffixBounds(transfers, sizes, accepts, bridgeCost, work) {
  const domain = Array.from({ length: sizes[0] * sizes[1] * sizes[2] }, (_, key) => [
    Math.floor(key / (sizes[1] * sizes[2])), Math.floor(key / sizes[2]) % sizes[1], key % sizes[2]
  ]);
  const bounds = Array(transfers.length + 1);
  bounds[transfers.length] = domain.map(state => accepts(state) ? bridgeCost : undefined);
  for (let index = transfers.length - 1; index >= 0; index--) {
    const prior = Array(domain.length);
    for (const [key, suffix] of bounds[index + 1].entries()) {
      if (suffix === undefined) continue;
      const next = domain[key];
      for (const { states, terms } of transfers[index].rows) {
        if (++work.residue_bound_trials + work.block_coefficient_updates > dagCoefficientUpdateLimit) {
          throw new TransferLimit("coefficient_update_budget");
        }
        const state = lanes.map(lane => (next[lane] + sizes[lane] - states[lane]) % sizes[lane]);
        const before = residueIndex(state, sizes);
        const candidate = terms[0][0] + suffix;
        if (prior[before] === undefined) work.residue_bound_cells++;
        if (prior[before] === undefined || candidate < prior[before]) prior[before] = candidate;
      }
    }
    bounds[index] = prior;
  }
  return bounds;
}

export function replayThreeRouteLanguageSeries(queryRaw, { cuts, atMost, termBudget = dagSpectrumTermLimit,
  residueBound = false, includeResidueTable = false, ordered = false, priceProfiles = false, priceProfileLimit = 1 } = {}) {
  if (typeof priceProfiles !== "boolean" || (priceProfiles && !ordered)) {
    return report({ status: "invalid", error: "price_profiles_require_ordered_transfers" });
  }
  if (!Number.isInteger(priceProfileLimit) || priceProfileLimit < 1 || priceProfileLimit > 4 ||
    (!priceProfiles && priceProfileLimit !== 1)) return report({ status: "invalid", error: "invalid_price_profile_limit" });
  if (typeof ordered !== "boolean" || (ordered && (residueBound || includeResidueTable))) {
    return report({ status: "invalid", error: "invalid_ordered_transfer_options" });
  }
  if (typeof residueBound !== "boolean") return report({ status: "invalid", error: "invalid_residue_bound" });
  if (typeof includeResidueTable !== "boolean" || (includeResidueTable && !residueBound)) {
    return report({ status: "invalid", error: "residue_table_requires_residue_bound" });
  }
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
  const { alphabet } = query;
  const automata = ordered ? query.automata.map(dfa => dfa.accepting.length === dfa.transitions.length ?
    { initial: 0, accepting: [0], transitions: [alphabet.map(() => 0)] } : dfa) : query.automata;
  const sizes = automata.map(({ transitions }) => transitions.length);
  const steps = [];
  if (!ordered) {
    for (const [lane, { transitions }] of automata.entries()) {
      const first = transitions[0];
      if (transitions.some((row, state) => row.some((target, symbol) => target !== (state + first[symbol]) % sizes[lane]))) {
        return reject({ condition: "cyclic_state_translations_required", lane });
      }
      steps.push(first);
    }
  }
  const plan = planThreeRouteSeries(query, cuts);
  if (plan.failure) return reject(plan.failure);
  const { separators, blocks, bridgeCost } = plan;
  const fromHere = automata.map(({ initial }) => initial);
  const lifted = [];
  if (ordered) {
    for (const [lane, { transitions }] of automata.entries()) {
      const result = liftTransformations(transitions);
      if (!result) return report({ status: "limited", query_sha256, reason: "transformation_monoid_limit", lane,
        transformation_limit: dagLanguageStateLimit });
      lifted.push(result);
    }
  } else {
    for (const { crossings } of separators) for (const lane of lanes) {
      fromHere[lane] = (fromHere[lane] + steps[lane][alphabet.indexOf(crossings[lane][4])]) % sizes[lane];
    }
  }
  const start = ordered ? fromHere : origin;
  const neutral = ordered ? lifted.map(({ dfa }) => dfa) : automata.map(({ transitions }, lane) => ({ initial: 0,
    accepting: Array.from({ length: sizes[lane] }, (_, state) => state), transitions }));
  const bridgeSymbols = ordered ? separators.map(({ crossings }) => crossings.map(arc => alphabet.indexOf(arc[4]))) : [];
  const advance = ordered ? (index, current, signatures) => lanes.map(lane => {
    const arrived = lifted[lane].maps[signatures[lane]][current[lane]];
    const bridge = bridgeSymbols[index];
    return bridge === undefined ? arrived : automata[lane].transitions[arrived][bridge[lane]];
  }) : (_, current, signatures) => lanes.map(lane => (current[lane] + signatures[lane]) % sizes[lane]);
  const accepts = states => lanes.every(lane =>
    automata[lane].accepting.includes(ordered ? states[lane] : (states[lane] + fromHere[lane]) % sizes[lane]));
  const peakStates = ordered ? "peak_transfer_states" : "peak_residue_buckets";
  const peakCoefficients = ordered ? "peak_transfer_coefficients" : "peak_residue_coefficients";
  const work = { term_budget: termBudget, block_count: blocks.length, block_runs: 0, block_coefficient_updates: 0,
    convolution_updates: 0, output_updates: 0, discarded_by_suffix_floor: 0, peak_block_pending_coefficients: 0,
    [peakStates]: 0, [peakCoefficients]: 0,
    ...(residueBound ? { residue_bound_trials: 0, residue_bound_cells: 0 } : {}),
    ...(ordered ? { ordered_bound_trials: 0, ordered_bound_cells: 0 } : {}),
    ...(priceProfiles ? { price_profile_replays: 0, price_profile_blocks: 0, price_profile_terms: 0 } : {}) };
  const limit = reason => report({ status: "limited", query_sha256, reason, work });
  const cache = new Map();
  const marks = priceProfiles ? markedFeePlans(blocks, priceProfileLimit) : [];
  const transfers = [], block_summaries = [];
  for (const [index, block] of blocks.entries()) {
    const mark = marks[index];
    const raw = canonical({ ...(mark?.query ?? block.query), automata: neutral });
    let result = cache.get(raw);
    if (!result) {
      const replay = summarizeThreeRouteLanguageByFinalState(raw, { termBudget });
      if (replay.status === "limited") return limit(replay.reason);
      if (replay.status !== "accepted") return reject({ condition: "block_replay_failed", offset: block.offset });
      work.block_runs++;
      if (mark) work.price_profile_replays++;
      work.block_coefficient_updates += replay.work.coefficient_updates;
      if (work.block_coefficient_updates + (work.price_profile_terms ?? 0) > dagCoefficientUpdateLimit) {
        return limit("coefficient_update_budget");
      }
      work.peak_block_pending_coefficients = Math.max(work.peak_block_pending_coefficients, replay.work.peak_pending_coefficients);
      const rows = replay.disjoint_by_final_state.map(([states, terms]) => ({ states, terms: terms.map(term => term.map(BigInt)) }));
      const floor = rows.reduce((least, { terms }) => least === undefined || terms[0][0] < least ? terms[0][0] : least, undefined);
      result = { rows, floor, query_sha256: replay.query_sha256 };
      cache.set(raw, result);
    }
    if (mark) {
      work.price_profile_blocks++;
      try {
        const rows = repriceTerms(result.rows, mark, work);
        const floor = rows.reduce((least, { terms }) => least === undefined || terms[0][0] < least ? terms[0][0] : least, undefined);
        result = { ...result, rows, floor };
      } catch (error) {
        if (error instanceof TransferLimit) return limit(error.message);
        throw error;
      }
    }
    transfers.push(result);
    block_summaries.push({ offset: block.offset, query_sha256: result.query_sha256,
      ...(ordered ? { signatures: result.rows.length } : { residues: result.rows.length }),
      ...(mark ? { price_profile: markedFeeSummary(mark) } : {}),
      ...(result.floor === undefined ? {} : { unconditioned_floor: String(result.floor) }) });
  }
  const threshold = atMost === undefined ? undefined : BigInt(atMost);
  const floorAfter = Array(transfers.length + 1);
  floorAfter[transfers.length] = bridgeCost;
  for (let index = transfers.length - 1; index >= 0; index--) {
    const { floor } = transfers[index];
    const tail = floorAfter[index + 1];
    if (floor !== undefined && tail !== undefined) floorAfter[index] = floor + tail;
  }
  const final = new Map();
  function add(row, cost, count) {
    row.set(cost, (row.get(cost) ?? 0n) + count);
    if (row.size > termBudget) throw new TransferLimit("term_budget");
  }
  let rootFloor, residue_table;
  try {
    const orderedFloor = ordered ? orderedSuffixBounds(transfers, sizes, start, accepts, bridgeCost, advance, work) : undefined;
    const exact = residueBound ? residueSuffixBounds(transfers, sizes, accepts, bridgeCost, work) : undefined;
    if (includeResidueTable) {
      residue_table = { state_counts: sizes, terminal_offset: fromHere, bridge_cost: String(bridgeCost),
        accepting: automata.map(dfa => dfa.accepting), moves: transfers.map(block =>
          block.rows.map(({ states, terms }) => [states, String(terms[0][0])])),
        layers: exact.map(row => Array.from(row, cost => cost === undefined ? null : String(cost))) };
      if (Buffer.byteLength(JSON.stringify(residue_table)) > dagPacketByteLimit) return limit("residue_table_byte_budget");
    }
    const remaining = orderedFloor ??
      ((index, states) => exact ? exact[index][residueIndex(states, sizes)] : floorAfter[index]);
    rootFloor = remaining(0, start);
    const viable = rootFloor !== undefined && ((!ordered && !residueBound) || threshold === undefined || rootFloor <= threshold);
    const before = work.block_coefficient_updates + (work.residue_bound_trials ?? work.ordered_bound_trials ?? 0) +
      (work.price_profile_terms ?? 0);
    let prefix = viable ? [{ states: start, terms: [[0n, 1n]] }] : [];
    for (const [index, transfer] of transfers.entries()) {
      const next = new Map();
      for (const left of prefix) for (const right of transfer.rows) {
        const states = advance(index, left.states, right.states);
        const key = states.join(",");
        const lower = remaining(index + 1, states);
        for (const [costL, countL] of left.terms) for (const [costR, countR] of right.terms) {
          if (++work.convolution_updates + before > dagCoefficientUpdateLimit) {
            throw new TransferLimit("coefficient_update_budget");
          }
          const cost = costL + costR;
          if (lower === undefined || (threshold !== undefined && cost + lower > threshold)) {
            work.discarded_by_suffix_floor++;
            continue;
          }
          if (!next.has(key)) next.set(key, { states, terms: new Map() });
          add(next.get(key).terms, cost, countL * countR);
        }
      }
      prefix = [...next.values()];
      work[peakStates] = Math.max(work[peakStates], prefix.length);
      work[peakCoefficients] = Math.max(work[peakCoefficients],
        prefix.reduce((sum, { terms }) => sum + terms.size, 0));
    }
    for (const { states, terms } of prefix) {
      if (!accepts(states)) continue;
      for (const [cost, count] of terms) {
        if (++work.output_updates + work.convolution_updates + before > dagCoefficientUpdateLimit) {
          throw new TransferLimit("coefficient_update_budget");
        }
        add(final, cost + bridgeCost, count);
      }
    }
  } catch (error) {
    if (error instanceof TransferLimit) return limit(error.message);
    throw error;
  }
  const disjoint = [...final].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(term => term.map(String));
  const certificate = { schema_version: "truth-harness.three-route-language-disjoint-certificate.v0", query_sha256,
    ...(atMost === undefined ? {} : { at_most: atMost }), disjoint };
  const bytes = JSON.stringify(certificate);
  if (Buffer.byteLength(bytes) > dagPacketByteLimit) return limit("certificate_byte_budget");
  const optimum = disjoint[0];
  const count = String(disjoint.reduce((sum, [, multiplicity]) => sum + BigInt(multiplicity), 0n));
  return report({ status: "accepted", query_sha256, separators, bridge_cost: String(bridgeCost),
    ...(ordered ? { scope: "disjoint-spectra-through-ordered-DFA-transformations-and-mandatory-bridges",
      initial_states: start, effective_state_counts: sizes, transformation_counts: lifted.map(({ maps }) => maps.length) } :
      { initial_after_bridges: fromHere }),
    block_summaries, work, certificate, certificate_sha256: hash(bytes),
    ...(floorAfter[0] === undefined ? {} : { unconditioned_floor: String(floorAfter[0]) }),
    ...(residueBound ? { residue_bound: rootFloor === undefined ? { status: "infeasible" } :
      { status: "finite", lower_bound: String(rootFloor) } } : {}),
    ...(ordered ? { ordered_bound: rootFloor === undefined ? { status: "infeasible" } :
      { status: "finite", lower_bound: String(rootFloor) } } : {}),
    ...(residue_table ? { residue_table } : {}),
    ...(atMost === undefined ? { triple_count: count } : { triple_count_at_or_below: count }),
    ...(optimum ? { conclusion: "optimal", objective: optimum[0], optimal_count: optimum[1] } :
      atMost === undefined ? { conclusion: "infeasible" } : { conclusion: "no-triple-at-or-below", lower_bound: String(threshold + 1n) }) });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const residueBound = args[0] === "--residue-bound";
  const ordered = args[0] === "--ordered";
  if (residueBound || ordered) args.shift();
  const priceProfiles = ordered && args[0] === "--price-profiles";
  if (priceProfiles) args.shift();
  let priceProfileLimit = 1;
  if (priceProfiles && args[0] === "--price-profile-limit") {
    args.shift();
    const value = args.shift() ?? "";
    priceProfileLimit = /^[1-4]$/u.test(value) ? Number(value) : NaN;
  }
  let atMost;
  if (args[0] === "--at-most") {
    args.shift();
    atMost = args.shift() ?? "";
  }
  let result;
  if (args.length !== 1 || !args[0] || args[0].startsWith("--")) {
    result = report({ status: "invalid", error: "Usage: three-route-language-series.mjs [--residue-bound|--ordered [--price-profiles [--price-profile-limit N]]] [--at-most N] <query.json|->" });
  } else {
    try {
      result = replayThreeRouteLanguageSeries(await boundedInput(args[0]),
        { atMost, residueBound, ordered, priceProfiles, priceProfileLimit });
    }
    catch { result = report({ status: "invalid", error: "input_read_failed" }); }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
