import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "92d133d0cd5a114441e9d8bfc2434d5275a4d87684d5816d67d3d8b4df0a6184");
const suite = JSON.parse(bytes);
const { alphabet, stages, weights, expected } = suite;
const masses = weights.map(BigInt);

function graph(split, switches, edit, arcMasses = masses) {
  const layers = [["s"], ...Array.from({ length: stages - 1 }, (_, i) =>
    split ? ["x" + (i + 1), "y" + (i + 1)] : ["x" + (i + 1)]), ["t"]];
  const edges = layers.slice(0, -1).flatMap((layer, stage) => layer.flatMap((from, lane) =>
    alphabet.map((label, letter) => {
      const next = layers[stage + 1];
      const to = next.length === 1 ? next[0] : next[letter && switches.includes(stage) ? 1 - lane : lane];
      return { from, to, label, multiplicity: String(arcMasses[stage] + BigInt(letter)) };
    })));
  if (edit) edges.push({ from: "y" + (stages - 1), to: "t", label: "a", multiplicity: "1" });
  return { topological_order: layers.flat(), source: "s", sink: "t", edges };
}

function labeledDagModel(input, vocabulary) {
  const nodes = input.topological_order;
  const numbers = new Map(nodes.map((node, position) => [node, position]));
  const symbols = new Map(vocabulary.map((symbol, position) => [symbol, position]));
  if (numbers.size !== nodes.length || !numbers.has(input.source) || !numbers.has(input.sink)) {
    return { failure: "invalid_graph_vertices" };
  }
  const matrices = vocabulary.map(() => nodes.map(() => nodes.map(() => 0n)));
  for (const edge of input.edges) {
    const from = numbers.get(edge.from);
    const to = numbers.get(edge.to);
    const letter = symbols.get(edge.label);
    if (from === undefined || to === undefined) return { failure: "unknown_edge_vertex" };
    if (from >= to) return { failure: "non_forward_edge" };
    if (letter === undefined) return { failure: "unknown_edge_label" };
    if (typeof edge.multiplicity !== "string" || !/^[1-9][0-9]{0,255}$/u.test(edge.multiplicity)) {
      return { failure: "invalid_edge_multiplicity" };
    }
    matrices[letter][from][to] += BigInt(edge.multiplicity);
  }
  const unit = endpoint => nodes.map(vertex => vertex === endpoint ? "1" : "0");
  return { model: { initial: unit(input.source), transitions: matrices.map(matrix => matrix.map(row => row.map(String))),
    final: unit(input.sink) } };
}

const chain = graph(false, [], false);
const split = graph(true, [suite.split_switch_stage], false);
const routed = graph(true, [suite.split_switch_stage, expected.routing_only_stage], false);
const edited = graph(true, [suite.split_switch_stage], true);
const query = (first, second) => JSON.stringify({
  schema_version: "truth-harness.weighted-automata-equivalence.v0", alphabet,
  left: labeledDagModel(first, alphabet).model, right: labeledDagModel(second, alphabet).model,
  letter_costs: suite.letter_costs
});
function check(queryRaw, conclusion) {
  const found = findWeightedAutomataCertificate(queryRaw);
  assert.equal(found.status, "accepted", JSON.stringify(found.failure ?? found.reason));
  const certificate = JSON.stringify(found.certificate);
  const verified = replayWeightedAutomata(queryRaw, certificate);
  assert.equal(verified.conclusion, conclusion);
  assert.deepEqual(verified, found.verification);
  return { certificate: found.certificate, certificate_bytes: Buffer.byteLength(certificate),
    replay: verified, discovery: found.work };
}
assert.equal(chain.topological_order.length, expected.chain_states);
assert.equal(split.topological_order.length, expected.split_states);
const raw = query(chain, split);
const result = check(raw, "equivalent");
const routedScore = check(query(chain, routed), "equivalent");
const mutated = query(chain, edited);
const counter = check(mutated, "inequivalent");
assert.deepEqual(counter.replay.word, expected.edited_word);
for (const key of ["minimum_cost", "left_value", "right_value"]) assert.equal(counter.replay[key], expected[key]);

