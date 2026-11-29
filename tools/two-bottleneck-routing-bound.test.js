import { describe, expect, it } from "vitest";
import { planFixedRouting } from "./fixed-routing-handoff.mjs";
import { replayTwoBottleneckRouting } from "./two-bottleneck-routing-bound.mjs";

const model = {
  schema_version: "truth-harness.capacitated-routing-query.v0",
  vertex_count: 8,
  arcs: [[0,2,"1","0"],[1,2,"1","0"],[2,3,"1","-4"],[3,6,"1","0"],[3,7,"1","1"],
    [3,4,"1","2"],[4,5,"1","-3"],[5,7,"1","0"],[1,4,"1","0"],[0,6,"1","0"],[1,7,"1","0"]],
  source_vertices: [0,1], target_vertices: [6,7], pairing: "fixed",
};
const query = JSON.stringify(model);
const binding = raw => planFixedRouting(raw).claim.query_sha256;
const costs = [["0","-4",null,null],["0","-3","-3","-5"]];
const certificate = (raw = query, arc_indices = [2,6], pair_costs = costs) => JSON.stringify({
  schema_version: "truth-harness.two-bottleneck-routing-certificate.v0", query_sha256: binding(raw), arc_indices, pair_costs,
});
const witness = (raw, paths) => JSON.stringify({ schema_version: "truth-harness.fixed-routing-witness.v0",
  query_sha256: binding(raw), paths });
const bound = [["0",null,"-3"],["-4",null,"-7"],["-3",null,"-5"]];

describe("two-bottleneck fixed routing", () => {
  it("retains both the different-owner case and the same-owner path state", () => {
    expect(replayTwoBottleneckRouting(query, certificate())).toMatchObject({ status: "replayed", conclusion: "lower-bound",
      owners: [null,0,1], branch_bounds: bound, lower_bound: "-7", proof_checker_backed: false });
    expect(replayTwoBottleneckRouting(query, certificate(), witness(query, [[0,2,3],[8,6,7]]))).toMatchObject({
      status: "replayed", conclusion: "optimal", lower_bound: "-7", upper_bound: "-7", objective: "-7" });
  });

  it("uses selected arc order for states and accepts non-topological vertex numbering", () => {
    const raw = JSON.stringify({ ...model, arcs: model.arcs.map(([a,b,u,w]) => [7-a,7-b,u,w]),
      source_vertices: [7,6], target_vertices: [1,0] });
    const reverse = costs.map(([none,a,b,both]) => [none,b,a,both]);
    const transpose = bound.map((_, i) => bound.map(row => row[i]));
    expect(replayTwoBottleneckRouting(raw, certificate(raw, [6,2], reverse))).toMatchObject({
      status: "replayed", arc_indices: [6,2], lower_bound: "-7", owners: [null,7,6], branch_bounds: transpose });
  });

  it("handles mandatory use and rejects incompatible owners when all branches are impossible", () => {
    const arcs = [[0,2,"1","0"],[1,2,"1","0"],[2,3,"1","2"],[3,4,"1","3"],[4,6,"1","0"],[4,7,"1","0"]];
    const impossible = JSON.stringify({ ...model, arcs });
    const profiles = [[null,null,null,"5"],[null,null,null,"5"]];
    expect(replayTwoBottleneckRouting(impossible, certificate(impossible, [2,3], profiles)))
      .toMatchObject({ status: "replayed", conclusion: "infeasible", branch_bounds: bound.map(row => row.map(() => null)) });
    const feasible = JSON.stringify({ ...model, arcs: [...arcs, [1,7,"1","1"], [0,6,"0","-100"]] });
    expect(replayTwoBottleneckRouting(feasible, certificate(feasible, [2,3], [profiles[0],["1",null,null,"5"]]),
      witness(feasible, [[0,2,3,4],[6]]))).toMatchObject({ status: "replayed", conclusion: "optimal", objective: "6" });
  });

  it("preserves a strict gap and checks the upper witness against the fixed query", () => {
    const loose = replayTwoBottleneckRouting(query, certificate(), witness(query, [[9],[10]]));
    expect(loose).toMatchObject({ status: "replayed", conclusion: "bounded", lower_bound: "-7", upper_bound: "0", gap: "7" });
    expect(loose).not.toHaveProperty("objective");
    expect(replayTwoBottleneckRouting(query, certificate(), witness(query, [[0,2,4],[10]])))
      .toMatchObject({ status: "rejected", lower_bound: "-7",
        upper_evidence: { upper_evidence: { receipt: { failure: { condition: "fixed_destination" } } } } });
  });

  it("rejects repeated arcs, nonunit capacity, wrong query bytes, and fabricated joint costs", () => {
    expect(replayTwoBottleneckRouting(query, certificate(query, [2,2])))
      .toMatchObject({ status: "rejected", failure: { condition: "duplicate_bottleneck_arc" } });
    const two = JSON.stringify({ ...model, arcs: model.arcs.map((arc, i) => i === 6 ? [4,5,"2","-3"] : arc) });
    expect(replayTwoBottleneckRouting(two, certificate(two)))
      .toMatchObject({ status: "rejected", failure: { condition: "bottleneck_requires_unit_capacity", arc_index: 6 } });
    expect(replayTwoBottleneckRouting(`${query}\n`, certificate()))
      .toMatchObject({ status: "rejected", failure: { condition: "query_digest_mismatch" } });
    const fake = [costs[0],["0","-3","-3","-6"]];
    expect(replayTwoBottleneckRouting(query, certificate(query, [2,6], fake)))
      .toMatchObject({ status: "rejected", failure: { condition: "pair_cost_mismatch", row: 1, expected: costs[1] } });
  });

  it("validates the fixed DAG scope and strict certificate shape", () => {
    const cyclic = JSON.stringify({ ...model, arcs: [...model.arcs,[7,1,"0","0"]] });
    expect(replayTwoBottleneckRouting(cyclic, certificate())).toMatchObject({ status: "inapplicable", error: "routing_graph_is_cyclic" });
    expect(replayTwoBottleneckRouting(JSON.stringify({ ...model, pairing: "interchangeable" }), certificate()))
      .toMatchObject({ status: "inapplicable", error: "expected_fixed_pairs" });
    expect(replayTwoBottleneckRouting(query, certificate().replace('"arc_indices":', '"arc_indices":[],"arc_indices":')))
      .toMatchObject({ status: "invalid", error: "invalid_two_bottleneck_certificate" });
  });
});
