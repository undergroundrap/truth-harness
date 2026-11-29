import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Rational } from "../packages/core/dist/rational.js";
import { boundedInput } from "./pit-witness.mjs";
import { replayWeightedAutomata } from "./weighted-automata-equivalence.mjs";
import { compileWeightedWordExpressionQuery, replayWeightedWordExpression } from "./weighted-word-expression.mjs";

const base = new URL("../docs/examples/lean-weighted-automata-equivalence/", import.meta.url);
const cost = new URL("../evidence/weighted-automata-minimum-cost/", import.meta.url);
const wire = new URL("../docs/examples/lean-weighted-automata-wire/Model.lean", import.meta.url);
const readSource = path => readFileSync(path, "utf8").replace(/\r\n/gu, "\n").trimEnd();
const sha256 = text => createHash("sha256").update(text).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.weighted-automata-kernel-input-report.v0",
  scope: "preparation-of-a-canonical-rational-automata-minimum-cost-claim",
  ...fields
});

const rational = text => new Rational(...text.split("/"));
const canonicalRow = row => row.map(value => rational(value).toString());
const canonicalMatrix = matrix => matrix.map(canonicalRow);
function canonicalModel(model) {
  return { initial: canonicalRow(model.initial), transitions: model.transitions.map(canonicalMatrix),
    final: canonicalRow(model.final) };
}

function leanRat(text) {
  const { numerator, denominator } = rational(text);
  if (denominator === 1n) return "(" + numerator + " : Rat)";
  return "((" + numerator + " : Rat) / " + denominator + ")";
}

const leanList = values => "[" + values.join(", ") + "]";
const leanVector = row => leanList(row.map(leanRat));
const leanMatrix = rows => leanList(rows.map(leanVector));
const select = (list, type, index, fallback) =>
  "((" + list + " : List " + type + ")[" + index + ".val]?.getD " + fallback + ")";
const rowDef = row => "fun i => " + select(leanVector(row), "Rat", "i", "0");
const matrixDef = rows => "fun i j => (" + select(leanMatrix(rows), "(List Rat)", "i", "[]") + "[j.val]?.getD 0)";
const tensors = matrices => "fun a i j => ((" + select(leanList(matrices.map(leanMatrix)),
  "(List (List Rat))", "a", "[]") + "[i.val]?.getD [])[j.val]?.getD 0)";

function modelDef(name, alphabetSize, model) {
  return [
    "private def " + name + " : WeightedWireModel " + alphabetSize + " " + model.initial.length + " :=",
    "  ⟨" + rowDef(model.initial) + ", " + tensors(model.transitions) + ", " + rowDef(model.final) + "⟩"
  ].join("\n");
}

function renderStatement(query, packet) {
  const [a, l, r, width] = [query.alphabet.length, query.left.initial.length,
    query.right.initial.length, packet.basis.length];
  return [
    "set_option maxRecDepth 8192 in",
    "set_option maxHeartbeats 1000000 in",
    "theorem weighted_wire_minimum_cost :",
    "    ∃ (left : WeightedWireModel " + a + " " + l + ")",
    "      (right : WeightedWireModel " + a + " " + r + ") (prices : Fin " + a + " → Nat)",
    "      (certificate : WeightedWireCostCertificate " + a + " " + (l + r) + " " + width + "),",
    "      weightedWireQueryJson weightedWireAlphabet left right prices = weightedWireInput ∧",
    "      weightedWireCertificateJson weightedWireAlphabet prices certificate = weightedWireWitness ∧",
    "      rationalAutomataWordCost prices certificate.word = certificate.cost ∧ certificate.cost = weightedWireClaim ∧",
    "      weightedWireValue left certificate.word = weightedWireLeftValue ∧",
    "      weightedWireValue right certificate.word = weightedWireRightValue ∧",
    "      weightedWireValue left certificate.word ≠ weightedWireValue right certificate.word ∧",
    "      ∀ word, weightedWireValue left word ≠ weightedWireValue right word →",
    "        certificate.cost ≤ rationalAutomataWordCost prices word := by"
  ].join("\n");
}

