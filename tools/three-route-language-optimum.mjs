import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagCostCeilingSchema, dagVertexIndex, dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { vertexPriceEntriesSchema, vertexPrices } from "./three-route-kernel-input.mjs";
import { inspectThreeRouteLanguage } from "./three-route-language.mjs";

const models = new URL("../docs/examples/lean-three-route-wire/", import.meta.url);
const pathSchema = z.array(dagVertexIndex).min(1).max(dagVertexLimit);
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/u);
const witnessSchema = z.strictObject({ schema_version: z.literal("truth-harness.three-route-language-witness.v0"),
  query_sha256: digestSchema, cost: dagCostCeilingSchema, paths: z.tuple([pathSchema, pathSchema, pathSchema]) });
const priceSchema = z.strictObject({ schema_version: z.literal("truth-harness.three-route-language-prices.v0"),
  query_sha256: digestSchema, prices: vertexPriceEntriesSchema });
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const lanes = [0, 1, 2];
const leanInt = value => String(value).startsWith("-") ? "(" + String(value) + ")" : String(value);
const leanList = values => "[" + values.join(", ") + "]";
const abs = value => value < 0n ? -value : value;
const report = fields => ({ schema_version: "truth-harness.three-route-language-optimum-report.v0",
  scope: "typed-physical-capacity-optimum-using-automaton-product-potentials", ...fields });

function validateWitness(query, rows, witness) {
  const used = new Set();
  const routeCosts = [], finalStates = [];
  for (const [lane, path] of witness.paths.entries()) {
    if (path[0] !== query.sources[lane] || path.at(-1) !== query.targets[lane]) {
      return { failure: { condition: "wrong_path_terminals", lane } };
    }
    const automaton = query.automata[lane];
    let state = automaton.initial, cost = 0n;
    for (const [index, vertex] of path.entries()) {
      if (used.has(vertex)) return { failure: { condition: "physical_vertex_reused", lane, vertex } };
      used.add(vertex);
      if (index === 0) continue;
      const prior = path[index - 1];
      const arc = rows[lane][prior]?.find(({ to }) => to === vertex);
      if (!arc) return { failure: { condition: "missing_owned_path_edge", lane, arc: [prior, vertex] } };
      state = automaton.transitions[state][arc.index];
      cost += arc.cost;
    }
    if (!automaton.accepting.includes(state)) return { failure: { condition: "path_word_rejected", lane, state } };
    routeCosts.push(cost);
    finalStates.push(state);
  }
  const actual = String(routeCosts.reduce((sum, cost) => sum + cost, 0n));
  if (actual !== witness.cost) return { failure: { condition: "incorrect_witness_cost", actual } };
  return { routeCosts, finalStates };
}

function pricedProductRows(query, rows, fees) {
  return query.automata.map(({ initial, transitions }, lane) => {
    const count = transitions.length;
    const volume = rows[lane].reduce((total, row) =>
      total + row.reduce((sum, arc) => sum + abs(arc.cost + fees[arc.to]), 0n), 0n);
    const potential = Array.from({ length: query.vertex_count }, () => Array(count).fill(2n * volume + 1n));
    potential[query.sources[lane]][initial] = 0n;
    for (const [vertex, outgoing] of rows[lane].entries()) {
      for (const { to, cost, index } of outgoing) {
        for (const [state, row] of transitions.entries()) {
          const at = row[index];
          const via = potential[vertex][state] + cost + fees[to];
          if (via < potential[to][at]) potential[to][at] = via;
        }
      }
    }
    return potential;
  });
}

const theorem = [
  "set_option maxRecDepth 8192 in",
  "set_option maxHeartbeats 1000000 in",
  "theorem three_wire_language_optimum :",
  "    ∃ query witness, rwJsonQuery query = canonicalRegularQuery ∧ rwJsonWitness witness = canonicalRegularWitness ∧",
  "      query.alphabet = canonicalRegularAlphabet ∧ rwQueryWellFormed query = true ∧",
  "      witness.cost = canonicalRegularCost ∧ RegularWireOptimal query witness := by"
].join("\n");

