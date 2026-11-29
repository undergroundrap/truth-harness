import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { replayThreeRouteSpectrum } from "./three-route-spectrum.mjs";
import { findThreeRouteWitness, replayThreeRouteWitness } from "./three-route-witness.mjs";

const query = fields => JSON.stringify({ schema_version: "truth-harness.three-route-spectrum.v0", ...fields });

test("reconstructs a signed triple with a zero-edge route and preserves a shared mask", () => {
  const raw = query({
    vertex_count: 6, sources: [0, 1, 2], targets: [0, 4, 5],
    edges: [[0, 1, "-90", 1], [1, 3, "2", 3], [3, 4, "-5", 2], [1, 4, "0", 2], [2, 5, "1", 4]]
  });
  const exact = replayThreeRouteSpectrum(raw, undefined, { atMost: "-2", potential: "suffix" });
  const packet = JSON.stringify(exact.certificate);
  for (const strategy of ["cut", "grouped"]) {
    const found = findThreeRouteWitness(raw, packet, { strategy });
    expect(found).toMatchObject({ status: "accepted", lower_bound: "-2", objective: "-2",
      witness: { paths: [[0], [1, 3, 4], [2, 5]] }, verification: { upper_bound: "-2", arcs_checked: 3 } });
    expect(replayThreeRouteWitness(raw, JSON.stringify(found.witness))).toEqual(found.verification);
  }
});

test("the witness CLI replays a feasible upper bound from standard input", () => {
  const raw = query({
    vertex_count: 6, sources: [0, 1, 2], targets: [3, 4, 5],
    edges: [[0, 3, "-3", 1], [1, 4, "0", 2], [2, 5, "1", 4]]
  });
  const spectrum = replayThreeRouteSpectrum(raw);
  const directory = mkdtempSync(join(tmpdir(), "three-route-witness-"));
  try {
    const graphFile = join(directory, "query.json");
    writeFileSync(graphFile, raw);
    const result = spawnSync(process.execPath, ["tools/three-route-witness.mjs", "find", graphFile, "-"],
      { input: JSON.stringify(spectrum.certificate), encoding: "utf8" });
    expect(result.status).toBe(0);
    const submitted = JSON.parse(result.stdout);
    expect(submitted).toMatchObject({ status: "accepted", objective: "-2", work: { probes: 0 } });
    const checked = spawnSync(process.execPath, ["tools/three-route-witness.mjs", "check", graphFile, "-"],
      { input: JSON.stringify(submitted.witness), encoding: "utf8" });
    expect(checked.status).toBe(0);
    expect(JSON.parse(checked.stdout)).toEqual(submitted.verification);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
