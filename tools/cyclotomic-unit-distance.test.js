import { describe, expect, it } from "vitest";

import { parseK21, unitDistanceGraph, unitNeighbors } from "./cyclotomic-unit-distance.mjs";

const triangle = `K21 42 12 1 3
0 0 0 0 0 0 0 0 0 0 0 0 0
1 0 0 0 0 0 0 0 0 0 0 0 1
0 0 0 0 0 0 0 1 0 0 0 0 2
`;

describe("exact unit distances in the 42nd cyclotomic field", () => {
  it("recognizes the equilateral triangle on zero, one, and zeta to the seventh", () => {
    const points = parseK21(triangle);
    expect(unitDistanceGraph(points)).toEqual({ vertices: 3, edges: [[0, 1], [0, 2], [1, 2]] });
    const twice = points.points[2].map(x => 2n * x);
    expect(unitNeighbors(points, twice)).toEqual([2]);
  });

  it("rejects repeated coordinates regardless of their listed colors", () => {
    const rows = triangle.trimEnd().split("\n");
    rows[2] = rows[1].slice(0, -1) + "1";
    expect(() => parseK21(rows.join("\n"))).toThrow(/Repeated geometric point/u);
  });
});