export function renderRegularWireOptimumInputs({ query, witness, routeCosts, finalStates }) {
  const j = JSON.stringify;
  const pathParts = path => ["[", ...path.flatMap((vertex, index) => index ? [",", String(vertex)] : [String(vertex)]), "]"];
  const queryParts = ["{\"schema_version\":\"" + query.schema_version + "\",\"vertex_count\":", String(query.vertex_count),
    ",\"sources\":", j(query.sources), ",\"targets\":", j(query.targets), ",\"alphabet\":", j(query.alphabet),
    ",\"automata\":[", j(query.automata[0]), ",", j(query.automata[1]), ",", j(query.automata[2]), "],\"edges\":[",
    ...query.edges.flatMap((arc, index) => index ? [",", j(arc)] : [j(arc)]), "]}\n"];
  const witnessParts = ["{\"schema_version\":\"" + witness.schema_version + "\",\"query_sha256\":\"", witness.query_sha256,
    "\",\"cost\":\"", witness.cost, "\",\"paths\":[", ...pathParts(witness.paths[0]), ",", ...pathParts(witness.paths[1]), ",",
    ...pathParts(witness.paths[2]), "]}\n"];
  if (queryParts.join("") !== canonical(query) || witnessParts.join("") !== canonical(witness)) {
    throw new Error("canonical_fragments_do_not_match_input");
  }
  const trusted = [
    "def canonicalRegularQueryParts : List String := " + leanList(queryParts.map(j)),
    "def canonicalRegularWitnessParts : List String := " + leanList(witnessParts.map(j)),
    "def canonicalRegularQuery : String := String.join canonicalRegularQueryParts",
    "def canonicalRegularWitness : String := String.join canonicalRegularWitnessParts",
    "def canonicalRegularAlphabet : List String := " + leanList(query.alphabet.map(j)),
    "def canonicalRegularCost : Int := " + leanInt(witness.cost)
  ];
  const dfas = query.automata.map(({ initial, accepting, transitions }) =>
    "⟨" + initial + ", " + leanList(accepting) + ", " + leanList(transitions.map(leanList)) + "⟩");
  const arcs = query.edges.map(([from, to, cost, mask, symbol]) =>
    "⟨⟨" + [from, to, leanInt(cost), mask].join(", ") + "⟩, " + j(symbol) + "⟩");
  const decoded = [
    "private def regularQuery : RegularWireQuery := ⟨" + [query.vertex_count, ...query.sources, ...query.targets,
      leanList(query.alphabet.map(j)), ...dfas, leanList(arcs)].join(", ") + "⟩",
    "private def regularWitness : MaskedWireWitness := ⟨" + [j(witness.query_sha256), leanInt(witness.cost),
      ...witness.paths.map(leanList)].join(", ") + "⟩"
  ];
  const proof = [
    "  have graphParts : rwQueryParts regularQuery = canonicalRegularQueryParts := by decide",
    "  have witnessParts : rwWitnessParts regularWitness = canonicalRegularWitnessParts := by decide",
    "  refine ⟨regularQuery, regularWitness, congrArg String.join graphParts, congrArg String.join witnessParts, rfl, by decide, by decide, ?_⟩",
    "  constructor",
    "  · refine ⟨" + routeCosts.map(leanInt).join(", ") + ", ?_, ?_, ?_, by decide, by decide⟩",
    ...lanes.flatMap(lane => [
      "    · refine ⟨" + finalStates[lane] + ", by decide, ?_⟩",
      "      exact rw_path_cost_sound regularQuery.edges regularQuery.alphabet regularQuery.dfa" + lane + " " + lane +
        " regularWitness.path" + lane + " regularQuery.dfa" + lane + ".initial " + finalStates[lane] + " " + leanInt(routeCosts[lane]) + " (by decide)"
    ])
  ];
  return { trusted, decoded, proof };
}

