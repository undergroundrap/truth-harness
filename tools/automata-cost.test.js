import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const fixture = JSON.parse(readFileSync(new URL(
  "../fixtures/weighted-paths/distinguishing-input.json", import.meta.url
), "utf8"));
const producer = fileURLToPath(new URL("../fixtures/weighted-paths/produce_labels.py", import.meta.url));
const { alphabet, fees, left, right, expected } = fixture;

function certifiedDistances(a, b) {
  const width = b.transitions.length;
  const vertex = (i, j) => i * width + j;
  const edges = a.transitions.flatMap((rowA, i) => b.transitions.flatMap((rowB, j) =>
    rowA.map((p, symbol) => [vertex(i, j), vertex(p, rowB[symbol]), fees[symbol]])));
  const graph = { vertex_count: a.transitions.length * width, source: vertex(a.start, b.start), edges };
  const produced = spawnSync("python", ["-I", producer], {
    input: JSON.stringify(graph) + "\n", timeout: 7000, killSignal: "SIGKILL",
    maxBuffer: 64 * 1024, windowsHide: true, shell: false
  });
  if (produced.error) throw produced.error;
  expect(produced.status, produced.stderr.toString("utf8")).toBe(0);
  const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(produced.stdout);
  expect(checkWeightedPathCertificate(raw)).toMatchObject({
    status: "accepted", proof_checker_backed: false,
    request_sha256: createHash("sha256").update(produced.stdout).digest("hex")
  });
  const { labels, schema_version: _schema, ...returnedGraph } = JSON.parse(raw);
  expect(returnedGraph).toEqual(graph);
  return labels.filter((_label, v) =>
    a.accepting.includes(Math.floor(v / width)) !== b.accepting.includes(v % width));
}

function accepts(machine, word) {
  const state = word.reduce((q, symbol) => machine.transitions[q][alphabet.indexOf(symbol)], machine.start);
  return machine.accepting.includes(state);
}

function wordCost(word) {
  return word.reduce((total, symbol) => total + BigInt(fees[alphabet.indexOf(symbol)]), 0n);
}

// This finite oracle uses strictly positive fees in the fixture, not the product graph.
function* wordsWithin(budget, prefix = []) {
  yield prefix;
  for (const [i, symbol] of alphabet.entries()) {
    const fee = BigInt(fees[i]);
    if (fee <= budget) yield* wordsWithin(budget - fee, [...prefix, symbol]);
  }
}

describe("weighted distinguishing inputs", () => {
  it("certifies a cheaper word than the shortest distinguishing word", () => {
    const labels = certifiedDistances(left, right);
    const distances = labels.filter(Boolean).map(label => BigInt(label.distance));
    const minimum = distances.reduce((a, b) => a < b ? a : b);
    expect(minimum).toBe(BigInt(expected.least_cost));

    const distinguishes = word => accepts(left, word) !== accepts(right, word);
    expect(distinguishes([])).toBe(false);
    expect(expected.shortest).toHaveLength(1);
    expect(distinguishes(expected.shortest)).toBe(true);
    expect(wordCost(expected.shortest)).toBe(9007199254740993n);
    expect(wordCost(expected.least_cost_word)).toBe(minimum);
    expect([...wordsWithin(minimum)].filter(distinguishes)).toEqual([expected.least_cost_word]);
  });

  it("certifies that all disagreeing pairs of two identical machines are unreachable", () => {
    const labels = certifiedDistances(left, left);
    expect(labels).toHaveLength(6);
    expect(labels.every(label => label === null)).toBe(true);
  });

  it("keeps a zero-cost empty witness when initial states disagree", () => {
    const initialMismatch = { ...right, accepting: [0, ...right.accepting] };
    expect(accepts(left, [])).not.toBe(accepts(initialMismatch, []));
    expect(wordCost([])).toBe(0n);
    const finite = certifiedDistances(left, initialMismatch).filter(Boolean);
    expect(finite[0]).toEqual({ distance: "0", rank: 0 });
  });
});
