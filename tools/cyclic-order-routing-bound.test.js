import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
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
