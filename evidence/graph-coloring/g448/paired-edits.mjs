import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { multiplyByZetaPower, pointKey, subtractPoints, unitDistanceGraph, unitNeighbors }
  from "../../../tools/cyclotomic-unit-distance.mjs";
import { coloringDimacs, normalizedColoringDimacs } from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "../g449/geometry.mjs";
import { candidate, freezeScope } from "../search-447.mjs";

const read = path => readFileSync(path, "utf8");
const local = name => new URL(name, import.meta.url);
export const planRaw = read(local("paired-edit-plan.json"));
export const plan = JSON.parse(planRaw);
export const DENOMINATOR = BigInt(plan.coordinates.denominator);
const compareEdge = ([u, v], [x, y]) => u - x || v - y;

function comparePoint(left, right) {
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

export function checkedInputs(directory, source449) {
  const receipt = JSON.parse(read(local(plan.seedReceipt)));
  assert.deepEqual(receipt.cases.map(({ label }) => label), plan.seeds);
  const seeds = receipt.cases.map(pin => {
    const raw = read(join(directory, `${pin.label}.json`));
    assert.equal(sha256(raw), pin.exactGraphSha256);
    const input = JSON.parse(raw);
    assert.equal(input.denominator, Number(DENOMINATOR));
    assert.equal(input.points.length, pin.vertices);
    assert.ok(input.points.every(point => point.length === plan.coordinates.width && point.every(Number.isSafeInteger)));
    const points = input.points.map(point => point.map(BigInt));
    assert.equal(new Set(points.map(pointKey)).size, 448);
    const graph = unitDistanceGraph({ denominator: DENOMINATOR, points });
    assert.deepEqual(graph.edges, input.edges);
    assert.equal(graph.edges.length, pin.edges);
    return { label: pin.label, sha256: pin.exactGraphSha256, points, ...graph };
  });
  const prior = checkG449(read(source449));
  assert.equal(prior.coordinates.denominator, DENOMINATOR);
  return { seeds, prior };
}

function directionsOf(seeds, prior) {
  const bank = new Map();
  for (const { points, edges } of [...seeds, { points: prior.coordinates.points, edges: prior.graph.edges }]) {
    for (const [u, v] of edges) {
      const direction = subtractPoints(points[v], points[u]);
      for (const distinct of [direction, direction.map(value => -value)]) {
        bank.set(pointKey(distinct), distinct);
      }
    }
  }
  const rotations = new Map();
  for (const direction of bank.values()) {
    for (let power = 0; power < 42; power++) {
      const point = multiplyByZetaPower(direction, power);
      rotations.set(pointKey(point), point);
    }
  }
  const zero = Array(plan.coordinates.width).fill(0n);
  const points = [...rotations.values()];
  assert.equal(unitNeighbors({ denominator: DENOMINATOR, points }, zero).length, points.length);
  return points;
}

function proposePairs(seed, directions) {
  const original = new Set(seed.points.map(pointKey));
  const candidates = new Map();
  for (const point of seed.points) {
    for (const direction of directions) {
      const translated = point.map((value, i) => value + direction[i]);
      const key = pointKey(translated);
      if (original.has(key)) continue;
      const current = candidates.get(key);
      if (current) current.origins++;
      else candidates.set(key, { point: translated, origins: 1 });
    }
  }
  const shortlist = [...candidates.values()].sort((a, b) => b.origins - a.origins || comparePoint(a.point, b.point))
    .slice(0, plan.generator.shortlistPoints);
  for (const record of shortlist) {
    record.neighbors = unitNeighbors({ denominator: DENOMINATOR, points: seed.points }, record.point);
    assert.ok(record.neighbors.length >= record.origins);
  }
  const pairs = unitDistanceGraph({ denominator: DENOMINATOR, points: shortlist.map(({ point }) => point) }).edges;
  const eligible = pairs.map(([u, v]) => {
    const endpoints = [shortlist[u], shortlist[v]].sort((a, b) => comparePoint(a.point, b.point));
    const [a, b] = endpoints.map(({ neighbors }) => neighbors.length);
    return { endpoints, total: a + b, minimum: Math.min(a, b),
      union: new Set(endpoints.flatMap(({ neighbors }) => neighbors)).size };
  }).filter(({ minimum }) => minimum >= plan.generator.minimumOriginalNeighborsPerPoint)
    .sort((a, b) => b.total - a.total || b.minimum - a.minimum || b.union - a.union
      || comparePoint(a.endpoints[0].point, b.endpoints[0].point) || comparePoint(a.endpoints[1].point, b.endpoints[1].point));
  const use = new Map();
  const selected = [];
  for (const { endpoints } of eligible) {
    const keys = endpoints.map(({ point }) => pointKey(point));
    if (keys.some(key => (use.get(key) ?? 0) === plan.generator.maxPairsPerPoint)) continue;
    for (const key of keys) use.set(key, (use.get(key) ?? 0) + 1);
    selected.push(endpoints);
    if (selected.length === plan.generator.pairsPerSeed) break;
  }
  assert.equal(selected.length, plan.generator.pairsPerSeed, `Insufficient diverse pairs for ${seed.label}`);
  return { proposals: candidates.size, exactShortlistPairs: pairs.length, eligiblePairs: eligible.length, selected };
}

function deletionLists(seed, endpoints) {
  const adjacency = seed.points.map(() => new Set());
  for (const [u, v] of seed.edges) {
    adjacency[u].add(v);
    adjacency[v].add(u);
  }
  const contacts = endpoints.map(({ neighbors }) => new Set(neighbors));
  const inDegreeOrder = adjacency.map((_, v) => v).sort((a, b) => adjacency[a].size - adjacency[b].size || a - b);
  const adjacent = v => contacts.some(neighbors => neighbors.has(v));
  const pool = [
    ...inDegreeOrder.filter(adjacent).slice(0, plan.generator.deletionPoolNeighbors),
    ...inDegreeOrder.filter(v => !adjacent(v)).slice(0, plan.generator.deletionPoolNonneighbors)
  ].sort((a, b) => a - b);
  const ranked = [];
  for (let i = 0; i < pool.length - 2; i++) {
    for (let j = i + 1; j < pool.length - 1; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const remove = [pool[i], pool[j], pool[k]];
        const retained = contacts.map(set => set.size - remove.filter(v => set.has(v)).length);
        if (retained.some(size => size < plan.generator.minimumRetainedNeighborsPerPoint)) continue;
        const internal = remove.reduce((sum, u, index) =>
          sum + remove.slice(index + 1).filter(v => adjacency[u].has(v)).length, 0);
        const edges = seed.edges.length - remove.reduce((sum, u) => sum + adjacency[u].size, 0)
          + internal + retained[0] + retained[1] + 1;
        const loss = contacts[0].size + contacts[1].size - retained[0] - retained[1];
        ranked.push({ remove, edges, loss });
      }
    }
  }
  ranked.sort((a, b) => b.edges - a.edges || a.remove[0] - b.remove[0] || a.remove[1] - b.remove[1] || a.remove[2] - b.remove[2]);
  const quotas = plan.generator.deletionQuotasByContactLoss;
  const selected = quotas.flatMap((size, loss) =>
    ranked.filter(entry => Math.min(entry.loss, quotas.length - 1) === loss).slice(0, size));
  const total = quotas.reduce((sum, size) => sum + size, 0);
  for (const entry of ranked) {
    if (selected.length === total) break;
    if (!selected.includes(entry)) selected.push(entry);
  }
  assert.equal(selected.length, total);
  return selected;
}