const wrongLabel = structuredClone(split);
wrongLabel.edges[0].label = "c";
const back = structuredClone(split);
back.edges.push({ from: "t", to: "s", label: "a", multiplicity: "1" });
const stale = replayWeightedAutomata(mutated, JSON.stringify(result.certificate));
const falseWord = replayWeightedAutomata(mutated, JSON.stringify({
  schema_version: counter.certificate.schema_version, query_sha256: counter.certificate.query_sha256,
  kind: "word", word: alphabet[0].repeat(stages).split("")
}));
const controls = { stale: stale.failure?.condition, back_edge: labeledDagModel(back, alphabet).failure,
  unknown_letter: labeledDagModel(wrongLabel, alphabet).failure, false_word: falseWord.failure?.condition };
assert.deepEqual(controls, suite.controls);
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify({ chain, split, routed, edited, alphabet, stages, prices: suite.letter_costs })
}));
assert.deepEqual(oracle.distinguishing_words, [counter.replay.word]);
assert.equal(oracle.minimum_cost, counter.replay.minimum_cost);
assert.equal(oracle.total_expanded_paths, expected.total_expanded_paths);

function reverseGraph(input) {
  return { topological_order: input.topological_order.slice().reverse(), source: input.sink, sink: input.source,
    edges: input.edges.map(({ from, to, ...detail }) => ({ from: to, to: from, ...detail })) };
}
function reverseComparison(left, right, mutation, baseline, match, minimum) {
  const leftReverse = reverseGraph(left);
  const rightReverse = reverseGraph(right);
  const editedReverse = reverseGraph(mutation);
  const equivalent = check(query(leftReverse, rightReverse), "equivalent");
  const distinguish = check(query(leftReverse, editedReverse), "inequivalent");
  assert.equal(distinguish.replay.minimum_cost, minimum);
  assert.deepEqual(distinguish.replay.word, match.slice().reverse());
  assert.ok(equivalent.replay.basis_rows < baseline.replay.basis_rows);
  assert.ok(equivalent.certificate_bytes < baseline.certificate_bytes);
  return { equivalent, distinguish };
}

const reversed = reverseComparison(chain, split, edited, result, counter.replay.word, counter.replay.minimum_cost);
const holdoutBytes = readFileSync(new URL("reversed-holdout.json", import.meta.url));
const holdout_sha256 = createHash("sha256").update(holdoutBytes).digest("hex");
assert.equal(holdout_sha256, "64bf1b9455a56b0d637da37bd90899e97746bcf098cdc1a04126b7358270c666");
const held = JSON.parse(holdoutBytes);
const heldMasses = held.weights.map(BigInt);
const heldChain = graph(false, [], false, heldMasses);
const heldSplit = graph(true, [held.switch_stage], false, heldMasses);
const heldEdited = graph(true, [held.switch_stage], true, heldMasses);
const heldForward = check(query(heldChain, heldSplit), "equivalent");
assert.equal(heldForward.replay.basis_rows, held.expected.forward_basis_rows);
const heldReverse = reverseComparison(heldChain, heldSplit, heldEdited, heldForward,
  held.expected.original_witness, held.expected.min_cost);
assert.equal(heldReverse.equivalent.replay.basis_rows, held.expected.reversed_basis_rows);
assert.deepEqual(heldReverse.distinguish.replay.word, held.expected.reversed_witness);
const heldOracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify({ chain: heldChain, split: heldSplit,
    routed: heldSplit, edited: heldEdited, alphabet, stages, prices: suite.letter_costs })
}));
assert.equal(heldOracle.minimum_cost, held.expected.min_cost);
assert.deepEqual(heldOracle.distinguishing_words, [held.expected.original_witness]);
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id: suite.id, result, routed: routedScore,
  edited: counter, oracle, reversed }], holdout: { id: held.id, holdout_sha256,
    forward: heldForward, reversed: heldReverse, oracle: heldOracle }, controls }, null, 2));
