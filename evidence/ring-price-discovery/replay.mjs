import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { discoverVertexPrices } from "../../tools/ring-price-discovery.mjs";
import { vertexPricePacket } from "../../tools/ring-vertex-prices.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { witnessPacket } from "../ring-triple-projection/fixtures.mjs";
import { changedTripleMasks } from "../ring-weighted-surcharge/oracle.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "84ce4631250d27730085969c9d7560ad60f4268cb3f2b41388f97c0bffe870f9");
const suite = JSON.parse(frozen);
const fresh = process.argv[2] === "--rediscover";
assert(process.argv.length === (fresh ? 3 : 2));
const saved = fresh ? undefined : JSON.parse(readFileSync(new URL("scored.json", import.meta.url)));

function checkRelaxedPaths(query, orders, paths) {
  const visits = query.widths.map(width => Array(width).fill(0));
  let cost = 0n;
  let deviating = 0;
  assert.equal(paths.length, query.sources.length);
  for (const [label, path] of paths.entries()) {
    assert.equal(path.length, query.widths.length);
    assert.equal(path[0], query.sources[label]);
    assert.equal(path.at(-1), query.targets[label]);
    for (const [layer, arcs] of query.transitions.entries()) {
      const from = path[layer];
      const to = path[layer + 1];
      const arc = arcs.find(([u, v]) => u === from && v === to);
      assert(arc);
      cost += BigInt(arc[2]);
      visits[layer + 1][to]++;
      if ((to + query.widths[0] - from) % query.widths[0] > 1) deviating |= 1 << label;
    }
  }
  assert(changedTripleMasks(orders.source_order, orders.target_order).every(triple => (triple & deviating) !== 0));
  return { cost, visits };
}

function checkSearch(problem, witness, recorded, options, expected) {
  const raw = JSON.stringify(problem.query);
  const run = fresh ? discoverVertexPrices(raw, witness, options) : recorded;
  assert.equal(run.status, expected.status);
  const checked = replayCyclicOrderRouting(raw, witness, { vertexPricesRaw: run.price_packet });
  assert.deepEqual(checked, run.verification);
  assert.equal(checked.status, "accepted");
  assert.equal(checked.lower_bound, expected.lower);
  assert.equal(checked.upper_bound, expected.upper);
  assert.equal(checked.joint_states_enumerated, 0);
  for (const round of run.rounds) {
    if (round.status === "unsat") continue;
    const { cost, visits } = checkRelaxedPaths(problem.query, checked, round.relaxed_paths);
    assert.equal(String(cost), round.relaxed_cost);
    const value = round.prices.reduce((sum, [layer, vertex, amount]) =>
      sum + BigInt(amount) * BigInt(visits[layer][vertex] - 1), cost);
    assert.equal(String(value), round.lower_bound);
    assert(round.prices.every(([, , amount]) => BigInt(amount) <= BigInt(run.max_price)));
  }
  return run;
}

function compare(problem, index) {
  const raw = JSON.stringify(problem.query);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, problem.upper_witness);
  const certificate = frontierPacket(problem.query, digest);
  const frontier = checkLayeredRoutingCertificate(raw, certificate);
  const unpriced = replayCyclicOrderRouting(raw, witness, { routeCostSurcharge: true });
  assert.equal(frontier.conclusion, "optimal");
  assert.equal(frontier.objective, problem.expected.optimum);
  assert.equal(unpriced.lower_bound, problem.expected.unpriced_lower);
  const single_prices = problem.single_prices.map((prices, i) => {
    const verdict = replayCyclicOrderRouting(raw, witness, { vertexPricesRaw: vertexPricePacket(digest, prices) });
    assert.equal(verdict.lower_bound, [problem.expected.first_only_lower, problem.expected.second_only_lower][i]);
    return verdict;
  });
  const search = checkSearch(problem, witness, saved?.cases[index].search, undefined,
    { status: "closed", lower: problem.expected.optimum, upper: problem.expected.optimum });
  const capped = checkSearch(problem, witness, saved?.cases[index].capped, { maxPrice: BigInt(problem.cap_control) },
    { status: "bounded", lower: problem.expected.capped_lower, upper: problem.expected.optimum });
  const reference = checkRelaxedPaths(problem.query, unpriced, problem.cap_reference_paths);
  const positive_loads = reference.visits.slice(1, -1).flatMap((row, layer) =>
    row.flatMap((count, vertex) => count > 1 ? [[layer + 1, vertex, count - 1]] : []));
  const ceiling = positive_loads.reduce((bound, [, , excess]) =>
    bound + BigInt(excess) * BigInt(problem.cap_control), reference.cost);
  assert.equal(String(ceiling), capped.verification.lower_bound);
  const capped_upper_certificate = { cost: String(reference.cost), positive_loads, ceiling: String(ceiling) };
  return {
    id: problem.id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(certificate),
    witness_bytes: Buffer.byteLength(witness),
    discovered_price_bytes: Buffer.byteLength(search.price_packet),
    frontier, unpriced, single_prices, search, capped, capped_upper_certificate
  };
}

const cases = suite.cases.map(compare);
const earlier = JSON.parse(readFileSync(new URL("../ring-vertex-prices/suite.json", import.meta.url), "utf8"));
const previous = earlier.cases.find(problem => problem.id === suite.continued_case);
const raw = JSON.stringify(previous.query);
const continuation = checkSearch(previous, witnessPacket(sha256(raw), previous.upper_witness),
  saved?.continuation, undefined, { status: "closed", lower: suite.continued_optimum, upper: suite.continued_optimum });

const problem = suite.cases[0];
const tamper = suite.tampered_witness;
const badPaths = structuredClone(problem.upper_witness);
badPaths[tamper.pair][tamper.layer] = tamper.position;
const badRaw = JSON.stringify(problem.query);
const rejected_witness = discoverVertexPrices(badRaw, witnessPacket(sha256(badRaw), badPaths));
assert.equal(rejected_witness.status, "rejected");
assert.equal(rejected_witness.verification.status, "rejected");
assert.deepEqual(rejected_witness.verification.failure, tamper.expected_failure);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, continuation, rejected_witness }, null, 2));
