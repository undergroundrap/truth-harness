import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { replayThreeRouteSpectrum } from "./three-route-spectrum.mjs";

function query(vertex_count, sources, targets, edges) {
  return JSON.stringify({ schema_version: "truth-harness.three-route-spectrum.v0",
    vertex_count, sources, targets, edges });
}

test("replays a signed prefix and rejects a relabeled simultaneous collision", () => {
  const raw = query(7, [0, 1, 2], [4, 5, 6], [
    [0, 3, "100", 1], [3, 4, "-110", 1], [0, 4, "5", 1],
    [1, 3, "-1", 2], [3, 5, "0", 2], [1, 5, "2", 2],
    [2, 3, "0", 4], [3, 6, "0", 4], [2, 6, "1", 4]
  ]);
  const options = { atMost: "-7" };
  const found = replayThreeRouteSpectrum(raw, undefined, options);
  expect(found).toMatchObject({
    status: "accepted", objective: "-7", optimal_count: "1",
    certificate: { disjoint: [["-7", "1"]] }
  });
  const bytes = JSON.stringify(found.certificate);
  expect(replayThreeRouteSpectrum(raw, bytes)).toEqual(found);
  const tampered = JSON.parse(bytes);
  tampered.first_collision.find(([, mask]) => mask === 7)[1] = 3;
  expect(replayThreeRouteSpectrum(raw, JSON.stringify(tampered))).toMatchObject({
    status: "rejected", failure: { condition: "spectrum_mismatch", field: "first_collision" }
  });
});

test("retains the real shared terminal when one path has length zero", () => {
  const raw = query(3, [0, 1, 2], [0, 2, 2], [[1, 2, "-8", 2]]);
  expect(replayThreeRouteSpectrum(raw)).toMatchObject({
    status: "accepted", conclusion: "infeasible",
    certificate: { independent: [["-8", "1"]], first_collision: [[2, 6, [["-8", "1"]]]], disjoint: [] }
  });
});

test("distinguishes an empty cap and a resource refusal through the CLI", () => {
  const raw = query(7, [0, 1, 2], [4, 5, 6], [
    [0, 3, "1", 1], [3, 4, "0", 1], [0, 4, "2", 1], [1, 5, "0", 2], [2, 6, "0", 4]
  ]);
  const run = args => spawnSync(process.execPath, ["tools/three-route-spectrum.mjs", ...args, "-"],
    { input: raw, encoding: "utf8" });
  const below = run(["--at-most", "0"]);
  expect(below.status).toBe(0);
  expect(JSON.parse(below.stdout)).toMatchObject({ status: "accepted", lower_bound: "1", triple_count_at_or_below: "0" });
  const limited = run(["--term-budget", "1"]);
  expect(limited.status).toBe(3);
  expect(JSON.parse(limited.stdout)).toMatchObject({ status: "limited", reason: "term_budget" });
});

test("checks the same signed certificate with per-commodity suffix potentials", () => {
  const raw = query(7, [0, 1, 2], [4, 5, 6], [
    [0, 3, "100", 1], [3, 4, "-110", 1], [0, 4, "5", 1], [1, 5, "2", 2], [2, 6, "1", 4]
  ]);
  const shared = replayThreeRouteSpectrum(raw, undefined, { atMost: "-7" });
  const checked = spawnSync(process.execPath, ["tools/three-route-spectrum.mjs", "--potential", "suffix",
    "--at-most", "-7", "-"], { input: raw, encoding: "utf8" });
  expect(checked.status).toBe(0);
  expect(JSON.parse(checked.stdout)).toMatchObject({
    status: "accepted", objective: "-7", certificate: shared.certificate,
    cost_ceiling: { potential: "suffix", shift: "7", reduced_at_most: "0" }
  });
});

test("an unowned arc cannot supply the missing commodity's suffix", () => {
  const raw = query(6, [0, 1, 2], [3, 4, 5], [
    [0, 3, "0", 1], [1, 4, "0", 2], [2, 5, "-90", 1]
  ]);
  const result = replayThreeRouteSpectrum(raw, undefined, { atMost: "0", potential: "suffix" });
  expect(result).toMatchObject({ status: "accepted", conclusion: "no-triple-at-or-below",
    cost_ceiling: { unreachable_commodity: 2 }, work: { coefficient_updates: 0 } });
  expect(replayThreeRouteSpectrum(raw, JSON.stringify(result.certificate)).certificate).toEqual(result.certificate);
});

test("a generated triple certificate round-trips counts beyond 100 digits", () => {
  const size = 128;
  const edges = [];
  const pathCounts = Array(size).fill(0n);
  pathCounts[0] = 1n;
  for (let from = 0; from < size; from++) {
    for (let to = from + 1; to < size && to <= from + 5; to++) {
      edges.push([from, to, "0", 7]);
      pathCounts[to] += pathCounts[from];
    }
  }
  const raw = query(size, [0, 0, 0], [127, 127, 127], edges);
  const result = replayThreeRouteSpectrum(raw);
  const count = String(pathCounts[127] ** 3n);
  expect(count.length).toBeGreaterThan(100);
  expect(result).toMatchObject({
    status: "accepted", conclusion: "infeasible",
    certificate: { independent: [["0", count]], first_collision: [[0, 7, [["0", count]]]] }
  });
  expect(replayThreeRouteSpectrum(raw, JSON.stringify(result.certificate))).toEqual(result);
});
