import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { replayCyclicOrderRouting } from "./cyclic-order-routing-bound.mjs";

const ordinaryArcs = Array.from({ length: 4 }, (_, from) => [
  [from, from, "-2"], [from, (from + 1) % 4, "-2"]
]).flat();
const model = {
  schema_version: "truth-harness.layered-routing-query.v0",
  widths: [4, 4],
  sources: [0, 1, 2],
  targets: [1, 0, 2],
  transitions: [[...ordinaryArcs, [1, 0, "-1"]]]
};
const raw = JSON.stringify(model);
const witness = (query, paths) => JSON.stringify({
  schema_version: "truth-harness.layered-routing-witness.v0",
  query_sha256: createHash("sha256").update(query).digest("hex"),
  paths
});

it("certifies a signed-cost optimum with a vacant ring position and a bound witness", () => {
  expect(replayCyclicOrderRouting(raw)).toMatchObject({
    status: "accepted", conclusion: "lower-bound", lower_bound: "-5", cost_floor: "-6", change_surcharge: "1"
  });
  expect(replayCyclicOrderRouting(raw, witness(raw, [[0, 1], [1, 0], [2, 2]]))).toMatchObject({
    status: "accepted", conclusion: "optimal", objective: "-5", joint_states_enumerated: 0,
    source_order: [0, 1, 2], target_order: [0, 2, 1]
  });
});

it("detects order preservation and handles an equal-cost deviation without inflating the bound", () => {
  const unit = JSON.stringify({ ...model, transitions: [ordinaryArcs] });
  expect(replayCyclicOrderRouting(unit)).toMatchObject({
    status: "accepted", conclusion: "infeasible", reason: "cyclic_order_preserved"
  });
  const equal = JSON.stringify({ ...model, transitions: [[...ordinaryArcs, [1, 0, "-2"]]] });
  expect(replayCyclicOrderRouting(equal, witness(equal, [[0, 1], [1, 0], [2, 2]]))).toMatchObject({
    status: "accepted", conclusion: "optimal", change_surcharge: "0", objective: "-6"
  });
});

it("declines cyclic rotations of the same labeled order and variable-width queries", () => {
  const rotation = JSON.stringify({ ...model, targets: [3, 0, 1] });
  expect(replayCyclicOrderRouting(rotation)).toMatchObject({ status: "inapplicable", reason: "same_cyclic_order" });
  const variable = JSON.stringify({ ...model, widths: [4, 5] });
  expect(replayCyclicOrderRouting(variable)).toMatchObject({ status: "inapplicable", reason: "variable_layer_width" });
});

it("preserves sort-and-rotate order for every supported endpoint tuple", () => {
  for (let width = 1; width <= 6; width++) {
    const vertices = Array.from({ length: width }, (_, position) => position);
    let tuples = [[]];
    for (let count = 1; count <= Math.min(4, width); count++) {
      tuples = tuples.flatMap(tuple => vertices.filter(vertex => !tuple.includes(vertex))
        .map(vertex => [...tuple, vertex]));
      for (const positions of tuples) {
        const sorted = Array.from(positions.keys()).sort((left, right) => positions[left] - positions[right]);
        const anchor = sorted.indexOf(0);
        const expected = sorted.slice(anchor).concat(sorted.slice(0, anchor));
        const query = JSON.stringify({ ...model, widths: [width, width], sources: positions,
          targets: positions, transitions: [[]] });
        expect(replayCyclicOrderRouting(query), `width ${width}, positions ${positions}`).toMatchObject({
          status: "inapplicable", reason: "same_cyclic_order", source_order: expected, target_order: expected
        });
      }
    }
  }
});

it("rejects query mismatch and colliding upper witnesses", () => {
  const possible = JSON.stringify({ ...model, widths: [4, 4, 4],
    transitions: [model.transitions[0], ordinaryArcs] });
  const collided = [[0, 1, 1], [1, 0, 0], [2, 1, 2]];
  expect(replayCyclicOrderRouting(possible, witness(possible, collided))).toMatchObject({
    status: "rejected", failure: { condition: "witness_positions", layer: 1 }
  });
  expect(replayCyclicOrderRouting(possible, witness(raw, collided))).toMatchObject({
    status: "rejected", failure: { condition: "query_digest_mismatch" }
  });
});

