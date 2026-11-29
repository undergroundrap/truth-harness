import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Rational } from "../packages/core/dist/rational.js";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const queryVersion = "truth-harness.weighted-automata-equivalence.v0";
const certificateVersion = "truth-harness.weighted-automata-equivalence-certificate.v0";
const minimumQueryVersion = "truth-harness.weighted-automata-minimization.v0";
const minimumCertificateVersion = "truth-harness.weighted-automata-minimization-certificate.v0";
const nonnegativeCertificateVersion = "truth-harness.weighted-automata-nonnegative-bound-certificate.v0";
const maxPacketBytes = 65536;
const maxStates = 16;
const maxDimension = 2 * maxStates;
const maxAlphabet = 8;
const maxScalarOperations = 1000000;
const maxScalarDigits = 2048;
const symbolSchema = z.string().max(16).regex(/^[A-Za-z0-9_-]+$/u);
const entry = z.string().max(maxScalarDigits).regex(/^-?(?:0|[1-9][0-9]*)(?:\/[1-9][0-9]*)?$/u);
const naturalCostPattern = /^(?:0|[1-9][0-9]*)$/u;
const naturalCost = z.string().max(maxScalarDigits).regex(naturalCostPattern);
const summedCost = z.string().max(maxScalarDigits + 2).regex(naturalCostPattern);
const vector = z.array(entry).max(maxDimension);
const matrix = z.array(vector).max(maxDimension);
const alphabetSchema = z.array(symbolSchema).min(1).max(maxAlphabet);
const automaton = z.strictObject({
  initial: z.array(entry).min(1).max(maxStates),
  transitions: z.array(matrix).min(1).max(maxAlphabet),
  final: z.array(entry).min(1).max(maxStates)
});
const querySchema = z.strictObject({
  schema_version: z.literal(queryVersion),
  alphabet: alphabetSchema,
  left: automaton, right: automaton,
  letter_costs: z.array(naturalCost).min(1).max(maxAlphabet).optional()
});
const certificateHeader = {
  schema_version: z.literal(certificateVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u)
};
const spanCoordinates = {
  initial_coordinates: vector, transition_coordinates: z.array(matrix).max(maxAlphabet)
};
const spanCertificateSchema = z.strictObject({
  ...certificateHeader, kind: z.literal("span"), basis: matrix, ...spanCoordinates
});
const reachableRowsSchema = z.array(z.union([
  z.null(), z.tuple([z.number().int().min(0).max(maxDimension - 1), symbolSchema])
])).max(maxDimension);
const reachableSpanCertificateSchema = z.strictObject({
  ...certificateHeader, kind: z.literal("reachable-span"), row_sources: reachableRowsSchema, ...spanCoordinates
});
const costWordFields = {
  ...certificateHeader, word: z.array(symbolSchema).max(64), cost: summedCost,
  tags: z.array(summedCost).max(maxDimension)
};
const costCoordinates = {
  initial_coordinates: vector,
  transition_coordinates: z.array(z.array(vector.nullable()).max(maxDimension)).max(maxAlphabet)
};
const equivalenceSpanSchema = z.discriminatedUnion("kind", [spanCertificateSchema, reachableSpanCertificateSchema]);
const certificateSchema = z.discriminatedUnion("kind", [
  spanCertificateSchema, reachableSpanCertificateSchema,
  z.strictObject({ ...certificateHeader, kind: z.literal("word"), word: z.array(symbolSchema).max(64) }),
  z.strictObject({ ...costWordFields, kind: z.literal("cost-word"), basis: matrix, ...costCoordinates }),
  z.strictObject({ ...costWordFields, kind: z.literal("reachable-cost-word"), row_sources: reachableRowsSchema,
    ...costCoordinates })
]);

const minimumQuerySchema = z.strictObject({
  schema_version: z.literal(minimumQueryVersion), alphabet: alphabetSchema, model: automaton
});
const minorWords = z.array(z.array(symbolSchema).max(maxStates)).max(maxStates);
const minimumCertificateFields = {
  query_sha256: certificateHeader.query_sha256, minimized: automaton,
  prefixes: minorWords, suffixes: minorWords, equivalence: equivalenceSpanSchema
};
const minimumCertificateSchema = z.discriminatedUnion("schema_version", [
  z.strictObject({ ...minimumCertificateFields, schema_version: z.literal(minimumCertificateVersion), inverse: matrix }),
  z.strictObject({ ...minimumCertificateFields, schema_version: z.literal(nonnegativeCertificateVersion),
    trace_weights: vector.max(maxStates).optional(),
    transition_trace: z.strictObject({ word: z.array(symbolSchema).min(1).max(maxStates), inverse: matrix,
      bounded: z.literal(true).optional(),
      growth: z.strictObject({ rate: entry, potential: vector }).optional() }).optional() })
]);

const zero = Rational.integer(0);
const one = Rational.integer(1);
const isZero = value => value.numerator === 0n;
const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const report = details => ({
  schema_version: "truth-harness.weighted-automata-equivalence-report.v0",
  scope: "finite-linear-representations-over-exact-rationals",
  proof_checker_backed: false,
  ...details
});