function renderDecoded(query, packet) {
  const [a, l, r, width] = [query.alphabet.length, query.left.initial.length,
    query.right.initial.length, packet.basis.length];
  const word = leanList(packet.word.map(symbol => "⟨" + query.alphabet.indexOf(symbol) + ", by decide⟩"));
  const closure = packet.transition_coordinates.map(rows =>
    rows.map(row => row ?? Array(width).fill("0")));
  return [
    "private def weightedWirePrices (a : Fin " + a + ") : Nat := " +
      select(leanList(query.letter_costs), "Nat", "a", "0"),
    modelDef("weightedWireLeft", a, query.left),
    modelDef("weightedWireRight", a, query.right),
    "private def weightedWirePacket : WeightedWireCostCertificate " + a + " " + (l + r) + " " + width + " :=",
    "  ⟨" + JSON.stringify(packet.query_sha256) + ", " + word + ", " + packet.cost + ",",
    "    fun i => " + select(leanList(packet.tags), "Nat", "i", "0") + ", " +
      matrixDef(packet.basis) + ", " + rowDef(packet.initial_coordinates) + ", " + tensors(closure) + "⟩"
  ].join("\n");
}

const discharge = [
  "  let left := weightedWireLeft",
  "  let right := weightedWireRight",
  "  let price := weightedWirePrices",
  "  let data := weightedWirePacket",
  "  have wordCost : rationalAutomataWordCost price data.word = data.cost := by decide +kernel",
  "  have startPoints : ∀ j, 0 < rationalAutomataWordCost price data.word →",
  "      rationalRowProduct data.start data.basis j = rationalPairRow left.initial (fun i => -right.initial i) j := by",
  "    decide +kernel",
  "  have stepPoints : ∀ a i j, data.tags i + price a < rationalAutomataWordCost price data.word →",
  "      rationalRowProduct (data.basis i) (rationalPairMatrix (left.transitions a) (right.transitions a)) j =",
  "        rationalRowProduct (data.closure a i) data.basis j := by",
  "    decide +kernel",
  "  have startSupport : rationalCostSupport data.tags 0 data.start := by",
  "    unfold rationalCostSupport",
  "    decide +kernel",
  "  have stepSupport : ∀ a i, data.tags i + price a < rationalAutomataWordCost price data.word →",
  "      rationalCostSupport data.tags (data.tags i + price a) (data.closure a i) := by",
  "    unfold rationalCostSupport",
  "    decide +kernel",
  "  have invisible : ∀ i, rationalAutomataOutput (data.basis i) (rationalPairRow left.final right.final) = 0 := by",
  "    decide +kernel",
  "  have difference : weightedWireValue left data.word ≠ weightedWireValue right data.word := by decide +kernel",
  "  have exactOptimum := rational_weighted_automata_minimum_cost left.transitions right.transitions",
  "    left.initial left.final right.initial right.final data.basis data.closure data.start price data.tags data.word",
  "    (fun positive => funext (fun j => startPoints j positive)) startSupport",
  "    (fun a i small => funext (fun j => stepPoints a i j small)) stepSupport invisible difference",
  "  refine ⟨left, right, price, data, by decide +kernel, by decide +kernel, wordCost,",
  "    by decide +kernel, by decide +kernel, by decide +kernel, difference, ?_⟩",
  "  intro word distinct",
  "  rw [← wordCost]",
  "  exact exactOptimum.2 word distinct"
].join("\n");

