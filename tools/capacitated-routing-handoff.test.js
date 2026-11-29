import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planCapacitatedRouting, replayCapacitatedRouting } from "./capacitated-routing-handoff.mjs";

const fixture = name => new URL(`../fixtures/flows/capacitated-routing-${name}.json`, import.meta.url);
const query = readFileSync(fixture("query"), "utf8");
const certificate = readFileSync(fixture("certificate"), "utf8");
const alteredQuery = fields => JSON.stringify({ ...JSON.parse(query), ...fields });
const alteredCertificate = fields => JSON.stringify({ ...JSON.parse(certificate), ...fields });

describe("capacitated routing evidence handoff", () => {
  it("binds the original query and derives the exact net outflows", () => {
    const result = planCapacitatedRouting(query);
    expect(result).toMatchObject({ status: "ready", proof_checker_backed: false,
      query_sha256: JSON.parse(certificate).query_sha256,
      flow_problem: { balances: [1,1,0,0,-1,-1], arcs: JSON.parse(query).arcs } });
    expect(replayCapacitatedRouting(query + "\n", certificate)).toMatchObject({ status: "rejected",
      failure: { condition: "query_digest_mismatch" } });
  });

  it("checks a signed-cost optimum and recovers the paid routes", () => {
    expect(replayCapacitatedRouting(query, certificate)).toMatchObject({ status: "replayed", objective: "4", lower_bound: "4",
      routes: [{ source: 0, target: 4, arc_indices: [0,2,3], cost: "0" }, { source: 1, target: 5, arc_indices: [8], cost: "4" }] });
  });

  it.each([
    ["capacity", ["1","0","2","1","0","0","0","0","1"], { arc_index: 2 }],
    ["conservation", ["1","0","0","1","0","0","0","0","1"], { vertex: 2 }],
  ])("rejects a violation of %s", (condition, flows, detail) => {
    expect(replayCapacitatedRouting(query, alteredCertificate({ flows }))).toMatchObject({ status: "rejected",
      failure: { condition, ...detail } });
  });

  it.each([
    ["forward", "100", 5, "-94"],
    ["reverse", "0", 3, "-4"],
  ])("rejects negative %s residual cost even with the same feasible flow", (direction, targetPotential, arc_index, reduced_cost) => {
    const potentials = ["0","1","1","3",targetPotential,"5"];
    expect(replayCapacitatedRouting(query, alteredCertificate({ potentials }))).toMatchObject({ status: "rejected",
      failure: { condition: "residual_cost", direction, arc_index, reduced_cost } });
  });

  it("does not issue a flow plan or a replay for fixed pairs or cycles", () => {
    for (const [different, error] of [
      [alteredQuery({ pairing: "fixed" }), "fixed_pairs_require_source_identity"],
      [alteredQuery({ arcs: [[0,2,"1","0"],[2,0,"1","0"]] }), "routing_graph_is_cyclic"],
    ]) {
      const plan = planCapacitatedRouting(different);
      expect(plan).toMatchObject({ status: "inapplicable", error });
      expect(plan).not.toHaveProperty("flow_problem");
      expect(replayCapacitatedRouting(different, certificate)).toEqual(plan);
    }
  });

  it("handles arbitrary topological order, exact integers, and parallel arcs including zero capacity", () => {
    const cost = "-99999999999999999999999999999999999999999999999999";
    const exact = alteredQuery({ vertex_count: 3, source_vertices: [2], target_vertices: [0],
      arcs: [[2,0,"0",cost],[2,0,"1",cost],[2,0,"1","0"]] });
    const { query_sha256 } = planCapacitatedRouting(exact);
    const result = replayCapacitatedRouting(exact, alteredCertificate({ query_sha256, flows: ["0","1","0"], potentials: ["0","0","0"] }));
    expect(result).toMatchObject({ status: "replayed", objective: cost, lower_bound: cost, routes: [{ arc_indices: [1], cost }] });
  });

  it("decomposes a terminal with both incoming and outgoing flow", () => {
    const chain = alteredQuery({ vertex_count: 4, source_vertices: [0,1], target_vertices: [2,3],
      arcs: [[0,1,"1","0"],[1,2,"2","0"],[2,3,"1","0"]] });
    const { query_sha256 } = planCapacitatedRouting(chain);
    expect(replayCapacitatedRouting(chain, alteredCertificate({ query_sha256,
      flows: ["1","2","1"], potentials: ["0","0","0","0"] }))).toMatchObject({ status: "replayed", routes: [
      { source: 0, target: 2, arc_indices: [0,1] }, { source: 1, target: 3, arc_indices: [1,2] },
    ] });
  });

  it("rejects ambiguous dimensions, duplicate members, and noncanonical numbers", () => {
    expect(planCapacitatedRouting(alteredQuery({ target_vertices: [5,1] }))).toMatchObject({ status: "invalid", error: "invalid_query_dimensions" });
    expect(planCapacitatedRouting(query.replace('"vertex_count": 6', '"vertex_count": 6, "vertex_count": 6'))).toMatchObject({ status: "invalid" });
    expect(planCapacitatedRouting(query.replace('"vertex_count": 6', '"vertex_count": 6e0'))).toMatchObject({ status: "invalid" });
    expect(replayCapacitatedRouting(query, alteredCertificate({ flows: ["-0"] }))).toMatchObject({ status: "invalid", error: "invalid_certificate" });
    expect(replayCapacitatedRouting(query, alteredCertificate({ flows: [] }))).toMatchObject({ status: "invalid", error: "certificate_dimensions" });
  });

  it("supports byte-preserving stdin and separates workflow exit codes", () => {
    const cli = fileURLToPath(new URL("./capacitated-routing-handoff.mjs", import.meta.url));
    const plan = execFileSync(process.execPath, [cli, "plan", "-"], { input: query, encoding: "utf8" });
    expect(JSON.parse(plan).query_sha256).toBe(JSON.parse(certificate).query_sha256);
    const certFile = fileURLToPath(fixture("certificate"));
    const run = input => spawnSync(process.execPath, [cli, "replay", "-", certFile], { input, encoding: "utf8" });
    expect(run(query).status).toBe(0);
    expect(run(alteredQuery({ pairing: "fixed" })).status).toBe(1);
    expect(run("{}").status).toBe(2);
  });
});
