import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Rational } from "../packages/core/dist/rational.js";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const queryVersion = "truth-harness.weighted-automata-equivalence.v0";
const certificateVersion = "truth-harness.weighted-automata-equivalence-certificate.v0";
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
const automaton = z.strictObject({
  initial: z.array(entry).min(1).max(maxStates),
  transitions: z.array(matrix).min(1).max(maxAlphabet),
  final: z.array(entry).min(1).max(maxStates)
});
const querySchema = z.strictObject({
  schema_version: z.literal(queryVersion),
  alphabet: z.array(symbolSchema).min(1).max(maxAlphabet),
  left: automaton, right: automaton,
  letter_costs: z.array(naturalCost).min(1).max(maxAlphabet).optional()
});
const certificateHeader = {
  schema_version: z.literal(certificateVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u)
};
const certificateSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...certificateHeader, kind: z.literal("span"), basis: matrix,
    initial_coordinates: vector, transition_coordinates: z.array(matrix).max(maxAlphabet)
  }),
  z.strictObject({ ...certificateHeader, kind: z.literal("word"), word: z.array(symbolSchema).max(64) }),
  z.strictObject({
    ...certificateHeader, kind: z.literal("cost-word"), word: z.array(symbolSchema).max(64),
    cost: summedCost, basis: matrix, tags: z.array(summedCost).max(maxDimension),
    initial_coordinates: vector,
    transition_coordinates: z.array(z.array(vector.nullable()).max(maxDimension)).max(maxAlphabet)
  })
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
    const size = model.initial.length;
    if (model.final.length !== size) return { query_sha256, failure: { condition: "final_dimension", side } };
    if (model.transitions.length !== alphabet.length || model.transitions.some(rows =>
      rows.length !== size || rows.some(row => row.length !== size))) {
      return { query_sha256, failure: { condition: "transition_shape", side } };
    }
    models.push({
      size, initial: decodeVector(model.initial), final: decodeVector(model.final),
      transitions: model.transitions.map(rows => rows.map(decodeVector))
    });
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

function checkSpan(problem, certificate, ops, budget) {
  const { basis, initial_coordinates, transition_coordinates } = certificate;
  const width = problem.initial.length;
  const rank = basis.length;
  if (rank > width || basis.some(row => row.length !== width) || initial_coordinates.length !== rank ||
      transition_coordinates.length !== problem.alphabet.length || transition_coordinates.some(rows =>
        rows.length !== rank || rows.some(row => row !== null && row.length !== rank))) {
    return { failure: { condition: "span_dimensions" } };
  }
  const tags = certificate.tags?.map(BigInt);
  if (tags && (tags.length !== rank || tags.some(cost => cost >= budget))) {
    return { failure: { condition: "invalid_basis_tags" } };
  }
  if (budget === 0n) return { basis_rows: 0, closure_equalities: 0 };

  const vectors = basis.map(decodeVector);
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
  if (certificate.kind === "span") {
    const checked = checkSpan(problem, certificate, ops);
    return checked.failure ? checked : { conclusion: "equivalent", ...checked };
  }
  const distinguishing = checkWord(problem, certificate.word, ops);
  if (distinguishing.failure || certificate.kind === "word") return distinguishing;
  if (!problem.letterCosts) return { failure: { condition: "missing_letter_costs" } };

  const cost = certificate.word.reduce(
    (total, symbol) => total + problem.letterCosts[problem.alphabet.indexOf(symbol)], 0n);
  if (cost.toString() !== certificate.cost) return { failure: { condition: "word_cost" } };
  const checked = checkSpan(problem, certificate, ops, cost);
  if (checked.failure) return checked;
  return { ...distinguishing, ...checked, minimum_cost: certificate.cost };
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

function discoverCertificate(problem, ops) {
  const basis = [];
  const pivots = [];
  const tags = [];
  const queue = [{ row: problem.initial, word: [], cost: 0n }];
  function coordinates(input, rank = basis.length) {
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

  for (let next = 0; next < queue.length; next++) {
    if (problem.letterCosts) {
      let least = next;
      for (let candidate = next + 1; candidate < queue.length; candidate++) {
        if (queue[candidate].cost < queue[least].cost) least = candidate;
      }
      if (least !== next) queue.splice(next, 0, queue.splice(least, 1)[0]);
    }
    const { row, word, cost } = queue[next];
    ops.work.words_examined++;
    if (!isZero(dot(row, problem.final, ops))) {
      if (!problem.letterCosts) return { ...header, kind: "word", word };
      const cheaperTags = tags.filter(tag => tag < cost);
      return { ...header, kind: "cost-word", word, cost: cost.toString(),
        tags: cheaperTags.map(String), ...span(cheaperTags.length, cost) };
    }

    const { residual, coefficients } = coordinates(row);
    const index = residual.findIndex(value => !isZero(value));
    if (index === -1) continue;
    const leading = residual[index];
    pivots.push({
      index, vector: residual.map(value => ops.divide(value, leading)),
      coordinates: [...coefficients.map(value => ops.divide(value.negate(), leading)), ops.divide(one, leading)]
    });
    basis.push(row);
    tags.push(cost);
    for (const [symbolIndex, symbol] of problem.alphabet.entries()) {
      queue.push({ row: combinedStep(problem, row, symbolIndex, ops), word: [...word, symbol],
        cost: cost + (problem.letterCosts?.[symbolIndex] ?? 0n) });
    }
  }

  return { ...header, kind: "span", ...span() };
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

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...paths] = process.argv.slice(2);
  let result;
  if (((mode !== "find" || paths.length !== 1) && (mode !== "check" || paths.length !== 2)) ||
      paths.some(path => !path || path.startsWith("--")) || paths.filter(path => path === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: weighted-automata-equivalence.mjs find <query> | weighted-automata-equivalence.mjs check <query> <certificate>" });
  } else {
    try {
      const [query, certificate] = await Promise.all(paths.map(path => boundedInput(path)));
      result = mode === "find" ? findWeightedAutomataCertificate(query) : replayWeightedAutomata(query, certificate);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
