import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { prepareThreeRouteKernelInput } from "./three-route-kernel-input.mjs";

const root = new URL("../evidence/three-route-kernel-bound/", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");

test("reproduces the trusted and submitted proof sources bound to all canonical byte variants", () => {
  for (const prefix of ["", "edited-", "holdout-"]) {
    const output = prepareThreeRouteKernelInput(
      read(prefix + "query.json"), read(prefix + "witness.json"), read(prefix + "prices.json")
    );
    const receipt = JSON.parse(read(prefix + "kernel-receipt.json"));
    expect(output).toMatchObject({
      status: "prepared", theorem: receipt.theorem, challenge_sha256: receipt.challenge_sha256,
      solution_sha256: receipt.submitted_source_sha256
    });
  }
});

test("the proof CLI preserves the open interval when one gate price is missing", () => {
  const prices = JSON.parse(read("prices.json"));
  prices.prices.pop();
  const paths = ["query.json", "witness.json"].map(name => "evidence/three-route-kernel-bound/" + name);
  const run = spawnSync(process.execPath, ["tools/three-route-kernel-input.mjs", ...paths, "-"],
    { input: JSON.stringify(prices), encoding: "utf8" });
  expect(run.status).toBe(3);
  const result = JSON.parse(run.stdout);
  expect(result).toMatchObject({ status: "bounded", lower_bound: "-12", upper_bound: "-10" });
  expect(result.solution_source).toBeUndefined();
});
