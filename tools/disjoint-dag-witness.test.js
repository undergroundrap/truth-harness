import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { replayDisjointDagSpectrum } from "./disjoint-dag-cost-spectrum.mjs";
import { findDisjointDagWitness } from "./disjoint-dag-witness.mjs";

describe("signed DAG witness recovery", () => {
  test("replays the grouped and individual searches, upper bounds, and frozen rejection cases", () => {
    const root = new URL("../evidence/disjoint-dag-witness/", import.meta.url);
    const actual = execFileSync(process.execPath, ["evidence/disjoint-dag-witness/replay.mjs"], { encoding: "utf8" });
    expect(JSON.parse(actual)).toEqual(JSON.parse(readFileSync(new URL("scored.json", root), "utf8")));
  });

  test("recovers both stationary routes with zero deletion probes", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 2,
      sources: [0, 1], targets: [0, 1], edges: []
    });
    const certificate = replayDisjointDagSpectrum(query).certificate;
    expect(findDisjointDagWitness(query, JSON.stringify(certificate), { maxProbes: 1 })).toMatchObject({
      status: "accepted", objective: "0", witness: { paths: [[0], [1]] }, work: { probes: 0 }
    });
  });

  test("runs the standalone witness check with the query on stdin", () => {
    const query = JSON.stringify({
      schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count: 3,
      sources: [0, 1], targets: [2, 1], edges: [[0, 2, "-7"]]
    });
    const directory = mkdtempSync(join(tmpdir(), "truth-dag-witness-"));
    try {
      const spectrumFile = join(directory, "spectrum.json");
      const witnessFile = join(directory, "witness.json");
      writeFileSync(spectrumFile, JSON.stringify(replayDisjointDagSpectrum(query).certificate));
      const found = spawnSync(process.execPath, ["tools/disjoint-dag-witness.mjs", "find", "-", spectrumFile],
        { input: query, encoding: "utf8" });
      expect(found.status).toBe(0);
      writeFileSync(witnessFile, JSON.stringify(JSON.parse(found.stdout).witness));
      const checked = spawnSync(process.execPath, ["tools/disjoint-dag-witness.mjs", "check", "-", witnessFile],
        { input: query, encoding: "utf8" });
      expect(checked.status).toBe(0);
      expect(JSON.parse(checked.stdout)).toMatchObject({ status: "accepted", upper_bound: "-7" });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