export function prepareWeightedAutomataKernelInput(queryRaw, certificateRaw) {
  const checked = replayWeightedAutomata(queryRaw, certificateRaw);
  if (checked.status !== "accepted" || checked.minimum_cost === undefined) {
    return report({ status: "rejected", failure: { condition: "accepted_cost_certificate_required", checked } });
  }
  const query = JSON.parse(queryRaw);
  const packet = JSON.parse(certificateRaw);
  const context = { query_sha256: checked.query_sha256, certificate_sha256: checked.certificate_sha256 };
  const reject = condition => report({ status: "rejected", ...context, failure: { condition } });
  if (packet.kind !== "cost-word") return reject("dense_cost_required_for_kernel_input");
  const canonicalQuery = { schema_version: query.schema_version, alphabet: query.alphabet,
    left: canonicalModel(query.left), right: canonicalModel(query.right), letter_costs: query.letter_costs };
  const canonicalPacket = { schema_version: packet.schema_version, query_sha256: packet.query_sha256,
    kind: packet.kind, word: packet.word, cost: packet.cost, tags: packet.tags, basis: canonicalMatrix(packet.basis),
    initial_coordinates: canonicalRow(packet.initial_coordinates),
    transition_coordinates: packet.transition_coordinates.map(rows =>
      rows.map(row => row === null ? null : canonicalRow(row))) };
  if (queryRaw !== JSON.stringify(canonicalQuery) + "\n") return reject("canonical_query_bytes_required");
  if (certificateRaw !== JSON.stringify(canonicalPacket) + "\n") return reject("canonical_certificate_bytes_required");

  const wireInputs = [
    "def weightedWireAlphabet (a : Fin " + query.alphabet.length + ") : String := " +
      select(leanList(query.alphabet.map(value => JSON.stringify(value))), "String", "a", "\"\""),
    "def weightedWireInput : String := " + JSON.stringify(queryRaw),
    "def weightedWireWitness : String := " + JSON.stringify(certificateRaw),
    "def weightedWireClaim : Nat := " + checked.minimum_cost,
    "def weightedWireLeftValue : Rat := " + leanRat(checked.left_value),
    "def weightedWireRightValue : Rat := " + leanRat(checked.right_value)
  ].join("\n");
  const sources = kind => [
    readSource(new URL(kind + ".lean", base)), readSource(new URL(kind + ".lean.inc", cost)),
    readSource(wire), wireInputs
  ];
  const statement = renderStatement(canonicalQuery, canonicalPacket);
  const challenge_source = [...sources("Challenge"), statement + "\n  sorry"].join("\n\n") + "\n";
  const solution_source = [...sources("Solution"), renderDecoded(canonicalQuery, canonicalPacket),
    statement + "\n" + discharge].join("\n\n") + "\n";
  return report({ status: "prepared", ...context, theorem: "weighted_wire_minimum_cost",
    minimum_cost: checked.minimum_cost, left_value: checked.left_value, right_value: checked.right_value,
    challenge_sha256: sha256(challenge_source), solution_sha256: sha256(solution_source),
    challenge_source, solution_source });
}


const expressionProofParts = ["weighted-automata-cauchy", "weighted-automata-star", "weighted-automata-compiler"];
const expressionWire = new URL("../docs/examples/lean-weighted-automata-wire/Expression.lean", import.meta.url);

function canonicalExpression(node) {
  if (node.op === "scalar") return { op: "scalar", value: rational(node.value).toString() };
  if (node.op === "letter") return { op: "letter", symbol: node.symbol, weight: rational(node.weight).toString() };
  if (node.op === "star") {
    const body = canonicalExpression(node.body);
    return body && { op: "star", body };
  }
  if (node.op !== "add" && node.op !== "concat") return undefined;
  const key = node.op === "add" ? "terms" : "factors";
  if (node[key].length !== 2) return undefined;
  const children = node[key].map(canonicalExpression);
  return children.every(Boolean) ? { op: node.op, [key]: children } : undefined;
}

function leanExpression(node, alphabet) {
  if (node.op === "scalar") return "(.scalar " + leanRat(node.value) + ")";
  if (node.op === "letter") {
    return "(.letter (" + alphabet.indexOf(node.symbol) + " : Fin " + alphabet.length + ") " + leanRat(node.weight) + ")";
  }
  if (node.op === "star") return "(.star " + leanExpression(node.body, alphabet) + ")";
  const [first, second] = node.op === "add" ? node.terms : node.factors;
  return "(." + node.op + " " + leanExpression(first, alphabet) + " " + leanExpression(second, alphabet) + ")";
}

