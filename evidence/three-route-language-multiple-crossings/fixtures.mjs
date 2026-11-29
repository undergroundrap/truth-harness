import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
export const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "a5b68abb90b6a15fa4be4101c230ba00c7f78769a59096c7703ce23f189f1054");
export const suite = json("suite.json");
const seed = json("../../" + suite.seed);
const width = suite.block_width, lanes = [0, 1, 2];
const local = [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]];

export function frozenInput({ blocks, optimum, lane_zero_uses, lane_one_uses }) {
  const translate = (vertex, block) => width * block + vertex + 1;
  const edges = [];
  for (let block = 0; block < blocks; block++) {
    if (block > 0) for (const lane of [0, 1]) {
      edges.push([width * block, translate(seed.sources[lane], block), "0", 1 << lane, "b"]);
    }
    for (const [u, v, fee, mask] of seed.edges) {
      const fallback = lanes.some(lane => seed.sources[lane] === u && seed.targets[lane] === v);
      edges.push([translate(u, block), translate(v, block), fee, mask, fallback ? "a" : "b"]);
    }
    if (block + 1 === blocks) continue;
    for (const lane of lanes) {
      const from = translate(seed.targets[lane], block);
      edges.push([from, translate(seed.sources[lane], block + 1), suite.bridge_direct_cost, 1 << lane, "b"]);
      if (lane < 2) edges.push([from, width * (block + 1), suite.bridge_alternative_costs[lane], 1 << lane,
        lane === 0 ? "a" : "b"]);
    }
  }
  const query = { schema_version: "truth-harness.three-route-language-spectrum.v0", vertex_count: width * blocks,
    sources: seed.sources.map(v => translate(v, 0)), targets: seed.targets.map(v => translate(v, blocks - 1)),
    alphabet: suite.alphabet, automata: suite.automata, edges };
  const raw = canonical(query);
  const cuts = Array.from({ length: blocks - 1 }, (_, i) => width * (i + 1) - 1);
  const usage = [lane_zero_uses, lane_one_uses, []];
  const paths = local.map((route, lane) => Array.from({ length: blocks }, (_, block) => [
    ...(usage[lane].includes(block - 1) ? [width * block] : []),
    ...route.map(v => translate(v, block))
  ]).flat());
  const witness = { schema_version: "truth-harness.three-route-language-witness.v0", query_sha256: hash(raw), cost: optimum, paths };
  return { query, raw, cuts, witness };
}
