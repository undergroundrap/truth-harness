import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("replays stored prices and the bounded search ceiling independently of the optimizer", () => {
  const root = new URL("../evidence/ring-price-discovery/", import.meta.url);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("replay.mjs", root))], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe(readFileSync(new URL("scored.json", root), "utf8"));
  const scored = JSON.parse(run.stdout);
  expect(scored.cases[0]).toMatchObject({
    search: { status: "closed", verification: { lower_bound: "10", upper_bound: "10" } },
    capped: { status: "bounded", max_price: "3", verification: { lower_bound: "6", upper_bound: "10" } },
    capped_upper_certificate: { ceiling: "6", positive_loads: [[1, 1, 1], [3, 3, 1]] }
  });
  expect(scored.rejected_witness.status).toBe("rejected");
});

it("rejects negative price caps before reading inputs", () => {
  const producer = fileURLToPath(new URL("./ring-price-discovery.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [producer, "--max-price", "-1", "query.json", "witness.json"], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(2);
  expect(JSON.parse(run.stdout)).toMatchObject({ status: "invalid" });
});