function leanExpressionModel(node, alphabet, proper) {
  if (node.op === "scalar") return "(rationalScalarModel (Fin " + alphabet.length + ") " + leanRat(node.value) + ")";
  if (node.op === "letter") {
    return "(rationalLetterModel (" + alphabet.indexOf(node.symbol) + " : Fin " +
      alphabet.length + ") " + leanRat(node.weight) + ")";
  }
  if (node.op === "star") {
    const body = leanExpressionModel(node.body, alphabet, proper);
    proper.add(body);
    return "(rationalStarModel " + body + ")";
  }
  const [first, second] = node.op === "add" ? node.terms : node.factors;
  const operator = node.op === "add" ? "rationalSumModel" : "rationalProductModel";
  return "(" + operator + " " + leanExpressionModel(first, alphabet, proper) + " " +
    leanExpressionModel(second, alphabet, proper) + ")";
}

function expressionProofAccepted(query, compiled, span) {
  const letters = query.alphabet.length;
  const rank = span.basis.length;
  const width = compiled.left_states + compiled.right_states;
  const proper = new Set();
  const left = leanExpressionModel(query.left, query.alphabet, proper);
  const right = leanExpressionModel(query.right, query.alphabet, proper);
  return [
    "private def wireExpressionLeftModel : RationalWordModel (Fin " + letters + ") " + compiled.left_states + " := " + left,
    "private def wireExpressionRightModel : RationalWordModel (Fin " + letters + ") " + compiled.right_states + " := " + right,
    "private def wireExpressionLeft : RationalWordExpression (Fin " + letters + ") := " + leanExpression(query.left, query.alphabet),
    "private def wireExpressionRight : RationalWordExpression (Fin " + letters + ") := " + leanExpression(query.right, query.alphabet),
    "private def wireExpressionLeftPacked : Sigma (RationalWordModel (Fin " + letters + ")) := ⟨" +
      compiled.left_states + ", wireExpressionLeftModel⟩",
    "private def wireExpressionRightPacked : Sigma (RationalWordModel (Fin " + letters + ")) := ⟨" +
      compiled.right_states + ", wireExpressionRightModel⟩",
    "private def wireExpressionBasis : Fin " + rank + " → Fin " + width + " → Rat := " + matrixDef(span.basis),
    "private def wireExpressionInitial : Fin " + rank + " → Rat := " + rowDef(span.initial_coordinates),
    "private def wireExpressionClosure : Fin " + letters + " → Fin " + rank + " → Fin " + rank + " → Rat := " +
      tensors(span.transition_coordinates)
  ].join("\n");
}

function dischargeExpression(query) {
  const proper = new Set();
  leanExpressionModel(query.left, query.alphabet, proper);
  leanExpressionModel(query.right, query.alphabet, proper);
  const checks = [...proper].map((body,index) =>
    "  have properStar" + index + " : rationalModelCoefficient " + body + " [] = 0 := by decide +kernel");
  const rules = [...proper].map((_, index) => "properStar" + index);
  const lemmas = ["rationalCompileWordExpression", ...rules];
  return [
  ...checks,
  "  have preparedLeft : rationalCompileWordExpression wireExpressionLeft = some wireExpressionLeftPacked := by",
  "    simp [" + [...lemmas, "wireExpressionLeft", "wireExpressionLeftPacked", "wireExpressionLeftModel"].join(", ") + "]",
  "  have preparedRight : rationalCompileWordExpression wireExpressionRight = some wireExpressionRightPacked := by",
  "    simp [" + [...lemmas, "wireExpressionRight", "wireExpressionRightPacked", "wireExpressionRightModel"].join(", ") + "]",
  "  let left := wireExpressionLeftModel",
  "  let right := wireExpressionRightModel",
  "  have initPoints : ∀ j, rationalRowProduct wireExpressionInitial wireExpressionBasis j =",
  "      rationalPairRow left.initial (fun i => -right.initial i) j := by decide +kernel",
  "  have closePoints : ∀ a i j,",
  "      rationalRowProduct (wireExpressionBasis i) (rationalPairMatrix (left.matrices a) (right.matrices a)) j =",
  "        rationalRowProduct (wireExpressionClosure a i) wireExpressionBasis j := by decide +kernel",
  "  have invisible : ∀ i, rationalAutomataOutput (wireExpressionBasis i) (rationalPairRow left.final right.final) = 0 := by",
  "    decide +kernel",
  "  have equalWord := rational_weighted_automata_equivalent left.matrices right.matrices left.initial left.final",
  "    right.initial right.final wireExpressionBasis wireExpressionClosure wireExpressionInitial",
  "    (funext initPoints) (fun a i => funext (closePoints a i)) invisible",
  "  refine ⟨wireExpressionLeft, wireExpressionRight, by decide +kernel, ?_⟩",
  "  intro word",
  "  rw [← rational_word_compiler_sound wireExpressionLeft _ preparedLeft word,",
  "    ← rational_word_compiler_sound wireExpressionRight _ preparedRight word]",
  "  exact equalWord word"
].join("\n");
}

