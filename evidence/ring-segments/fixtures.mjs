import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const strictRead = (path, expected) => {
  const bytes = read(path);
  assert.equal(sha256(bytes), expected);
  return JSON.parse(bytes);
};
export const suite_sha256 = "5ca46adf276316a9e02cb0b8644c206503fd5ca52b423dbf8fddf6ef1e459b94";
export const suite = strictRead("suite.json", suite_sha256);
const base = strictRead(suite.base_source, suite.base_sha256).cases.find(({ id }) => id === suite.base_case);
const priorTree = strictRead("../ring-vertex-splits/policies.json",
  "7c075fc5d44076a69a2cc1f5158a6f883a43aea8e059ef887c964361004577da").cases.find(({ id }) => id === base.id).tree;

export function buildBlock(block, flipTracks) {
  const { labels, toll } = block;
  const positions = suite.permanent_positions;
  const hold = base.bypass.slice();
  const tollLayer = suite.bypass_reuses_first_cheap_arrival ? 1 : 0;
  if (tollLayer === 1) hold[1] = base.tracks[0][1];
  const tracks = [...base.tracks, hold];
  const length = hold.length - 1;
  const active = labels.map(label => positions[label]);
  const lanes = [...active, ...suite.vacant_positions];
  const maps = [new Map(base.sources.map((position, i) => [position, active[i]]))];
  for (let layer = 1; layer < length; layer++) {
    const used = [...new Set(tracks.map(path => path[layer]))].sort((a, b) => a - b);
    assert.ok(used.length <= lanes.length);
    maps.push(new Map(used.map((position, i) => [position, lanes[i]])));
  }
  maps.push(new Map(base.targets.map((position, i) => [position, active[i]])));
  const inactive = positions.filter((_, label) => !labels.includes(label));
  const transitions = Array.from({ length }, (_, layer) => {
    const byEndpoints = new Map(inactive.map(position => [position + "," + position, [position, position, "0"]]));
    for (const path of tracks) {
      const from = maps[layer].get(path[layer]);
      const to = maps[layer + 1].get(path[layer + 1]);
      const cost = path === hold && layer === tollLayer ? toll : "0";
      const key = [from, to].join(",");
      const arc = [from, to, cost];
      if (byEndpoints.has(key)) assert.deepEqual(byEndpoints.get(key), arc);
      byEndpoints.set(key, arc);
    }
    return [...byEndpoints.values()];
  });
  const query = {
    schema_version: "truth-harness.layered-routing-query.v0",
    widths: Array(length + 1).fill(suite.width), sources: positions, targets: positions, transitions
  };
  const paths = activePaths => positions.map((position, label) => {
    const rank = labels.indexOf(label);
    if (rank === -1) return Array(length + 1).fill(position);
    const path = activePaths[rank];
    return path.map((position, layer) => maps[layer].get(position));
  });
  const witness = paths([hold, base.upper_witness[1]]);
  const colliding = paths(base.mixture[0].paths);
  const flip = flipTracks && paths(flipTracks);
  const tree = priorTree.map(node => node && [node[0], maps[node[0]].get(node[1]), labels[node[2]]]);
  return { query, witness, colliding, tree, flip };
}