it("applies two surcharges through the CLI when every triple changes order", () => {
  const checker = fileURLToPath(new URL("./cyclic-order-routing-bound.mjs", import.meta.url));
  const query = JSON.stringify({ ...model, sources: [0, 1, 2, 3], targets: [0, 3, 2, 1],
    transitions: [[...ordinaryArcs, [1, 3, "-1"], [3, 1, "-1"]]] });
  const run = spawnSync(process.execPath, [checker, "--triple-projection", "-"], { input: query, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(JSON.parse(run.stdout)).toMatchObject({
    status: "accepted", conclusion: "lower-bound", cost_floor: "-8", change_surcharge: "1", lower_bound: "-6",
    triple_projection: { required_distinct_deviating_labels: 2,
      changed_triples: [[1, 2, 3], [0, 2, 3], [0, 1, 3], [0, 1, 2]] }
  });
});

it("uses one surcharge when a projected triple preserves its order", () => {
  const query = JSON.stringify({ ...model, sources: [0, 1, 2, 3], targets: [0, 2, 1, 3],
    transitions: [[...ordinaryArcs, [2, 1, "-1"]]] });
  const paths = [[0, 0], [1, 2], [2, 1], [3, 3]];
  expect(replayCyclicOrderRouting(query, witness(query, paths), { tripleProjection: true })).toMatchObject({
    status: "accepted", conclusion: "optimal", objective: "-7", lower_bound: "-7",
    triple_projection: { required_distinct_deviating_labels: 1, changed_triples: [[1, 2, 3], [0, 1, 2]] }
  });
});

it("compares both checkers, including the loose invariant control, and reproduces the public receipt", () => {
  const script = fileURLToPath(new URL("../evidence/cyclic-order-routing/replay.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [script], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("../evidence/cyclic-order-routing/scored.json", import.meta.url), "utf8"));
  expect(JSON.parse(run.stdout)).toMatchObject({
    primary: { frontier: { objective: "42" }, invariant: { objective: "42", joint_states_enumerated: 0 } },
    without_swap: { invariant: { conclusion: "infeasible" } },
    unreachable_deviation: { frontier: { objective: "42" },
      invariant: { conclusion: "bounded", lower_bound: "41", upper_bound: "42" } }
  });
});

it("reproduces the frozen four-route result and its unreachable and colliding controls", () => {
  const root = new URL("../evidence/ring-triple-projection/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  expect(JSON.parse(run.stdout)).toMatchObject({
    primary: {
      frontier: { objective: "22" },
      one_surcharge: { conclusion: "bounded", lower_bound: "19", upper_bound: "22" },
      triple_projection: { conclusion: "optimal", objective: "22", joint_states_enumerated: 0 }
    },
    unreachable_deviation: { triple_projection: { conclusion: "bounded", lower_bound: "18", upper_bound: "22" } },
    tampered_witness: { status: "rejected", failure: { condition: "witness_positions", layer: 2 } }
  });
});

it("checks both reachability flags through the CLI and detects that every deviation is unusable", () => {
  const checker = fileURLToPath(new URL("./cyclic-order-routing-bound.mjs", import.meta.url));
  const query = JSON.stringify({ ...model, transitions: [[...ordinaryArcs, [3, 1, "-1"]]] });
  const run = spawnSync(process.execPath, [checker, "--reachable-surcharge", "--triple-projection", "-"],
    { input: query, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(JSON.parse(run.stdout)).toMatchObject({
    status: "accepted", conclusion: "infeasible", reason: "no_reachable_deviation",
    reachable_surcharge: { label_minima: [null, null, null], excluded_deviation_arcs: 1 }
  });
});

it("replays the frozen prefix, suffix, usable arc, and colliding witness controls", () => {
  const root = new URL("../evidence/ring-reachable-surcharge/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.cases.map(entry => [entry.filtered.lower_bound, entry.filtered.upper_bound]))
    .toEqual([["22", "22"], ["22", "22"], ["18", "20"]]);
  expect(scored.rejected_witness.status).toBe("rejected");
});

it("detects an uncovered changed triple through the weighted CLI", () => {
  const checker = fileURLToPath(new URL("./cyclic-order-routing-bound.mjs", import.meta.url));
  const query = JSON.stringify({ ...model, widths: [4, 4, 4, 4], sources: [0, 1, 2, 3], targets: [0, 2, 1, 3],
    transitions: [[...ordinaryArcs, [0, 2, "-1"]], ordinaryArcs, ordinaryArcs] });
  const run = spawnSync(process.execPath, [checker, "--weighted-surcharge", "-"], { input: query, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(JSON.parse(run.stdout)).toMatchObject({
    status: "accepted", conclusion: "infeasible", reason: "no_eligible_deviation_cover",
    reachable_surcharge: { label_minima: ["1", null, null, null] },
    weighted_surcharge: { deletion_cost: null }
  });
});

it("replays the weighted holdouts, continuation, rejection, and independent hitting-set oracle", () => {
  const root = new URL("../evidence/ring-weighted-surcharge/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.oracle).toMatchObject({ orders: 874, instances: 4370, subsets_checked: 503630, infeasible: 1227 });
  expect(scored.cases.map(entry => [entry.pooled.lower_bound, entry.weighted.objective])).toEqual([["8", "15"], ["21", "27"]]);
  expect(scored.continuation.weighted.objective).toBe("20");
  expect(scored.rejected_witness.failure).toEqual({ condition: "witness_positions", layer: 1 });
});

it("uses whole-route costs through the CLI for a signed same-order query", () => {
  const checker = fileURLToPath(new URL("./cyclic-order-routing-bound.mjs", import.meta.url));
  const raw = JSON.stringify({ ...model, widths: [2, 2], sources: [0], targets: [0],
    transitions: [[[0, 0, "-5"]]] });
  const run = spawnSync(process.execPath, [checker, "--route-cost-surcharge", "-"], { input: raw, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(JSON.parse(run.stdout)).toMatchObject({
    status: "accepted", conclusion: "lower-bound", cost_floor: "-5", lower_bound: "-5",
    route_costs: { label_minima: [{ ordinary: "-5", deviating: null }], arc_relaxations: 1 },
    weighted_surcharge: { deletion_cost: "0" }
  });
});

it("replays the whole-route holdouts and their disconnected and colliding controls", () => {
  const root = new URL("../evidence/ring-route-cost/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.cases.map(entry => [entry.weighted_arcs.lower_bound, entry.whole_route.objective]))
    .toEqual([["2", "7"], ["7", "11"]]);
  expect(scored.disconnected_control.whole_route).toMatchObject({
    status: "accepted", conclusion: "infeasible", reason: "no_independent_route", label: 2
  });
  expect(scored.rejected_witness.failure).toEqual({ condition: "witness_positions", layer: 4 });
});

it("reads a query-bound vertex price certificate through the CLI", () => {
  const checker = fileURLToPath(new URL("./cyclic-order-routing-bound.mjs", import.meta.url));
  const suite = JSON.parse(readFileSync(new URL("../evidence/ring-vertex-prices/suite.json", import.meta.url), "utf8"));
  const { query, prices } = suite.cases[0];
  const raw = JSON.stringify(query);
  const packet = JSON.stringify({
    schema_version: "truth-harness.layered-routing-vertex-prices.v0",
    query_sha256: createHash("sha256").update(raw).digest("hex"),
    prices
  });
  const dir = mkdtempSync(join(tmpdir(), "truth-harness-vertex-prices-"));
  const input = join(dir, "query.json");
  try {
    writeFileSync(input, raw);
    const run = spawnSync(process.execPath, [checker, "--vertex-prices", "-", input], { input: packet, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({
      status: "accepted", conclusion: "lower-bound", cost_floor: "0", lower_bound: "5",
      vertex_prices: { entries: 1, total_price: "4", priced_independent_cost: "4" },
      weighted_surcharge: { deletion_cost: "5" }
    });
    const duplicateStdin = spawnSync(process.execPath, [checker, "--vertex-prices", "-", "-"], { encoding: "utf8" });
    expect(duplicateStdin.status, duplicateStdin.stderr).toBe(2);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

it("replays the priced routes and checks altered price and witness packets", () => {
  const root = new URL("../evidence/ring-vertex-prices/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.cases.map(entry => [entry.whole_route.lower_bound, entry.priced.cost_floor, entry.priced.objective]))
    .toEqual([["1", "0", "5"], ["0", "5", "5"]]);
  expect(Object.values(scored.rejected_prices).map(entry => entry.status)).toEqual(["rejected", "invalid", "rejected", "rejected"]);
  expect(scored.rejected_witness.failure).toEqual({ condition: "witness_positions", layer: 1 });
});
