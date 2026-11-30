import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { parseK21, unitDistanceGraph } from "../../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, coloringDimacs } from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";

const coordinatesSha256 = "58a45c4e653ff63e0218e1dec988e0a532905969dda3fc7bf84a3c83874a3848";

export function checkG449(raw) {
  assert.equal(sha256(raw), coordinatesSha256);
  const coordinates = parseK21(raw);
  assert.equal(coordinates.denominator, 49n);
  const graph = unitDistanceGraph(coordinates);
  assert.equal(graph.vertices, 449);
  assert.equal(graph.edges.length, 2198);
  assert.ok(checkColoring({ ...graph, colors: 5 }, coordinates.witness));
  const dimacs = coloringDimacs({ ...graph, colors: 4 });
  const edited = coordinates.witness.slice();
  const [left, right] = graph.edges[0];
  edited[right] = edited[left];
  assert.equal(checkColoring({ ...graph, colors: 5 }, edited), false);
  return { coordinates, graph, dimacs, score: { status: "replayed", coordinatesSha256,
    vertices: graph.vertices, edges: graph.edges.length, pairsChecked: graph.vertices * (graph.vertices - 1) / 2,
    properFiveColoring: true, invalidColoringRejected: true, orderedFourColorDimacsSha256: sha256(dimacs) } };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path, output] = process.argv.slice(2);
  assert.ok(path && output, "Expected a pinned coordinate file and a fresh output directory");
  const { graph, dimacs, score } = checkG449(readFileSync(path, "utf8"));
  writeFileSync(join(output, "graph.json"), JSON.stringify(graph) + "\n", { flag: "wx" });
  writeFileSync(join(output, "base.cnf"), dimacs, { flag: "wx" });
  console.log(JSON.stringify(score, null, 2));
}
