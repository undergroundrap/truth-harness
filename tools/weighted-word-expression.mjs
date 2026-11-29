import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Rational } from "../packages/core/dist/rational.js";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "./weighted-automata-equivalence.mjs";

const maxPacketBytes = 65536;
const maxStates = 16;
const maxSymbols = 8;
const maxInputDigits = 128;
const maxCoefficientDigits = 2048;
const queryVersion = "truth-harness.weighted-word-expression.v0";
const certificateVersion = "truth-harness.weighted-word-expression-certificate.v0";
const automataVersion = "truth-harness.weighted-automata-equivalence.v0";
const symbol = z.string().max(16).regex(/^[A-Za-z0-9_-]+$/u);
const coefficient = z.string().max(maxInputDigits).regex(/^-?(?:0|[1-9][0-9]*)(?:\/[1-9][0-9]*)?$/u);
const price = z.string().max(maxCoefficientDigits).regex(/^(?:0|[1-9][0-9]*)$/u);
const expression = z.lazy(() => operators);
const operators = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("scalar"), value: coefficient }),
  z.strictObject({ op: z.literal("letter"), symbol, weight: coefficient }),
  z.strictObject({ op: z.literal("add"), terms: z.array(expression).min(2).max(maxStates) }),
  z.strictObject({ op: z.literal("concat"), factors: z.array(expression).min(2).max(maxStates) }),
  z.strictObject({ op: z.literal("star"), body: expression }),
  z.strictObject({ op: z.literal("inverse"), body: expression })
]);
const querySchema = z.strictObject({ schema_version: z.literal(queryVersion),
  alphabet: z.array(symbol).min(1).max(maxSymbols), left: expression, right: expression,
  letter_costs: z.array(price).min(1).max(maxSymbols).optional() });
const certificateSchema = z.strictObject({
  schema_version: z.literal(certificateVersion), query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  automata_certificate: z.record(z.string(), z.unknown())
});

const zero = Rational.integer(0);
const one = Rational.integer(1);
const zeros = count => Array(count).fill(zero);
const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const rat = value => new Rational(...value.split("/"));
const report = fields => ({
  schema_version: "truth-harness.weighted-word-expression-report.v0",
  scope: "rational-linear-representations-of-word-expressions",
  proof_checker_backed: false,
  ...fields
});