export function pairedGraph(seed, pair, remove) {
  assert.equal(remove.length, 3);
  assert.ok(remove.every((v, i) => Number.isInteger(v) && v >= 0 && v < seed.vertices && (!i || v > remove[i - 1])));
  const old = seed.points.flatMap((_, index) => remove.includes(index) ? [] : [index]);
  const numbers = new Map(old.map((prior, i) => [prior, i]));
  const retainedEdges = seed.edges.filter(([u, v]) => numbers.has(u) && numbers.has(v))
    .map(([u, v]) => [numbers.get(u), numbers.get(v)]);
  const points = [...old.map(v => seed.points[v]), ...pair.map(({ point }) => point.map(BigInt))];
  const edges = [
    ...retainedEdges,
    ...pair.flatMap(({ neighbors }, slot) => neighbors.filter(v => numbers.has(v)).map(v => [numbers.get(v), old.length + slot])),
    [old.length, old.length + 1]
  ].sort(compareEdge);
  assert.equal(points.length, 447);
  assert.equal(new Set(points.map(pointKey)).size, points.length);
  return { points, edges, vertices: points.length, colors: 4 };
}

function signatures({ points, edges }) {
  const order = points.map((_, i) => i).sort((a, b) => comparePoint(points[a], points[b]));
  const relabel = new Map(order.map((original, index) => [original, index]));
  const canonical = edges.map(([u, v]) => [relabel.get(u), relabel.get(v)].sort((a, b) => a - b)).sort(compareEdge);
  return { geometry: order.map(i => pointKey(points[i])).join(";"), adjacency: JSON.stringify(canonical) };
}

