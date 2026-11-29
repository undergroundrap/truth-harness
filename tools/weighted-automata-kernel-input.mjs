import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Rational } from "../packages/core/dist/rational.js";
import { boundedInput } from "./pit-witness.mjs";
import { replayWeightedAutomata } from "./weighted-automata-equivalence.mjs";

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

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const paths = process.argv.slice(2);
  let result;
  if (paths.length !== 2 || paths.some(path => !path || path.startsWith("--")) || paths.filter(path => path === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: weighted-automata-kernel-input.mjs <canonical-query> <canonical-certificate>" });
  } else {
    try {
      const [query, certificate] = await Promise.all(paths.map(path => boundedInput(path)));
      result = prepareWeightedAutomataKernelInput(query, certificate);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2 }[result.status];
}
