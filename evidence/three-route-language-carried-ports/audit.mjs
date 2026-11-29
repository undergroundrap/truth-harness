import assert from "node:assert/strict";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteMultiSeries } from "../../tools/three-route-language-multi-series.mjs";

export function auditCarriedPorts() {
  let state = 0x7412ca31;
  const next = n => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return (state >>> 9) % n; };
  const cuts = [2, 5, 8], widths = [0, 1, 2];
  const vertexCount = 12;
  let comparisons = 0, spanningInputs = 0, impossible = 0, feasible = 0;
  for (let run = 0; run < 160; run++) {
    const edges = new Map();
    const crossing = widths.map(() => widths.map(() => 0));
    function add(u, v, lane) {
      const left = Math.floor(u / 3), right = Math.floor(v / 3);
      const key = u + ":" + v, prior = edges.get(key);
      const flag = 1 << lane;
      if (prior && prior[3] & flag) return;
      if (left !== right && crossing[left][lane] === 4) return;
      if (left !== right) crossing[left][lane]++;
      if (prior) prior[3] |= flag;
      else edges.set(key, [u, v, String(next(21) - 10), flag, ["a", "b"][next(2)]]);
    }
    for (const lane of widths) {
      const verts = [lane];
      for (const block of [1, 2]) if (next(4) !== 0) verts.push(block * 3 + next(3));
      verts.push(9 + lane);
      for (let index = 1; index < verts.length; index++) add(verts[index - 1], verts[index], lane);
    }
    for (let j = 0; j < 18; j++) {
      const u = next(11), v = u + 1 + next(11 - u);
      add(u, v, next(3));
    }
    const automata = widths.map(() => {
      const n = 1 + next(3);
      const transitions = Array.from({ length: n }, () => [next(n), next(n)]);
      const accepting = Array.from({ length: n }, (_, i) => i).filter(() => next(4) !== 0);
      return { initial: next(n), accepting, transitions };
    });
    const query = { schema_version: "truth-harness.three-route-language-spectrum.v0", vertex_count: vertexCount,
      sources: widths, targets: [9, 10, 11], alphabet: ["a", "b"], automata, edges: [...edges.values()] };
    const raw = JSON.stringify(query) + "\n";
    if (query.edges.some(([u, v]) => Math.floor(v / 3) - Math.floor(u / 3) > 1)) spanningInputs++;
    for (const atMost of [undefined, "-3", "4"]) {
      const exact = replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost });
      const carried = replayThreeRouteMultiSeries(raw, { cuts, allowSkips: true, atMost });
      assert.equal(exact.status, "accepted");
      assert.equal(carried.status, "accepted", JSON.stringify({ run, raw, carried }));
      assert.deepEqual(carried.certificate, exact.certificate, JSON.stringify({ run, raw }));
      if (carried.certificate.disjoint.length === 0) impossible++;
      else feasible++;
      comparisons++;
    }
  }
  return { graphs: 160, spanningInputs, comparisons, empty_cutoffs: impossible, nonempty: feasible };
}