function render({ query, witness, routeCosts, finalStates, prices, potentials, floors }) {
  const { trusted, decoded, proof } = renderRegularWireOptimumInputs({ query, witness, routeCosts, finalStates });
  decoded.push(
    "private def regularFees : List (Nat × Int) := " + leanList(prices.map(([vertex, fee]) => "(" + vertex + ", " + leanInt(fee) + ")")),
    ...potentials.map((row, lane) => "private def regularD" + lane + " (vertex state : Nat) : Int := (((" +
      leanList(row.map(states => leanList(states.map(leanInt)))) + " : List (List Int))[vertex]?).getD [])[state]?.getD 0")
  );
  proof.push(
    "  · exact rw_priced_lower regularQuery regularFees regularD0 regularD1 regularD2 " + floors.map(leanInt).join(" "),
    "      (mw_fee_check_sound regularFees (by decide)) (by decide) (by decide) (by decide)",
    "      (by decide) (by decide) (by decide) (by decide) (by decide) (by decide)"
  );
  const common = ["Model.lean", "Regular.lean"].map(file =>
    readFileSync(new URL(file, models), "utf8").replace(/\r\n/gu, "\n").trimEnd()).join("\n\n") +
    "\n\n" + trusted.join("\n") + "\n\n";
  return { challenge_source: common + theorem + "\n  sorry\n",
    solution_source: common + decoded.join("\n") + "\n\n" + theorem + "\n" + proof.join("\n") + "\n" };
}

export function inspectRegularWireOptimumInputs(queryRaw, witnessRaw) {
  const input = inspectThreeRouteLanguage(queryRaw);
  if (input.error) return { failure: { condition: input.error } };
  const { query, query_sha256, graph } = input;
  const reject = failure => ({ query_sha256, failure });
  if (graph.condition) return reject(graph);
  if (queryRaw !== canonical(query)) return reject({ condition: "canonical_query_bytes_required" });
  const witness = readDagReplayPacket(witnessRaw, witnessSchema);
  if (!witness || witnessRaw !== canonical(witness)) return reject({ condition: "canonical_witness_required" });
  if (witness.query_sha256 !== query_sha256) return reject({ condition: "witness_query_digest_mismatch" });
  const checked = validateWitness(query, graph.rows, witness);
  if (checked.failure) return reject(checked.failure);
  return { query, query_sha256, graph, witness, ...checked };
}

export function prepareThreeRouteLanguageOptimum(queryRaw, witnessRaw, pricesRaw) {
  const { failure, query, query_sha256, graph, witness, routeCosts, finalStates } =
    inspectRegularWireOptimumInputs(queryRaw, witnessRaw);
  if (query_sha256 === undefined) return report({ status: "rejected", failure });
  const reject = failure => report({ status: "rejected", query_sha256, failure });
  if (failure) return reject(failure);
  const hint = readDagReplayPacket(pricesRaw, priceSchema);
  if (!hint || hint.query_sha256 !== query_sha256) return reject({ condition: "query_bound_physical_prices_required" });
  const priced = vertexPrices(query, hint.prices);
  if (priced.failure) return reject(priced.failure);
  const potentials = pricedProductRows(query, graph.rows, priced.fee);
  const floors = query.automata.map(({ accepting }, lane) => {
    const row = potentials[lane][query.targets[lane]];
    return accepting.reduce((value, state) => row[state] < value ? row[state] : value, row[accepting[0]]);
  });
  const lower_bound = String(floors.reduce((sum, floor) => sum + floor, 0n) - priced.total);
  const upper_bound = witness.cost;
  const context = { query_sha256, witness_sha256: hash(witnessRaw), prices_sha256: hash(pricesRaw), lower_bound, upper_bound,
    lane_floors: floors.map(String), final_states: finalStates };
  if (BigInt(lower_bound) > BigInt(upper_bound)) return reject({ condition: "inconsistent_optimum_bounds" });
  if (lower_bound !== upper_bound) return report({ status: "bounded", ...context });
  const proof = render({ query, witness, routeCosts, finalStates, prices: hint.prices, potentials, floors });
  return report({ status: "prepared", ...context, theorem: "three_wire_language_optimum",
    challenge_sha256: hash(proof.challenge_source), solution_sha256: hash(proof.solution_source), ...proof });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 3 || args.some(arg => !arg || arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: three-route-language-optimum.mjs <canonical-query> <canonical-witness> <prices>" });
  } else {
    try {
      const [query, witness, prices] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareThreeRouteLanguageOptimum(query, witness, prices);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
