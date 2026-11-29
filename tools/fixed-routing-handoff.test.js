import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planFixedRouting, replayFixedRouting } from "./fixed-routing-handoff.mjs";

const original = JSON.parse(readFileSync(new URL("../fixtures/flows/capacitated-routing-query.json", import.meta.url), "utf8"));
const flow = JSON.parse(readFileSync(new URL("../fixtures/flows/capacitated-routing-certificate.json", import.meta.url), "utf8"));
const fixed = JSON.stringify({ ...original, pairing: "fixed" });
const plan = planFixedRouting(fixed);
const relaxationCertificate = JSON.stringify({ ...flow, query_sha256: plan.lower_bound_input.claim.query_sha256 });
const witness = (paths, query_sha256 = plan.claim.query_sha256) => JSON.stringify({
  schema_version: "truth-harness.fixed-routing-witness.v0", query_sha256, paths,
});
const optimalWitness = witness([[0,2,3],[8]]);
const check = (fixedWitness = optimalWitness) => replayFixedRouting(fixed, { relaxationCertificate, fixedWitness });

describe("fixed routing claim handoff", () => {
  it("derives a distinct relaxation target without changing remaining inputs", () => {
    expect(plan).toMatchObject({ status: "ready", claim: { kind: "fixed-pair-minimum-cost" },
      lower_bound_input: { claim: { kind: "interchangeable-minimum-cost" } }, upper_bound_input: { claim: plan.claim } });
    expect(plan.claim.query_sha256).not.toBe(plan.lower_bound_input.claim.query_sha256);
    expect(JSON.parse(plan.lower_bound_input.query_json)).toEqual(original);
    expect(planFixedRouting(JSON.stringify(original))).toMatchObject({ status: "inapplicable", error: "expected_fixed_pairs" });
    const cyclic = JSON.stringify({ ...JSON.parse(fixed), arcs: [...original.arcs, [2,0,"1","0"]] });
    expect(planFixedRouting(cyclic)).toMatchObject({ status: "inapplicable", error: "routing_graph_is_cyclic" });
  });

  it("checks the two roles independently and joins equal bounds", () => {
    const lower = replayFixedRouting(fixed, { relaxationCertificate });
    const upper = replayFixedRouting(fixed, { fixedWitness: optimalWitness });
    expect(lower).toMatchObject({ status: "replayed", conclusion: "lower-bound", lower_bound: "4",
      lower_evidence: { claim: plan.lower_bound_input.claim } });
    expect(upper).toMatchObject({ status: "replayed", conclusion: "upper-bound", upper_bound: "4",
      upper_evidence: { claim: plan.claim } });
    expect(lower).not.toHaveProperty("objective");
    expect(upper).not.toHaveProperty("objective");
    expect(check()).toMatchObject({ status: "replayed", conclusion: "optimal", claim: plan.claim,
      lower_bound: "4", upper_bound: "4", gap: "0", objective: "4",
      lower_evidence: lower.lower_evidence, upper_evidence: upper.upper_evidence, proof_checker_backed: false });
  });

  it("keeps the original optimum open when a feasible fixed witness misses the lower bound", () => {
    const result = check(witness([[5],[1,2,4]]));
    expect(result).toMatchObject({ status: "replayed", conclusion: "bounded", lower_bound: "4", upper_bound: "6", gap: "2" });
    expect(result).not.toHaveProperty("objective");
  });

  it.each([
    [[[0,2,4],[7]], "fixed_destination"],
    [[[0,2,3],[1,2,4]], "capacity"],
    [[[2,3],[8]], "path_continuity"],
    [[[4095],[8]], "path_continuity"],
  ])("rejects a wrong fixed witness while retaining the checked relaxation", (paths, condition) => {
    const result = check(witness(paths));
    expect(result).toMatchObject({ status: "rejected", upper_evidence: { receipt: { failure: { condition } } },
      lower_evidence: { receipt: { status: "replayed", objective: "4" } } });
    expect(result).not.toHaveProperty("objective");
  });

  it("rejects correct evidence bound to the other model or another query", () => {
    const result = check(witness([[0,2,3],[8]], plan.lower_bound_input.claim.query_sha256));
    expect(result).toMatchObject({ status: "rejected", upper_evidence: { receipt: { failure: { condition: "query_digest_mismatch" } } } });
    expect(replayFixedRouting(fixed, { relaxationCertificate: JSON.stringify(flow), fixedWitness: optimalWitness }))
      .toMatchObject({ status: "rejected", lower_evidence: { receipt: { failure: { condition: "query_digest_mismatch" } } },
        upper_evidence: { receipt: { status: "accepted", cost: "4" } } });
    expect(check(optimalWitness.replace('"paths":', '"paths":[],"paths":')))
      .toMatchObject({ status: "invalid", upper_evidence: { receipt: { error: "invalid_fixed_witness" } } });
  });

  it("plans from byte-faithful stdin and separates CLI error statuses", () => {
    const cli = fileURLToPath(new URL("./fixed-routing-handoff.mjs", import.meta.url));
    const bound = execFileSync(process.execPath, [cli, "plan", "-"], { input: fixed, encoding: "utf8" });
    expect(JSON.parse(bound)).toEqual(plan);
    expect(spawnSync(process.execPath, [cli, "replay", "-", "-", "witness.json"], { input: fixed }).status).toBe(2);
    expect(spawnSync(process.execPath, [cli, "plan", "-"], { input: JSON.stringify(original) }).status).toBe(1);
  });
});