export function freezePairedEdits({ seeds, prior }) {
  const directions = directionsOf(seeds, prior);
  const geometries = new Set();
  const adjacencyLists = new Set();
  function remember(graph) {
    const { geometry, adjacency } = signatures(graph);
    const duplicate = geometries.has(geometry) || adjacencyLists.has(adjacency);
    geometries.add(geometry);
    adjacencyLists.add(adjacency);
    return { duplicate, coordinateSha256: sha256(geometry), canonicalEdgesSha256: sha256(adjacency) };
  }
  const old = freezeScope(prior.coordinates, prior.graph);
  for (const edit of old.cases) {
    const graph = candidate(prior.graph, old, edit);
    const points = [...graph.originals.map(v => prior.coordinates.points[v]), old.insertions[edit.insertion].point.map(BigInt)];
    remember({ points, edges: graph.edges });
  }
  const other = new Set(seeds[1].points.map(pointKey));
  const shared = seeds[0].points.filter(point => other.has(pointKey(point)));
  assert.equal(shared.length, 447);
  remember({ points: shared, ...unitDistanceGraph({ denominator: DENOMINATOR, points: shared }) });

  const families = seeds.map(seed => {
    const { selected, ...counts } = proposePairs(seed, directions);
    const pairs = selected.map(endpoints => endpoints.map(({ point, neighbors, origins }) => ({
      point: point.map(String), neighbors, directionOrigins: origins
    })));
    return { seed, counts, pairs, deletions: pairs.map(pair => deletionLists(seed, pair)) };
  });
  const cases = [];
  const duplicates = [];
  for (let rank = 0; rank < plan.generator.pairsPerSeed; rank++) {
    for (let slot = 0; slot < families[0].deletions[rank].length; slot++) {
      for (const { seed, pairs, deletions } of families) {
        const { remove, edges, loss } = deletions[rank][slot];
        const graph = pairedGraph(seed, pairs[rank], remove);
        assert.equal(graph.edges.length, edges);
        const { duplicate, ...digests } = remember(graph);
        const edit = { seed: seed.label, pair: rank, removalRank: slot, remove, edges, lostContacts: loss, ...digests };
        if (duplicate) {
          duplicates.push(edit);
          continue;
        }
        cases.push({ index: cases.length, ...edit, formulaSha256: sha256(coloringDimacs(graph)),
          comparisonFormulaSha256: sha256(normalizedColoringDimacs(graph).dimacs) });
      }
    }
  }
  return {
    key: plan.key, planSha256: sha256(planRaw), directions: directions.length,
    priorExactScope: { g449Edits: old.cases.length, shared447: true },
    seeds: families.map(({ seed, counts, pairs }) => ({ label: seed.label, inputSha256: seed.sha256, ...counts, pairs })),
    duplicateCount: duplicates.length, duplicates, orderedCasesSha256: sha256(JSON.stringify(cases)), cases
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, directory, source449, output] = process.argv.slice(2);
  assert.ok(mode === "--freeze" && directory && source449 && output,
    "Expected --freeze PINNED_GRAPHS PINNED_G449 OUTPUT_JSON");
  const scope = freezePairedEdits(checkedInputs(directory, source449));
  writeFileSync(output, JSON.stringify(scope, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ cases: scope.cases.length, duplicates: scope.duplicateCount, directions: scope.directions,
    orderedCasesSha256: scope.orderedCasesSha256, seeds: scope.seeds.map(({ label, proposals, eligiblePairs, pairs }) =>
      ({ label, proposals, eligiblePairs, pairs: pairs.length })) }));
}
