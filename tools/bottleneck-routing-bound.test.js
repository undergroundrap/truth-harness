import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { replayBottleneckRouting } from "./bottleneck-routing-bound.mjs";
import { planFixedRouting } from "./fixed-routing-handoff.mjs";

const previous = JSON.parse(readFileSync(new URL("../evidence/fixed-routing-composition/scored.json", import.meta.url), "utf8"));
const { query_json: query, witness_json: witness } = previous.results.find(row => row.id === "switchyard-gap");
const binding = raw => planFixedRouting(raw).claim.query_sha256;
const certificate = (arc_index, pair_costs, query_sha256 = binding(query)) => JSON.stringify({
  schema_version: "truth-harness.bottleneck-routing-certificate.v0", query_sha256, arc_index, pair_costs,
});
const costs = [["5","-1"],["7","-1"],["3",null]];
const good = certificate(2, costs);
const fixture = changes => JSON.stringify({ ...JSON.parse(query), ...changes });
const fixedWitness = (raw, paths) => JSON.stringify({ schema_version: "truth-harness.fixed-routing-witness.v0",
  query_sha256: binding(raw), paths });

describe("bottleneck routing bound", () => {
  it("covers every branch and closes the archived fixed-routing gap", () => {
    const lower = replayBottleneckRouting(query, good);
    expect(lower).toMatchObject({ status: "replayed", conclusion: "lower-bound", arc_index: 2, lower_bound: "7", pair_costs: costs,
      branches: [{ source: null, lower_bound: "15" }, { source: 0, lower_bound: "9" }, { source: 1, lower_bound: "7" },
        { source: 2, lower_bound: null }] });
    expect(lower).not.toHaveProperty("objective");
    expect(replayBottleneckRouting(query, good, witness)).toMatchObject({ status: "replayed", conclusion: "optimal", objective: "7",
      lower_bound: "7", upper_bound: "7", gap: "0", proof_checker_backed: false,
      upper_evidence: { conclusion: "upper-bound", upper_evidence: { receipt: { status: "accepted" } } } });
  });

  it("keeps a weaker branch relaxation bounded and rechecks the witness", () => {
    const loose = certificate(9, [["-1",null],["-1",null],[null,"3"]]);
    const checked = replayBottleneckRouting(query, loose, witness);
    expect(checked).toMatchObject({ status: "replayed", conclusion: "bounded", lower_bound: "1", upper_bound: "7", gap: "6" });
    expect(checked).not.toHaveProperty("objective");
    const swapped = fixedWitness(query, [[0,2,3],[7],[9]]);
    expect(replayBottleneckRouting(query, good, swapped)).toMatchObject({ status: "rejected", lower_bound: "7",
      upper_evidence: { upper_evidence: { receipt: { failure: { condition: "fixed_destination" } } } } });
  });

  it("rejects wrong claim bytes and fabricated pair costs", () => {
    expect(replayBottleneckRouting(`${query}\n`, good)).toMatchObject({ status: "rejected", failure: { condition: "query_digest_mismatch" } });
    expect(replayBottleneckRouting(query, certificate(2, [["5","-1"],["7","-1"],["3","0"]])))
      .toMatchObject({ status: "rejected", failure: { condition: "pair_cost_mismatch", row: 2, expected: ["3",null] } });
    expect(replayBottleneckRouting(query, certificate(2, [["5","-1"]])))
      .toMatchObject({ status: "invalid", error: "certificate_dimensions" });
    expect(replayBottleneckRouting(query, good.replace('"arc_index":2', '"arc_index":2,"arc_index":2')))
      .toMatchObject({ status: "invalid", error: "invalid_bottleneck_certificate" });
  });

  it("refuses capacity-two partitions and inputs outside the fixed DAG scope", () => {
    const arcs = JSON.parse(query).arcs;
    const two = fixture({ arcs: arcs.map((arc, i) => i === 2 ? [3,4,"2","-2"] : arc) });
    expect(replayBottleneckRouting(two, certificate(2, costs, binding(two))))
      .toMatchObject({ status: "rejected", failure: { condition: "bottleneck_requires_unit_capacity" } });
    expect(replayBottleneckRouting(fixture({ pairing: "interchangeable" }), good))
      .toMatchObject({ status: "inapplicable", error: "expected_fixed_pairs" });
    expect(replayBottleneckRouting(fixture({ arcs: [...arcs,[4,3,"0","0"]] }), good))
      .toMatchObject({ status: "inapplicable", error: "routing_graph_is_cyclic" });
  });

  it("handles signed exact sums, parallel arc identities, and non-topological vertex labels", () => {
    const large = BigInt("9".repeat(128));
    const raw = fixture({ vertex_count: 4, source_vertices: [3], target_vertices: [0], arcs: [
      [3,2,"1",String(-large)],[2,0,"1",String(-large)],[2,0,"1","5"],[3,0,"0",String(-large)],
    ] });
    const through = String(-large - large);
    const data = certificate(1, [[String(5n - large),through]], binding(raw));
    expect(replayBottleneckRouting(raw, data, fixedWitness(raw, [[0,1]])))
      .toMatchObject({ status: "replayed", conclusion: "optimal", objective: through });
  });

  it("establishes infeasibility if every branch is impossible", () => {
    const raw = fixture({ vertex_count: 6, source_vertices: [0,1], target_vertices: [4,5], arcs: [
      [0,2,"1","0"],[1,2,"1","0"],[2,3,"1","0"],[3,4,"1","0"],[3,5,"1","0"],
    ] });
    const data = certificate(2, [[null,"0"],[null,"0"]], binding(raw));
    const checked = replayBottleneckRouting(raw, data);
    expect(checked).toMatchObject({ status: "replayed", conclusion: "infeasible", branches: [
      { source: null, lower_bound: null }, { source: 0, lower_bound: null }, { source: 1, lower_bound: null },
    ] });
    expect(checked).not.toHaveProperty("objective");
  });

  it("fails closed on invalid CLI input and unreadable files", () => {
    const cli = fileURLToPath(new URL("./bottleneck-routing-bound.mjs", import.meta.url));
    const invalid = spawnSync(process.execPath, [cli, "lower", "-", "-"], { input: query });
    expect(invalid.status).toBe(2);
    const unreadable = spawnSync(process.execPath, [cli, "lower", "-", "missing-routing-certificate.json"],
      { input: query, encoding: "utf8" });
    expect(unreadable.status).toBe(2);
    expect(JSON.parse(unreadable.stdout)).toMatchObject({ status: "invalid", error: "input_read_failed" });
  });
});
