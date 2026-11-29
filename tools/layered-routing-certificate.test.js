import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { checkLayeredRoutingCertificate } from "./layered-routing-certificate.mjs";

const model = {
  schema_version: "truth-harness.layered-routing-query.v0",
  widths: [2, 3, 2],
  sources: [0, 1],
  targets: [1, 0],
  transitions: [
    [[0, 0, "-9007199254740993"], [0, 2, "-9007199254740992"], [1, 1, "4"]],
    [[0, 1, "0"], [2, 1, "0"], [1, 0, "-4"]]
  ]
};
const validFrontiers = [
  [[[0, 1], "0"]],
  [[[0, 1], "-9007199254740989"], [[2, 1], "-9007199254740988"]],
  [[[1, 0], "-9007199254740993"]]
];
const raw = JSON.stringify(model);
const packet = (frontiers = validFrontiers, query = raw) => JSON.stringify({
  schema_version: "truth-harness.layered-routing-certificate.v0",
  query_sha256: createHash("sha256").update(query).digest("hex"),
  frontiers
});
const check = frontiers => checkLayeredRoutingCertificate(raw, packet(frontiers));

it("merges prefixes with identical ordered positions using exact signed costs", () => {
  expect(check()).toMatchObject({
    status: "accepted", conclusion: "optimal", objective: "-9007199254740993",
    lower_bound: "-9007199254740993", frontier_sizes: [1, 2, 1], proof_checker_backed: false
  });
  const forged = structuredClone(validFrontiers);
  forged[2][0][1] = "-9007199254740992";
  expect(check(forged)).toMatchObject({
    status: "rejected", failure: { condition: "frontier_entry", layer: 2, expected_cost: "-9007199254740993" }
  });
});

it("rejects omitted, duplicated, or invented states", () => {
  const incomplete = [validFrontiers[0], [validFrontiers[1][0]], validFrontiers[2]];
  expect(check(incomplete)).toMatchObject({ failure: { condition: "incomplete_frontier", layer: 1 } });
  const duplicate = [validFrontiers[0], [validFrontiers[1][0], validFrontiers[1][0]], validFrontiers[2]];
  expect(check(duplicate)).toMatchObject({ failure: { condition: "duplicate_frontier_state", layer: 1 } });
  const collided = [validFrontiers[0], [[[1, 1], "0"]], validFrontiers[2]];
  expect(check(collided)).toMatchObject({ failure: { condition: "frontier_entry", layer: 1, expected_cost: null } });
});

it("reports infeasibility when simultaneous transitions must collide", () => {
  const impossible = JSON.stringify({ ...model, transitions: [[[0, 0, "0"], [1, 0, "0"]], model.transitions[1]] });
  const receipt = checkLayeredRoutingCertificate(impossible, packet([validFrontiers[0], [], []], impossible));
  expect(receipt).toMatchObject({ status: "accepted", conclusion: "infeasible", frontier_sizes: [1, 0, 0] });
  expect(receipt).not.toHaveProperty("objective");
});

it("binds exact input bytes and validates the layered scope", () => {
  expect(checkLayeredRoutingCertificate(raw + "\n", packet())).toMatchObject({
    status: "rejected", failure: { condition: "query_digest_mismatch" }
  });
  const wrongLayer = JSON.stringify({ ...model, transitions: [[[0, 3, "0"]], model.transitions[1]] });
  expect(checkLayeredRoutingCertificate(wrongLayer, packet())).toMatchObject({
    status: "invalid", error: "invalid_transition", layer: 0
  });
  const badTargets = JSON.stringify({ ...model, targets: [0, 0] });
  expect(checkLayeredRoutingCertificate(badTargets, packet())).toMatchObject({ error: "invalid_layer_dimensions" });
  const duplicate = packet().replace('"frontiers":', '"frontiers":[],"frontiers":');
  expect(checkLayeredRoutingCertificate(raw, duplicate)).toMatchObject({ error: "invalid_certificate_shape" });
});

it("replays the published six-step case through its audit command", () => {
  const path = fileURLToPath(new URL("../evidence/layered-routing-frontiers/replay.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [path], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("../evidence/layered-routing-frontiers/scored.json", import.meta.url), "utf8"));
  expect(JSON.parse(run.stdout)).toMatchObject({
    case: "rotation-lock", independent_lower_bound: "18",
    weighted: { objective: "19", frontier_sizes: [1, 2, 3, 6, 6, 6, 6] },
    discounted: { objective: "18" },
    unit_only: { conclusion: "infeasible", frontier_sizes: [1, 2, 3, 3, 3, 3, 3] }
  });
});

it("replays the CLI with a certificate on stdin and signals a failed certificate", () => {
  const directory = mkdtempSync(join(tmpdir(), "truth-harness-layered-routing-"));
  try {
    const queryPath = join(directory, "query.json");
    writeFileSync(queryPath, raw);
    const script = fileURLToPath(new URL("./layered-routing-certificate.mjs", import.meta.url));
    const replay = input => spawnSync(process.execPath, [script, queryPath, "-"], { input, encoding: "utf8" });
    const accepted = replay(packet());
    expect(accepted.status, accepted.stderr).toBe(0);
    expect(JSON.parse(accepted.stdout)).toMatchObject({ status: "accepted", objective: "-9007199254740993" });
    const rejected = replay(packet([]));
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(JSON.parse(rejected.stdout)).toMatchObject({ status: "rejected", failure: { condition: "frontier_count" } });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
