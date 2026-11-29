import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { candidateSmt, frozen, input } from "./solver-input.mjs";

const [id, mode] = process.argv.slice(2);
const spec = frozen.find(entry => entry.id === id);
assert.ok(spec);
const graph = input(spec);
assert.ok(mode === undefined || mode === "--cancel-cycles");
const includeDual = mode === undefined;
const processResult = spawnSync("z3", ["-in", "-T:30"], { input: candidateSmt(graph, includeDual), encoding: "utf8", timeout: 32000 });
if (processResult.status !== 0) throw new Error(processResult.error?.message ?? processResult.stdout);
assert.ok(processResult.stdout.startsWith("sat\n"), processResult.stdout);
const assignment = new Map(Array.from(processResult.stdout.matchAll(/\((x\d+|p\d+|cost)\s+(\(-\s+\d+\)|\d+)\)/gu),
  ([, name, token]) => [name, token.replace(/[()\s]/gu, "")]));
assert.equal(assignment.size, spec.arcs + 1 + (includeDual ? spec.vertices : 0));
const flows = graph.arcs.map((_, i) => BigInt(assignment.get("x" + i)));
const { potentials, cancelledCycles } = includeDual
  ? { potentials: graph.vertices.map(i => assignment.get("p" + i)), cancelledCycles: 0 }
  : cancelNegativeCycles(graph, flows);
const optimum = String(graph.arcs.reduce((sum, arc, i) => sum + arc.cost * flows[i], 0n));
console.log(JSON.stringify({ id, optimum, flows: flows.map(String), potentials: potentials.map(String),
  synthesis: includeDual ? "smt-primal-dual" : "smt-feasibility-and-cycle-cancellation", cancelled_cycles: cancelledCycles }, null, 2));

function cancelNegativeCycles({ arcs, vertices }, flow) {
  const n = vertices.length;
  for (let cancelledCycles = 0; cancelledCycles <= 10000; cancelledCycles++) {
    const residual = arcs.flatMap(({ source, target, cost, lower, upper }, index) => {
      const f = flow[index];
      return [
        ...(f < upper ? [{ source, target, cost, left: upper - f, index, direction: 1n }] : []),
        ...(f > lower ? [{ source: target, target: source, cost: -cost, left: f - lower, index, direction: -1n }] : [])
      ];
    });
    const distance = vertices.map(() => 0n);
    const predecessor = Array(n);
    let last;
    for (let round = 0; round < n; round++) {
      last = undefined;
      for (const arc of residual) {
        const next = distance[arc.source] + arc.cost;
        if (next >= distance[arc.target]) continue;
        distance[arc.target] = next;
        predecessor[arc.target] = arc;
        last = arc.target;
      }
      if (last === undefined) return { potentials: distance, cancelledCycles };
    }
    for (let i = 0; i < n; i++) last = predecessor[last].source;
    const cycle = [];
    let vertex = last;
    do {
      const edge = predecessor[vertex];
      cycle.push(edge);
      vertex = edge.source;
    } while (vertex !== last);
    assert.ok(cycle.reduce((sum, arc) => sum + arc.cost, 0n) < 0n);
    const amount = cycle.reduce((min, arc) => arc.left < min ? arc.left : min, cycle[0].left);
    for (const arc of cycle) flow[arc.index] += amount * arc.direction;
  }
  throw new Error("Candidate synthesis reached its cycle budget");
}
