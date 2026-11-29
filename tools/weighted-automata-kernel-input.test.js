import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { prepareWeightedAutomataKernelInput } from "./weighted-automata-kernel-input.mjs";

const fixtures = new URL("../evidence/weighted-automata-wire/", import.meta.url);
const read = name => readFileSync(new URL(name, fixtures), "utf8");

describe("canonical rational automata cost proofs", () => {
  test("regenerates the proof sources that both kernels accepted", () => {
    const prepared = prepareWeightedAutomataKernelInput(read("query.json"), read("certificate.json"));
    expect(prepared).toMatchObject({ status: "prepared", minimum_cost: "3", left_value: "2/5", right_value: "0" });
    expect(prepared.challenge_source).toEqual(read("Challenge.lean"));
    expect(prepared.solution_source).toEqual(read("Solution.lean"));
  });

  test("refuses a changed model with the old cost packet", () => {
    expect(prepareWeightedAutomataKernelInput(read("changed-query.json"), read("certificate.json"))).toMatchObject({
      status: "rejected", failure: { condition: "accepted_cost_certificate_required",
        checked: { failure: { condition: "query_digest_mismatch" } } }
    });
  });
});
