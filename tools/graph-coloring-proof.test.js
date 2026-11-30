import { describe, expect, it } from "vitest";

import { checkColoring, coloringDimacs, completeColorNeighborhood, completePartialColoring,
  normalizedColoringDimacs, prepareColoringProof, triangleColoringDimacs }
  from "./graph-coloring-proof.mjs";

describe("graph coloring certificates", () => {
  it("puts vertex clauses first and preserves edge and color order", () => {
    const graph = { vertices: 3, colors: 2, edges: [[0, 2], [1, 2]] };
    expect(coloringDimacs(graph)).toBe(
      "p cnf 6 7\n1 2 0\n3 4 0\n5 6 0\n-1 -5 0\n-2 -6 0\n-3 -5 0\n-4 -6 0\n"
    );
    expect(checkColoring(graph, [1, 1, 0])).toBe(true);
    expect(checkColoring(graph, [1, 1, 1])).toBe(false);
    expect(checkColoring(graph, [1, , 0])).toBe(false);
  });

  it("handles empty graphs and palettes", () => {
    expect(coloringDimacs({ vertices: 0, colors: 0, edges: [] })).toBe("p cnf 0 0\n");
    expect(coloringDimacs({ vertices: 1, colors: 0, edges: [] })).toBe("p cnf 0 1\n0\n");
  });

  it("rejects noncanonical graphs and mismatched DIMACS dimensions", () => {
    const graph = { vertices: 2, colors: 1, edges: [[0, 1]], upperWitness: [0, 1] };
    expect(() => coloringDimacs({ ...graph, edges: [[0, 1], [0, 1]] })).toThrow(/unique edges/u);
    expect(() => coloringDimacs({ ...graph, edges: [[0, 2]] })).toThrow(/distinct vertices/u);
    expect(() => prepareColoringProof(graph, "p cnf 3 0\n", "")).toThrow(/variable count/u);
  });

  it("anchors a real triangle and appends the six exclusive pairs per vertex", () => {
    const graph = { vertices: 4, colors: 4, edges: [[0, 2], [0, 3], [2, 3]] };
    const { anchor, dimacs } = normalizedColoringDimacs(graph);
    expect(anchor).toEqual([0, 2, 3]);
    const rows = dimacs.trimEnd().split("\n");
    expect(rows[0]).toBe("p cnf 16 43");
    expect(rows.slice(1, 17)).toEqual(coloringDimacs(graph).trimEnd().split("\n").slice(1));
    expect(rows.slice(17, 23)).toEqual(["-1 -2 0", "-1 -3 0", "-1 -4 0", "-2 -3 0", "-2 -4 0", "-3 -4 0"]);
    expect(rows.slice(-3)).toEqual(["1 0", "10 0", "15 0"]);
    expect(() => normalizedColoringDimacs({ ...graph, edges: [[0, 2], [0, 3]] })).toThrow(/triangle/u);
  });

  it("completes a small missing part without changing retained colors", () => {
    const graph = { vertices: 4, colors: 3, edges: [[0, 1], [0, 2], [1, 2], [2, 3]] };
    const partial = Object.freeze([0, -1, -1, 2]);
    expect(completePartialColoring(graph, partial)).toEqual([0, 2, 1, 2]);
    expect(completePartialColoring(graph, [0, 0, -1, 2])).toBeNull();
    expect(completePartialColoring({ ...graph, colors: 2 }, [0, -1, -1, 0])).toBeNull();
  });

  it("can release neighbors when all four colors block a missing vertex", () => {
    const graph = { vertices: 6, colors: 4, edges: [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5]] };
    const partial = Object.freeze([-1, 0, 1, 2, 3, 2]);
    expect(completePartialColoring(graph, partial)).toBeNull();
    expect(completeColorNeighborhood(graph, partial, 1)).toBeNull();
    const repaired = completeColorNeighborhood(graph, partial, 128);
    expect(repaired.neighborhoodVertices).toBe(5);
    expect(repaired.witness[5]).toBe(2);
    expect(checkColoring(graph, repaired.witness)).toBe(true);
    const wider = completeColorNeighborhood(graph, partial, 128, 2);
    expect(wider.neighborhoodVertices).toBe(6);
    expect(checkColoring(graph, wider.witness)).toBe(true);
  });

  it("adds each pair of colors for the actual triangles", () => {
    const graph = { vertices: 4, colors: 4, edges: [[0, 2], [0, 3], [2, 3]] };
    const result = triangleColoringDimacs(graph);
    expect(result.triangles).toEqual([[0, 2, 3]]);
    const rows = result.dimacs.trimEnd().split("\n");
    expect(rows[0]).toBe("p cnf 16 49");
    expect(rows.slice(-6)).toEqual([
      "1 2 9 10 13 14 0", "1 3 9 11 13 15 0", "1 4 9 12 13 16 0",
      "2 3 10 11 14 15 0", "2 4 10 12 14 16 0", "3 4 11 12 15 16 0"
    ]);
  });
});