export function prepareWeightedExpressionKernelInput(queryRaw, certificateRaw) {
  const result = replayWeightedWordExpression(queryRaw, certificateRaw);
  if (result.status !== "accepted" || result.verification.conclusion !== "equivalent") {
    return report({ status: "rejected", scope: "preparation-of-canonical-word-expression-equivalence",
      failure: { condition: "accepted_expression_span_required", checked: result } });
  }
  const context = { scope: "preparation-of-canonical-word-expression-equivalence",
    query_sha256: result.query_sha256, certificate_sha256: result.certificate_sha256 };
  const reject = condition => report({ status: "rejected", ...context, failure: { condition } });
  const query = JSON.parse(queryRaw);
  if (query.letter_costs) return reject("unpriced_expression_required");
  const left = canonicalExpression(query.left);
  const right = canonicalExpression(query.right);
  if (!left || !right) return reject("binary_expression_required");
  const canonical = { schema_version: query.schema_version, alphabet: query.alphabet, left, right };
  if (queryRaw !== JSON.stringify(canonical) + "\n") return reject("canonical_query_bytes_required");
  const { automata_certificate: span } = JSON.parse(certificateRaw);
  if (span.kind !== "span") return reject("dense_span_required_for_kernel_input");
  const compiled = compileWeightedWordExpressionQuery(queryRaw);
  const wireInputs = [
    "def wireExpressionAlphabet (a : Fin " + query.alphabet.length + ") : String := " +
      select(leanList(query.alphabet.map(value => JSON.stringify(value))), "String", "a", "\"\""),
    "def wireExpressionInput : String := " + JSON.stringify(queryRaw)
  ].join("\n");
  const statement = [
    "set_option maxRecDepth 8192 in",
    "set_option maxHeartbeats 4000000 in",
    "theorem weighted_wire_expression_equivalent :",
    "    ∃ (left right : RationalWordExpression (Fin " + query.alphabet.length + ")),",
    "      rationalExpressionQueryJson wireExpressionAlphabet left right = wireExpressionInput ∧",
    "      ∀ word, rationalExpressionCoefficient left word = rationalExpressionCoefficient right word := by"
  ].join("\n");
  const sources = kind => [readSource(new URL(kind + ".lean", base)),
    ...expressionProofParts.map(part => readSource(new URL("../evidence/" + part + "/" + kind + ".lean.inc", import.meta.url))),
    readSource(new URL(kind + ".lean.inc", cost)), readSource(wire),
    readSource(expressionWire), wireInputs];
  const challenge_source = [...sources("Challenge"), statement + "\n  sorry"].join("\n\n") + "\n";
  const solution_source = [...sources("Solution"), expressionProofAccepted(canonical, compiled, span),
    statement + "\n" + dischargeExpression(canonical)].join("\n\n") + "\n";
  return report({ status: "prepared", ...context, theorem: "weighted_wire_expression_equivalent",
    conclusion: "equivalent", challenge_sha256: sha256(challenge_source), solution_sha256: sha256(solution_source),
    challenge_source, solution_source });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const paths = process.argv.slice(2);
  let result;
  const expression = paths[0] === "--expression";
  if (expression) paths.shift();
  if (paths.length !== 2 || paths.some(path => !path || path.startsWith("--")) || paths.filter(path => path === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: weighted-automata-kernel-input.mjs [--expression] <canonical-query> <canonical-certificate>" });
  } else {
    try {
      const [query, certificate] = await Promise.all(paths.map(path => boundedInput(path)));
      result = expression ? prepareWeightedExpressionKernelInput(query, certificate) : prepareWeightedAutomataKernelInput(query, certificate);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2 }[result.status];
}