function read(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxPacketBytes) return;
  try {
    const result = schema.safeParse(parseUniqueJson(raw, { naturalNumbersOnly: true }));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

class CompileStop extends Error {
  constructor(status, condition, details = {}) {
    super(condition);
    this.status = status;
    this.details = { condition, ...details };
  }
}

function arithmetic() {
  const work = { scalar_operations: 0 };
  const measure = value => {
    work.scalar_operations++;
    if (value.numerator.toString().length + value.denominator.toString().length > maxCoefficientDigits) {
      throw new CompileStop("limited", "compiled_coefficient_digits");
    }
    return value;
  };
  return {
    work, multiply: (a, b) => measure(a.multiply(b)), add: (a, b) => measure(a.add(b)),
    divide: (a, b) => measure(a.divide(b))
  };
}

function dot(row, final, ops) {
  let weight = zero;
  for (const [i, value] of row.entries()) {
    if (value.numerator !== 0n && final[i].numerator !== 0n) {
      weight = ops.add(weight, ops.multiply(value, final[i]));
    }
  }
  return weight;
}

function directSum(left, right) {
  return {
    initial: [...left.initial, ...right.initial],
    transitions: left.transitions.map((matrix, symbol) => [
      ...matrix.map(row => [...row, ...zeros(right.initial.length)]),
      ...right.transitions[symbol].map(row => [...zeros(left.initial.length), ...row])
    ]),
    final: [...left.final, ...right.final]
  };
}

function concatenate(left, right, ops) {
  const scaledStart = weight => right.initial.map(value =>
    value.numerator === 0n || weight.numerator === 0n ? zero : ops.multiply(weight, value));
  return {
    initial: [...left.initial, ...scaledStart(dot(left.initial, left.final, ops))],
    transitions: left.transitions.map((matrix, symbol) => [
      ...matrix.map(row => [...row, ...scaledStart(dot(row, left.final, ops))]),
      ...right.transitions[symbol].map(row => [...zeros(left.initial.length), ...row])
    ]),
    final: [...zeros(left.initial.length), ...right.final]
  };
}

function properStar(model, ops) {
  if (model.initial.length >= maxStates) throw new CompileStop("limited", "compiled_state_budget");
  const constant = dot(model.initial, model.final, ops);
  if (constant.numerator !== 0n) {
    throw new CompileStop("rejected", "improper_star_operand", { constant: constant.toString() });
  }
  return {
    initial: [...model.initial, one],
    transitions: model.transitions.map(matrix => [
      ...matrix.map(row => {
        const stop = dot(row, model.final, ops);
        const continued = row.map((value, i) => model.initial[i].numerator === 0n || stop.numerator === 0n ?
          value : ops.add(value, ops.multiply(stop, model.initial[i])));
        return [...continued, zero];
      }),
      zeros(model.initial.length + 1)
    ]),
    final: [...model.final, one]
  };
}

function scaleModel(model, weight, ops) {
  return { ...model, initial: model.initial.map(value =>
    value.numerator === 0n ? zero : ops.multiply(value, weight)) };
}

function inverseModel(model, alphabet, ops) {
  if (model.initial.length + 2 > maxStates) throw new CompileStop("limited", "compiled_state_budget");
  const constant = dot(model.initial, model.final, ops);
  if (constant.numerator === 0n) throw new CompileStop("rejected", "singular_inverse_constant", { constant: "0" });
  const reciprocal = ops.divide(one, constant);
  const identity = { initial: [one], transitions: alphabet.map(() => [[zero]]), final: [one] };
  const proper = directSum(identity, scaleModel(model, reciprocal.negate(), ops));
  return scaleModel(properStar(proper, ops), reciprocal, ops);
}

function compile(expression, alphabet, ops) {
  const { op } = expression;
  if (op === "scalar") {
    return { initial: [rat(expression.value)], transitions: alphabet.map(() => [[zero]]), final: [one] };
  }
  if (op === "letter") {
    if (!alphabet.includes(expression.symbol)) {
      throw new CompileStop("rejected", "unknown_expression_symbol", { symbol: expression.symbol });
    }
    return { initial: [rat(expression.weight), zero], final: [zero, one],
      transitions: alphabet.map(letter => [[zero, letter === expression.symbol ? one : zero], [zero, zero]]) };
  }
  if (op === "star") return properStar(compile(expression.body, alphabet, ops), ops);
  if (op === "inverse") return inverseModel(compile(expression.body, alphabet, ops), alphabet, ops);
  const [first, ...rest] = op === "add" ? expression.terms : expression.factors;
  return rest.reduce((left, term) => {
    const right = compile(term, alphabet, ops);
    if (left.initial.length + right.initial.length > maxStates) {
      throw new CompileStop("limited", "compiled_state_budget");
    }
    return op === "add" ? directSum(left, right) : concatenate(left, right, ops);
  }, compile(first, alphabet, ops));
}

function normalize(model) {
  return { initial: model.initial.map(String), transitions: model.transitions.map(matrix =>
    matrix.map(row => row.map(String))), final: model.final.map(String) };
}

export function compileWeightedWordExpressionQuery(raw) {
  const query = read(raw, querySchema);
  if (!query) return report({ status: "invalid", error: "invalid_query_shape" });
  const { alphabet, letter_costs } = query;
  const query_sha256 = sha256(raw);
  if (new Set(alphabet).size !== alphabet.length) {
    return report({ status: "rejected", query_sha256, failure: { condition: "duplicate_alphabet_symbol" } });
  }
  if (letter_costs && letter_costs.length !== alphabet.length) {
    return report({ status: "rejected", query_sha256, failure: { condition: "letter_cost_dimension" } });
  }
  const ops = arithmetic();
  try {
    const left = normalize(compile(query.left, alphabet, ops));
    const right = normalize(compile(query.right, alphabet, ops));
    const automata_query = JSON.stringify({ schema_version: automataVersion, alphabet, left, right,
      ...(letter_costs && { letter_costs }) });
    if (Buffer.byteLength(automata_query, "utf8") > maxPacketBytes) {
      throw new CompileStop("limited", "compiled_query_byte_budget");
    }
    return report({ status: "prepared", query_sha256, automata_query, automata_query_sha256: sha256(automata_query),
      left_states: left.initial.length, right_states: right.initial.length, compilation_work: ops.work });
  } catch (error) {
    if (!(error instanceof CompileStop)) throw error;
    return report({ status: error.status, query_sha256, failure: error.details, compilation_work: ops.work });
  }
}

export function replayWeightedWordExpression(raw, certificateRaw) {
  const { status, automata_query, ...context } = compileWeightedWordExpressionQuery(raw);
  if (status !== "prepared") return report({ status, ...context });
  const certificate = read(certificateRaw, certificateSchema);
  if (!certificate) return report({ status: "invalid", ...context, error: "invalid_certificate_shape" });
  const receiptContext = { ...context, certificate_sha256: sha256(certificateRaw) };
  if (certificate.query_sha256 !== context.query_sha256) {
    return report({ status: "rejected", ...receiptContext, failure: { condition: "query_digest_mismatch" } });
  }
  const verification = replayWeightedAutomata(automata_query, JSON.stringify(certificate.automata_certificate));
  return report({ status: verification.status, ...receiptContext, verification });
}

export function findWeightedWordExpressionCertificate(raw) {
  const { status, automata_query, ...context } = compileWeightedWordExpressionQuery(raw);
  if (status !== "prepared") return report({ status, ...context });
  const solver = findWeightedAutomataCertificate(automata_query);
  if (solver.status !== "accepted") return report({ status: solver.status, ...context, solver });
  const certificate = { schema_version: certificateVersion, query_sha256: context.query_sha256,
    automata_certificate: solver.certificate };
  const serialized = JSON.stringify(certificate);
  if (Buffer.byteLength(serialized, "utf8") > maxPacketBytes) {
    return report({ status: "limited", ...context, failure: { condition: "certificate_byte_budget" } });
  }
  const verification = replayWeightedWordExpression(raw, serialized);
  if (verification.status !== "accepted") return verification;
  return report({ status: "accepted", ...context, certificate, verification, discovery_work: solver.work });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...paths] = process.argv.slice(2);
  let result;
  if (!((mode === "find" && paths.length === 1) || (mode === "check" && paths.length === 2)) ||
      paths.some(path => !path || path.startsWith("--")) || paths.filter(path => path === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: weighted-word-expression.mjs find <query> | check <query> <certificate>" });
  } else {
    try {
      const [query, certificate] = await Promise.all(paths.map(path => boundedInput(path)));
      result = mode === "find" ? findWeightedWordExpressionCertificate(query) : replayWeightedWordExpression(query, certificate);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
