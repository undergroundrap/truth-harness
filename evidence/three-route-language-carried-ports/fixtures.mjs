import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { frozenInput } from "../three-route-language-multiple-crossings/fixtures.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
export const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "f904e23d1fd7f15328befbcb75c319f8128a7f0f67d2ae881ee4605bff91d588");
export const suite = json("suite.json");
const width = 13;
const local = [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]];

export function carriedCase(spec) {
  const original = frozenInput(spec);
  const { cuts } = original;
  const query = { ...original.query,
    edges: [...original.query.edges, [...spec.shortcut, suite.shortcut_fee, 1, suite.shortcut_letter]] };
  const raw = canonical(query);
  const uses = [spec.lane_zero_uses, spec.lane_one_uses, []];
  const paths = local.map((route, lane) => Array.from({ length: spec.blocks }, (_, block) => {
    if (lane === 0 && block === spec.shortcut_cut + 1) return [];
    const carried = lane === 0 && block === spec.shortcut_cut + 2;
    const via = carried || uses[lane].includes(block - 1) ? [width * block] : [];
    return [...via, ...route.map(vertex => width * block + vertex + 1)];
  }).flat());
  const witness = { schema_version: "truth-harness.three-route-language-witness.v0",
    query_sha256: hash(raw), cost: spec.optimum, paths };
  const falseWitness = structuredClone(witness);
  falseWitness.cost = spec.bad_capacity_claim;
  const gate = spec.shortcut[1];
  falseWitness.paths[1].splice(falseWitness.paths[1].indexOf(gate + 2), 0, gate);
  return { query, raw, cuts, witness, falseWitness, original };
}