function readPacket(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxPacketBytes) return;
  try {
    const parsed = schema.safeParse(parseUniqueJson(raw, { naturalNumbersOnly: true }));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function decodeVector(entries) {
  return entries.map(text => new Rational(...text.split("/")));
}

function inspectModel(model, alphabet) {
  const size = model.initial.length;
  if (model.final.length !== size) return { failure: { condition: "final_dimension" } };
  if (model.transitions.length !== alphabet.length || model.transitions.some(rows =>
    rows.length !== size || rows.some(row => row.length !== size))) {
    return { failure: { condition: "transition_shape" } };
  }
  return {
    size, initial: decodeVector(model.initial), final: decodeVector(model.final),
    transitions: model.transitions.map(rows => rows.map(decodeVector))
  };
}

function inspectQuery(raw) {
  const query = readPacket(raw, querySchema);
  if (!query) return { error: "invalid_query_shape" };
  const { alphabet, left, right } = query;
  const query_sha256 = sha256(raw);
  if (new Set(alphabet).size !== alphabet.length) {
    return { query_sha256, failure: { condition: "duplicate_alphabet_symbol" } };
  }
  const models = [];
  for (const [side, model] of [["left", left], ["right", right]]) {
    const inspected = inspectModel(model, alphabet);
    if (inspected.failure) return { query_sha256, failure: { ...inspected.failure, side } };
    models.push(inspected);
  }
  if (query.letter_costs && query.letter_costs.length !== alphabet.length) {
    return { query_sha256, failure: { condition: "letter_cost_dimension" } };
  }
  const [leftModel, rightModel] = models;
  return {
    query_sha256, alphabet, models, letterCosts: query.letter_costs?.map(BigInt),
    initial: [...leftModel.initial, ...rightModel.initial.map(value => value.negate())],
    final: [...leftModel.final, ...rightModel.final]
  };
}

class ArithmeticLimit extends Error {}

function arithmetic() {
  const work = { scalar_operations: 0, largest_scalar_digits: 0 };
  const measure = value => {
    work.scalar_operations++;
    if (work.scalar_operations > maxScalarOperations) throw new ArithmeticLimit("scalar_operation_budget");
    const digits = value.numerator.toString().length + value.denominator.toString().length;
    work.largest_scalar_digits = Math.max(work.largest_scalar_digits, digits);
    if (digits > maxScalarDigits) throw new ArithmeticLimit("scalar_digit_budget");
    return value;
  };
  return {
    work,
    add: (left, right) => measure(left.add(right)),
    subtract: (left, right) => measure(left.subtract(right)),
    multiply: (left, right) => measure(left.multiply(right)),
    divide: (left, right) => measure(left.divide(right))
  };
}

function rowProduct(weights, rows, width, ops) {
  const result = Array(width).fill(zero);
  for (const [index, weight] of weights.entries()) {
    if (isZero(weight)) continue;
    for (const [column, entry] of rows[index].entries()) {
      if (!isZero(entry)) result[column] = ops.add(result[column], ops.multiply(weight, entry));
    }
  }
  return result;
}

function dot(left, right, ops) {
  let value = zero;
  for (const [index, coefficient] of left.entries()) {
    if (!isZero(coefficient) && !isZero(right[index])) {
      value = ops.add(value, ops.multiply(coefficient, right[index]));
    }
  }
  return value;
}

function equalRows(left, right) {
  return left.every((entry, index) => entry.numerator === right[index].numerator &&
    entry.denominator === right[index].denominator);
}

function combinedStep(problem, row, symbol, ops) {
  const [left, right] = problem.models;
  return [
    ...rowProduct(row.slice(0, left.size), left.transitions[symbol], left.size, ops),
    ...rowProduct(row.slice(left.size), right.transitions[symbol], right.size, ops)
  ];
}

function checkWord(problem, word, ops) {
  const indices = word.map(symbol => problem.alphabet.indexOf(symbol));
  const unknown = indices.indexOf(-1);
  if (unknown !== -1) return { failure: { condition: "unknown_word_symbol", index: unknown, symbol: word[unknown] } };
  const values = problem.models.map(model => {
    const finish = indices.reduce((state, symbol) =>
      rowProduct(state, model.transitions[symbol], model.size, ops), model.initial);
    return dot(finish, model.final, ops).toString();
  });
  const [left_value, right_value] = values;
  if (left_value === right_value) return { failure: { condition: "word_does_not_distinguish", left_value, right_value } };
  return { conclusion: "inequivalent", word, left_value, right_value };
}

function reachableRows(problem, sources, ops) {
  const rows = [];
  for (const [index, origin] of sources.entries()) {
    if (origin === null) {
      if (index !== 0) return { failure: { condition: "repeated_basis_root", row: index } };
      rows.push(problem.initial);
      continue;
    }
    const [parent, symbol] = origin;
    if (parent >= index) return { failure: { condition: "forward_basis_link", row: index, parent } };
    const position = problem.alphabet.indexOf(symbol);
    if (position === -1) return { failure: { condition: "unknown_basis_symbol", row: index, symbol } };
    rows.push(combinedStep(problem, rows[parent], position, ops));
  }
  return { rows };
}

function isEquivalenceCertificate(certificate) {
  return certificate.kind === "span" || certificate.kind === "reachable-span";
}

function checkSpan(problem, certificate, ops, budget) {
  const { basis, row_sources, initial_coordinates, transition_coordinates } = certificate;
  const width = problem.initial.length;
  const rank = (basis ?? row_sources).length;
  if (rank > width || basis?.some(row => row.length !== width) || initial_coordinates.length !== rank ||
      transition_coordinates.length !== problem.alphabet.length || transition_coordinates.some(rows =>
        rows.length !== rank || rows.some(row => row !== null && row.length !== rank))) {
    return { failure: { condition: "span_dimensions" } };
  }
  const tags = certificate.tags?.map(BigInt);
  if (tags && (tags.length !== rank || tags.some(cost => cost >= budget))) {
    return { failure: { condition: "invalid_basis_tags" } };
  }
  if (budget === 0n) return { basis_rows: 0, closure_equalities: 0 };

  const reconstructed = row_sources ? reachableRows(problem, row_sources, ops) : { rows: basis.map(decodeVector) };
  if (reconstructed.failure) return reconstructed;
  const vectors = reconstructed.rows;
  const initialCoordinates = decodeVector(initial_coordinates);
  const fits = (coordinates, cost) =>
    coordinates.every((coefficient, index) => isZero(coefficient) || tags[index] <= cost);
  if (tags && !fits(initialCoordinates, 0n)) return { failure: { condition: "initial_cost_support" } };
  const initial = rowProduct(initialCoordinates, vectors, width, ops);
  if (!equalRows(initial, problem.initial)) return { failure: { condition: "initial_span" } };

  for (const [row, vector] of vectors.entries()) {
    if (!isZero(dot(vector, problem.final, ops))) return { failure: { condition: "output_annihilation", row } };
  }
  let closure_equalities = 0;
  for (const [symbol, rows] of transition_coordinates.entries()) {
    for (const [row, coordinates] of rows.entries()) {
      const location = { symbol: problem.alphabet[symbol], row };
      if (tags && tags[row] + problem.letterCosts[symbol] >= budget) {
        if (coordinates !== null) return { failure: { condition: "unexpected_cost_transition", ...location } };
        continue;
      }
      if (coordinates === null) return { failure: { condition: "missing_cost_transition", ...location } };
      const decoded = decodeVector(coordinates);
      if (tags && !fits(decoded, tags[row] + problem.letterCosts[symbol])) {
        return { failure: { condition: "transition_cost_support", ...location } };
      }
      const expected = combinedStep(problem, vectors[row], symbol, ops);
      const supplied = rowProduct(decoded, vectors, width, ops);
      if (!equalRows(expected, supplied)) {
        return { failure: { condition: "transition_closure", ...location } };
      }
      closure_equalities++;
    }
  }
  return { basis_rows: rank, closure_equalities };
}

function checkCertificate(problem, certificate, ops) {
  if (isEquivalenceCertificate(certificate)) {
    const checked = checkSpan(problem, certificate, ops);
    return checked.failure ? checked : { conclusion: "equivalent", ...checked,
      ...(certificate.kind === "reachable-span" && { basis_encoding: "reachable-prefix-links" }) };
  }
  const distinguishing = checkWord(problem, certificate.word, ops);
  if (distinguishing.failure || certificate.kind === "word") return distinguishing;
  if (!problem.letterCosts) return { failure: { condition: "missing_letter_costs" } };

  const cost = certificate.word.reduce(
    (total, symbol) => total + problem.letterCosts[problem.alphabet.indexOf(symbol)], 0n);
  if (cost.toString() !== certificate.cost) return { failure: { condition: "word_cost" } };
  const checked = checkSpan(problem, certificate, ops, cost);
  if (checked.failure) return checked;
  return { ...distinguishing, ...checked, minimum_cost: certificate.cost,
    ...(certificate.kind === "reachable-cost-word" && { basis_encoding: "reachable-prefix-links" }) };
}

export function replayWeightedAutomata(queryRaw, certificateRaw) {
  const problem = inspectQuery(queryRaw);
  if (problem.error) return report({ status: "invalid", error: problem.error });
  const { query_sha256 } = problem;
  if (problem.failure) return report({ status: "rejected", query_sha256, failure: problem.failure });

  const certificate = readPacket(certificateRaw, certificateSchema);
  if (!certificate) return report({ status: "invalid", query_sha256, error: "invalid_certificate_shape" });
  const context = { query_sha256, certificate_sha256: sha256(certificateRaw) };
  if (certificate.query_sha256 !== query_sha256) {
    return report({ status: "rejected", ...context, failure: { condition: "query_digest_mismatch" } });
  }

  const ops = arithmetic();
  try {
    const checked = checkCertificate(problem, certificate, ops);
    return report({ status: checked.failure ? "rejected" : "accepted", ...context, ...checked, work: ops.work });
  } catch (error) {
    if (!(error instanceof ArithmeticLimit)) throw error;
    return report({ status: "limited", ...context, reason: error.message, work: ops.work });
  }
}

function rowSpace(ops) {
  const rows = [];
  const pivots = [];

  function coordinates(input, rank = rows.length) {
    let residual = input.slice();
    const coefficients = Array(rank).fill(zero);
    for (const pivot of pivots.slice(0, rank)) {
      const value = residual[pivot.index];
      if (isZero(value)) continue;
      residual = residual.map((entry, index) => ops.subtract(entry, ops.multiply(value, pivot.vector[index])));
      for (const [index, coefficient] of pivot.coordinates.entries()) {
        coefficients[index] = ops.add(coefficients[index], ops.multiply(value, coefficient));
      }
    }
    return { residual, coefficients };
  }

  function retain(row) {
    const { residual, coefficients } = coordinates(row);
    const index = residual.findIndex(value => !isZero(value));
    if (index === -1) return false;
    const leading = residual[index];
    pivots.push({
      index, vector: residual.map(value => ops.divide(value, leading)),
      coordinates: [...coefficients.map(value => ops.divide(value.negate(), leading)), ops.divide(one, leading)]
    });
    rows.push(row);
    return true;
  }
  return { rows, coordinates, retain };
}

function discoverCertificate(problem, ops) {
  const { rows: basis, coordinates, retain } = rowSpace(ops);
  const tags = [];
  const row_sources = [];
  const queue = [{ row: problem.initial, word: [], cost: 0n, source: null }];

  const header = { schema_version: certificateVersion, query_sha256: problem.query_sha256 };
  ops.work.words_examined = 0;
  function span(rank = basis.length, limit) {
    const rows = basis.slice(0, rank);
    const initial_coordinates = coordinates(problem.initial, rank).coefficients.map(String);
    const transition_coordinates = problem.alphabet.map((_, symbol) => rows.map((row, index) => {
      if (limit !== undefined && tags[index] + problem.letterCosts[symbol] >= limit) return null;
      return coordinates(combinedStep(problem, row, symbol, ops), rank).coefficients.map(String);
    }));
    return { basis: rows.map(row => row.map(String)), initial_coordinates, transition_coordinates };
  }

  function compactIfNeeded(dense, kind) {
    const bytes = Buffer.byteLength(JSON.stringify(dense), "utf8");
    if (bytes <= maxPacketBytes) return dense;
    ops.work.dense_certificate_bytes = bytes;
    const { basis: serialized, initial_coordinates, transition_coordinates, ...fields } = dense;
    return { ...fields, kind, row_sources: row_sources.slice(0, serialized.length),
      initial_coordinates, transition_coordinates };
  }

  for (let next = 0; next < queue.length; next++) {
    if (problem.letterCosts) {
      let least = next;
      for (let candidate = next + 1; candidate < queue.length; candidate++) {
        if (queue[candidate].cost < queue[least].cost) least = candidate;
      }
      if (least !== next) queue.splice(next, 0, queue.splice(least, 1)[0]);
    }
    const { row, word, cost, source } = queue[next];
    ops.work.words_examined++;
    if (!isZero(dot(row, problem.final, ops))) {
      if (!problem.letterCosts) return { ...header, kind: "word", word };
      const cheaperTags = tags.filter(tag => tag < cost);
      return compactIfNeeded({ ...header, kind: "cost-word", word, cost: cost.toString(),
        tags: cheaperTags.map(String), ...span(cheaperTags.length, cost) }, "reachable-cost-word");
    }

    if (!retain(row)) continue;
    tags.push(cost);
    row_sources.push(source);
    const parent = basis.length - 1;
    for (const [symbolIndex, symbol] of problem.alphabet.entries()) {
      queue.push({ row: combinedStep(problem, row, symbolIndex, ops), word: [...word, symbol],
        cost: cost + (problem.letterCosts?.[symbolIndex] ?? 0n), source: [parent, symbol] });
    }
  }

  return compactIfNeeded({ ...header, kind: "span", ...span() }, "reachable-span");
}

export function findWeightedAutomataCertificate(queryRaw) {
  const problem = inspectQuery(queryRaw);
  if (problem.error) return report({ status: "invalid", error: problem.error });
  const { query_sha256 } = problem;
  if (problem.failure) return report({ status: "rejected", query_sha256, failure: problem.failure });
  const ops = arithmetic();

  try {
    const certificate = discoverCertificate(problem, ops);
    const raw = JSON.stringify(certificate);
    if (Buffer.byteLength(raw, "utf8") > maxPacketBytes) {
      return report({ status: "limited", query_sha256, reason: "certificate_byte_budget", work: ops.work });
    }
    const verification = replayWeightedAutomata(queryRaw, raw);
    if (verification.status !== "accepted") {
      return report({ status: verification.status, query_sha256, verification, work: ops.work });
    }
    return report({ status: "accepted", query_sha256, certificate, verification, work: ops.work });
  } catch (error) {
    if (!(error instanceof ArithmeticLimit)) throw error;
    return report({ status: "limited", query_sha256, reason: error.message, work: ops.work });
  }
}

function inspectMinimumQuery(raw) {
  const query = readPacket(raw, minimumQuerySchema);
  if (!query) return { error: "invalid_query_shape" };
  const query_sha256 = sha256(raw);
  const { alphabet, model: original } = query;
  if (new Set(alphabet).size !== alphabet.length) {
    return { query_sha256, failure: { condition: "duplicate_alphabet_symbol" } };
  }
  const model = inspectModel(original, alphabet);
  if (model.failure) return { query_sha256, failure: model.failure };
  return { query_sha256, alphabet, model, original };
}

function equivalenceInput(problem, minimized) {
  return JSON.stringify({ schema_version: queryVersion, alphabet: problem.alphabet,
    left: problem.original, right: minimized });
}

function columnStep(model, column, symbol, ops) {
  return model.transitions[symbol].map(row => dot(row, column, ops));
}

function unitRow(width, position) {
  return Array.from({ length: width }, (_, index) => index === position ? one : zero);
}

function hankelRows(problem, { prefixes, suffixes }, ops, middle = []) {
  const { alphabet, model } = problem;
  const shift = middle.map(symbol => alphabet.indexOf(symbol));
  if (shift.includes(-1)) return { failure: { condition: "unknown_shift_symbol" } };
  const prefixIndices = prefixes.map(word => word.map(symbol => alphabet.indexOf(symbol)));
  const suffixIndices = suffixes.map(word => word.map(symbol => alphabet.indexOf(symbol)));
  if ([...prefixIndices, ...suffixIndices].some(word => word.includes(-1))) {
    return { failure: { condition: "unknown_minor_symbol" } };
  }
  const backward = suffixIndices.map(word => word.reduceRight((column, symbol) =>
    columnStep(model, column, symbol, ops), model.final));
  return {
    *rows() {
      for (const word of prefixIndices) {
        const forward = [...word, ...shift].reduce((row, symbol) =>
          rowProduct(row, model.transitions[symbol], model.size, ops), model.initial);
        yield backward.map(column => dot(forward, column, ops));
      }
    }
  };
}

function verifyHankelInverse(problem, certificate, inverse, ops) {
  const block = hankelRows(problem, certificate, ops);
  if (block.failure) return block;
  const rank = inverse.length;
  let index = 0;
  for (const values of block.rows()) {
    if (!equalRows(rowProduct(values, inverse, rank, ops), unitRow(rank, index))) {
      return { failure: { condition: "hankel_inverse", row: index } };
    }
    index++;
  }
  return {};
}

function checkMinor(problem, certificate, ops) {
  const { prefixes, suffixes, inverse, minimized } = certificate;
  const rank = prefixes.length;
  if (rank > problem.model.size || suffixes.length !== rank || inverse.length !== rank ||
      inverse.some(row => row.length !== rank) || minimized.initial.length !== Math.max(1, rank)) {
    return { failure: { condition: "minor_dimensions" } };
  }
  const checked = verifyHankelInverse(problem, certificate, inverse.map(decodeVector), ops);
  if (checked.failure) return checked;
  return { conclusion: "minimal_equivalent_model",
    minimum_states: minimized.initial.length, hankel_minor_order: rank };
}

function checkTraceGrowth(model, growth, shiftLength, ops) {
  const potential = decodeVector(growth.potential);
  if (potential.length !== model.size) return { failure: { condition: "growth_potential_dimension" } };
  if (potential.some(value => value.numerator <= 0n)) return { failure: { condition: "nonpositive_growth_potential" } };
  const [rate] = decodeVector([growth.rate]);
  if (rate.numerator <= 0n) return { failure: { condition: "nonpositive_growth_rate" } };
  for (const [symbol, transition] of model.transitions.entries()) {
    for (const [row, entries] of transition.entries()) {
      if (ops.multiply(rate, potential[row]).lessThan(dot(entries, potential, ops))) {
        return { failure: { condition: "upper_transition_exceeds_growth", symbol, row } };
      }
    }
  }
  let power = one;
  for (let step = 0; step < shiftLength; step++) power = ops.multiply(power, rate);
  return { rate, power };
}

function shiftedTraceBound(problem, certificate, model, ops) {
  const upperBound = model.size;
  const rank = certificate.prefixes.length;
  const { word, inverse, bounded, growth } = certificate.transition_trace;
  if (bounded && growth) return { failure: { condition: "conflicting_trace_growth_modes" } };
  if (rank >= upperBound || rank > problem.model.size || inverse.length !== rank ||
      inverse.some(row => row.length !== rank)) return { failure: { condition: "obstruction_dimensions" } };

  const decoding = inverse.map(decodeVector);
  const checked = verifyHankelInverse(problem, certificate, decoding, ops);
  if (checked.failure) return checked;
  const shifted = hankelRows(problem, certificate, ops, word);
  if (shifted.failure) return shifted;
  let trace = zero;
  let index = 0;
  for (const row of shifted.rows()) {
    trace = ops.add(trace, dot(row, decoding.map(inverseRow => inverseRow[index]), ops));
    index++;
  }
  if (trace.numerator >= 0n) {
    return { failure: { condition: "shifted_trace_nonnegative", trace: trace.toString() } };
  }
  if (bounded || growth) {
    if (rank !== problem.model.size) return { failure: { condition: "full_signed_rank_required" } };
    let deficit = trace.negate();
    let growthFields;
    if (growth) {
      const checkedGrowth = checkTraceGrowth(model, growth, word.length, ops);
      if (checkedGrowth.failure) return checkedGrowth;
      const { rate, power } = checkedGrowth;
      deficit = ops.divide(deficit, power);
      growthFields = { growth_rate: rate.toString(), shift_growth: power.toString(),
        normalized_deficit: deficit.toString() };
    } else {
      for (const [symbol, transition] of model.transitions.entries()) {
        for (const [row, entries] of transition.entries()) {
          if (one.lessThan(entries.reduce(ops.add, zero))) {
            return { failure: { condition: "upper_transition_not_substochastic", symbol, row } };
          }
        }
      }
    }
    const correction = (deficit.numerator + deficit.denominator - 1n) / deficit.denominator;
    if (correction > BigInt(upperBound - rank)) return { failure: { condition: "trace_exceeds_upper_dimension" } };
    return nonnegativeBounds({ lower_bound: rank + Number(correction), upper_bound: upperBound,
      bound_method: growth ? "weighted-growth-shifted-transition-trace" : "bounded-shifted-transition-trace",
      signed_lower_bound: rank, transition_trace: trace.toString(),
      trace_correction: Number(correction), ...growthFields });
  }
  return nonnegativeBounds({ lower_bound: rank + 1, upper_bound: upperBound,
    bound_method: "shifted-transition-trace", signed_lower_bound: rank, transition_trace: trace.toString() });
}

function traceLowerBound(values, rawWeights, upperBound, ops) {
  const count = values.length;
  if (rawWeights.length !== count) return { failure: { condition: "trace_weight_dimension" } };
  const weights = decodeVector(rawWeights);
  if (weights.some(value => value.numerator < 0n)) return { failure: { condition: "negative_trace_weight" } };
  const mass = weights.reduce(ops.add, zero);
  if (isZero(mass)) return { failure: { condition: "zero_trace_weight" } };

  const scales = weights.map((value, i) => ops.divide(value, values[i][i]));
  let traceSquare = zero;
  for (const [i, row] of values.entries()) {
    traceSquare = ops.add(traceSquare, ops.multiply(weights[i], weights[i]));
    for (let j = i + 1; j < count; j++) {
      const product = ops.multiply(ops.multiply(scales[i], row[j]), ops.multiply(scales[j], values[j][i]));
      traceSquare = ops.add(traceSquare, ops.add(product, product));
    }
  }
  const quotient = ops.divide(ops.multiply(mass, mass), traceSquare);
  const bound = (quotient.numerator + quotient.denominator - 1n) / quotient.denominator;
  if (bound > BigInt(upperBound)) return { failure: { condition: "trace_exceeds_upper_dimension" } };
  return { lower_bound: Number(bound), upper_bound: upperBound, bound_method: "trace",
    trace_diagonal_sum: mass.toString(), trace_square: traceSquare.toString(), trace_quotient: quotient.toString() };
}

function nonnegativeBounds(bounds) {
  if (bounds.lower_bound < bounds.upper_bound) return { conclusion: "bounded_nonnegative_model", ...bounds };
  return { conclusion: "minimal_nonnegative_model", ...bounds, minimum_nonnegative_states: bounds.lower_bound };
}

function checkNonnegativeBound(problem, certificate, ops) {
  const { prefixes, suffixes, minimized, trace_weights, transition_trace } = certificate;
  const count = prefixes.length;
  const upper_bound = minimized.initial.length;
  if (trace_weights && transition_trace) return { failure: { condition: "conflicting_nonnegative_bounds" } };
  if (!count || suffixes.length !== count || (!trace_weights && count > upper_bound)) {
    return { failure: { condition: "nonnegative_bound_dimensions" } };
  }
  const model = inspectModel(minimized, problem.alphabet);
  if (model.failure) return { failure: { ...model.failure, side: "minimized" } };
  if ([...model.initial, ...model.transitions.flat(2), ...model.final].some(value => value.numerator < 0n)) {
    return { failure: { condition: "negative_realization" } };
  }
  if (transition_trace) return shiftedTraceBound(problem, certificate, model, ops);
  const block = hankelRows(problem, certificate, ops);
  if (block.failure) return block;
  const values = [...block.rows()];
  for (const [row, entries] of values.entries()) {
    if (entries[row].numerator <= 0n) return { failure: { condition: "nonpositive_hankel_diagonal", row } };
    if (entries.some(value => value.numerator < 0n)) return { failure: { condition: "negative_hankel_entry", row } };
  }
  if (trace_weights) {
    const traced = traceLowerBound(values, trace_weights, upper_bound, ops);
    return traced.failure ? traced : nonnegativeBounds(traced);
  }

  const factor = Rational.integer((count - 1) ** 2);
  let largest = zero;
  for (const [row, entries] of values.entries()) {
    for (let column = row + 1; column < count; column++) {
      const cross = ops.multiply(entries[column], values[column][row]);
      const diagonal = ops.multiply(entries[row], values[column][column]);
      if (!ops.multiply(factor, cross).lessThan(diagonal)) {
        return { failure: { condition: "cross_product_bound", row, column } };
      }
      if (largest.lessThan(cross)) largest = cross;
    }
  }
  return nonnegativeBounds({ lower_bound: count, upper_bound,
    support_zeros: values.flat().filter(isZero).length, largest_cross_product: largest.toString() });
}

export function replayWeightedAutomataMinimum(queryRaw, certificateRaw) {
  const problem = inspectMinimumQuery(queryRaw);
  if (problem.error) return report({ status: "invalid", error: problem.error });
  const { query_sha256 } = problem;
  if (problem.failure) return report({ status: "rejected", query_sha256, failure: problem.failure });

  const certificate = readPacket(certificateRaw, minimumCertificateSchema);
  if (!certificate) return report({ status: "invalid", query_sha256, error: "invalid_certificate_shape" });
  const context = { query_sha256, certificate_sha256: sha256(certificateRaw) };
  if (certificate.query_sha256 !== query_sha256) {
    return report({ status: "rejected", ...context, failure: { condition: "query_digest_mismatch" } });
  }
  const ops = arithmetic();
  try {
    const checked = certificate.schema_version === minimumCertificateVersion ?
      checkMinor(problem, certificate, ops) : checkNonnegativeBound(problem, certificate, ops);
    if (checked.failure) return report({ status: "rejected", ...context, failure: checked.failure, work: ops.work });
    const equivalence = replayWeightedAutomata(equivalenceInput(problem, certificate.minimized),
      JSON.stringify(certificate.equivalence));
    if (equivalence.status !== "accepted") {
      return report({ status: equivalence.status === "limited" ? "limited" : "rejected",
        ...context, failure: { condition: "minimized_model_equivalence" }, equivalence, work: ops.work });
    }
    const { conclusion, ...bounds } = checked;
    return report({ status: "accepted", ...context, conclusion,
      original_states: problem.model.size, ...bounds, equivalence, work: ops.work });
  } catch (error) {
    if (!(error instanceof ArithmeticLimit)) throw error;
    return report({ status: "limited", ...context, reason: error.message, work: ops.work });
  }
}

function wordBasis(start, alphabet, extend, ops) {
  const { retain } = rowSpace(ops);
  const queue = [{ vector: start, letters: [] }];
  const basis = [];
  for (const item of queue) {
    if (!retain(item.vector)) continue;
    basis.push(item);
    for (const [symbol, letter] of alphabet.entries()) {
      queue.push({ vector: extend.vector(item.vector, symbol), letters: extend.word(item.letters, letter) });
    }
  }
  return basis;
}

function independentIndices(rows, ops) {
  const { retain } = rowSpace(ops);
  const indices = [];
  for (const [index, row] of rows.entries()) {
    if (retain(row)) indices.push(index);
  }
  return indices;
}

function discoverMinimum(problem, ops) {
  const { model, alphabet } = problem;
  const forward = wordBasis(model.initial, alphabet, {
    vector: (row, symbol) => rowProduct(row, model.transitions[symbol], model.size, ops),
    word: (word, symbol) => [...word, symbol]
  }, ops);
  const backward = wordBasis(model.final, alphabet, {
    vector: (column, symbol) => columnStep(model, column, symbol, ops),
    word: (word, symbol) => [symbol, ...word]
  }, ops);
  ops.work.forward_rows = forward.length;
  ops.work.backward_columns = backward.length;
  const observations = forward.map(({ vector }) => backward.map(column => dot(vector, column.vector, ops)));
  const prefixIndices = independentIndices(observations, ops);
  const rank = prefixIndices.length;
  if (!rank) {
    return { prefixes: [], suffixes: [], inverse: [], minimized: {
      initial: ["0"], transitions: alphabet.map(() => [["0"]]), final: ["0"]
    } };
  }
  const suffixIndices = independentIndices(backward.map((_, column) =>
    prefixIndices.map(row => observations[row][column])), ops);
  const prefixes = prefixIndices.map(index => forward[index]);
  const suffixes = suffixIndices.map(index => backward[index]);
  const { coordinates, retain } = rowSpace(ops);
  for (const row of prefixIndices) retain(suffixIndices.map(column => observations[row][column]));
  const inverse = prefixIndices.map((_, index) => coordinates(unitRow(rank, index)).coefficients);
  const evaluate = vector => suffixes.map(({ vector: column }) => dot(vector, column, ops));
  const state = vector => rowProduct(evaluate(vector), inverse, rank, ops).map(String);
  return { prefixes: prefixes.map(item => item.letters), suffixes: suffixes.map(item => item.letters),
    inverse: inverse.map(row => row.map(String)), minimized: {
      initial: state(model.initial),
      transitions: alphabet.map((_, symbol) => prefixes.map(({ vector }) =>
        state(rowProduct(vector, model.transitions[symbol], model.size, ops)))),
      final: prefixes.map(({ vector }) => dot(vector, model.final, ops).toString())
    }
  };
}

export function findWeightedAutomataMinimum(queryRaw) {
  const problem = inspectMinimumQuery(queryRaw);
  if (problem.error) return report({ status: "invalid", error: problem.error });
  const { query_sha256 } = problem;
  if (problem.failure) return report({ status: "rejected", query_sha256, failure: problem.failure });
  const ops = arithmetic();
  try {
    const candidate = discoverMinimum(problem, ops);
    const pair = equivalenceInput(problem, candidate.minimized);
    if (Buffer.byteLength(pair, "utf8") > maxPacketBytes) {
      return report({ status: "limited", query_sha256, reason: "equivalence_query_byte_budget", work: ops.work });
    }
    const equivalence = findWeightedAutomataCertificate(pair);
    if (equivalence.status !== "accepted" || !isEquivalenceCertificate(equivalence.certificate)) {
      return report({ status: equivalence.status === "limited" ? "limited" : "rejected",
        query_sha256, failure: { condition: "minimized_model_equivalence" }, equivalence, work: ops.work });
    }
    const certificate = { schema_version: minimumCertificateVersion, query_sha256,
      ...candidate, equivalence: equivalence.certificate };
    const raw = JSON.stringify(certificate);
    if (Buffer.byteLength(raw, "utf8") > maxPacketBytes) {
      return report({ status: "limited", query_sha256, reason: "certificate_byte_budget", work: ops.work });
    }
    const verification = replayWeightedAutomataMinimum(queryRaw, raw);
    if (verification.status !== "accepted") {
      return report({ status: verification.status, query_sha256, verification, work: ops.work });
    }
    return report({ status: "accepted", query_sha256, certificate, verification, work: ops.work,
      equivalence_discovery_work: equivalence.work });
  } catch (error) {
    if (!(error instanceof ArithmeticLimit)) throw error;
    return report({ status: "limited", query_sha256, reason: error.message, work: ops.work });
  }
}

export function findWeightedAutomataTraceWeights(queryRaw, certificateRaw) {
  const basis = readPacket(certificateRaw, minimumCertificateSchema);
  if (basis?.schema_version !== nonnegativeCertificateVersion || basis.transition_trace) {
    return report({ status: "invalid", error: "expected_nonnegative_bound_certificate" });
  }
  const count = basis.prefixes.length;
  const uniform = { ...basis, trace_weights: Array(count).fill("1") };
  const baseline = replayWeightedAutomataMinimum(queryRaw, JSON.stringify(uniform));
  if (baseline.status !== "accepted") return baseline;

  const problem = inspectMinimumQuery(queryRaw);
  const ops = arithmetic();
  const keepUniform = reason => report({ status: "accepted", query_sha256: problem.query_sha256,
    selection: "uniform", reason, certificate: uniform, verification: baseline, baseline, work: ops.work });
  try {
    const rows = [...hankelRows(problem, uniform, ops).rows()];
    const scaled = rows.map((row, i) => row.map(value => ops.divide(value, row[i])));
    const cross = scaled.map((row, i) => row.map((value, j) => ops.multiply(value, scaled[j][i])));
    const { retain, coordinates } = rowSpace(ops);
    for (const row of cross) {
      if (!retain(row)) return keepUniform("singular_trace_matrix");
    }
    const { coefficients } = coordinates(Array(count).fill(one));
    if (coefficients.some(value => value.numerator < 0n)) return keepUniform("negative_stationary_weight");

    const candidate = { ...basis, trace_weights: coefficients.map(String) };
    const checked = replayWeightedAutomataMinimum(queryRaw, JSON.stringify(candidate));
    if (checked.status !== "accepted") return keepUniform("candidate_replay_failed");
    const [oldScore, newScore] = decodeVector([baseline.trace_quotient, checked.trace_quotient]);
    if (!oldScore.lessThan(newScore)) return keepUniform("uniform_at_least_as_strong");
    return report({ status: "accepted", query_sha256: problem.query_sha256,
      selection: "stationary", certificate: candidate, verification: checked, baseline, work: ops.work });
  } catch (error) {
    if (!(error instanceof ArithmeticLimit)) throw error;
    return keepUniform(error.message);
  }
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...paths] = process.argv.slice(2);
  const commands = new Map([
    ["find", [findWeightedAutomataCertificate, [1]]], ["check", [replayWeightedAutomata, [2]]],
    ["minimize", [(query, packet) => packet === undefined ? findWeightedAutomataMinimum(query) :
      findWeightedAutomataTraceWeights(query, packet), [1, 2]]],
    ["check-minimum", [replayWeightedAutomataMinimum, [2]]]
  ]);
  const [run, counts] = commands.get(mode) ?? [undefined, []];
  let result;
  if (!counts.includes(paths.length) || paths.some(path => !path || path.startsWith("--")) ||
      paths.filter(path => path === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: weighted-automata-equivalence.mjs find <query> | minimize <query> [nonnegative-certificate] | check|check-minimum <query> <certificate>" });
  } else {
    try {
      const [query, certificate] = await Promise.all(paths.map(path => boundedInput(path)));
      result = run(query, certificate);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
