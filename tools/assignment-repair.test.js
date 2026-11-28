import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";

const dir = new URL("../fixtures/assignments/", import.meta.url);
const problemPath = fileURLToPath(new URL("hall_problem.json", dir));
const certificatePath = fileURLToPath(new URL("repair_certificate.json", dir));
const problemBytes = readFileSync(problemPath, "utf8");
const certificateBytes = readFileSync(certificatePath, "utf8");
const problem = JSON.parse(problemBytes);
const certificate = JSON.parse(certificateBytes);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const check = (p, c) => checkAssignmentCertificate(JSON.stringify(p), JSON.stringify(c));

describe("minimum assignment repair certificates", () => {
  it("binds both inputs and derives the exact repair and original lower bound", () => {
    const result = checkAssignmentCertificate(problemBytes, certificateBytes);
    expect(result).toMatchObject({
      status: "accepted", conclusion: "minimum_repair", size: 5, proof_checker_backed: false,
      problem_sha256: digest(problemBytes), certificate_sha256: digest(certificateBytes),
      minimum_added_edges: 1, lower_bound_added_edges: 1,
      columns: [0,1,2,3,4], added_edges: [[2,2]],
      witness: { rows: [0,1,2], neighbor_columns: [0,1], deficiency: 1 },
    });
    expect(result).not.toHaveProperty("trust");
    expect(check(problem, { ...certificate, rows: [2,0,1] }).witness).toEqual(result.witness);
  });

  it("rejects a working but nonminimal repair, and an unhelpful lower-bound witness", () => {
    const worse = check(problem, { ...certificate, columns: [2,3,4,0,1] });
    expect(worse).toMatchObject({ status: "rejected", failure: {
      condition: "repair_bound_not_tight", added_edge_count: 5, lower_bound_added_edges: 1,
    } });
    expect(worse).not.toHaveProperty("conclusion");
    expect(check(problem, { ...certificate, rows: [] })).toMatchObject({
      status: "rejected", failure: { condition: "repair_bound_not_tight", added_edge_count: 1,
        lower_bound_added_edges: 0 },
    });
  });

  it("checks the updated original graph even when a newly eligible link costs more", () => {
    const expanded = { ...problem, edges: [...problem.edges, [1,2,"999999999999999999999"]] };
    expect(check(expanded, certificate)).toMatchObject({
      status: "rejected", failure: { condition: "repair_bound_not_tight", added_edge_count: 1,
        lower_bound_added_edges: 0 },
    });
    expect(check(expanded, { ...certificate, columns: [0,2,1,3,4], rows: [] })).toMatchObject({
      status: "accepted", minimum_added_edges: 0, lower_bound_added_edges: 0, added_edges: [],
    });
  });

  it("fails closed on incomplete assignments, duplicate jobs or slots, and caller-supplied evidence", () => {
    expect(check(problem, { ...certificate, columns: [0,0,2,3,4] })).toMatchObject({
      status: "rejected", failure: { condition: "assignment_not_bijective", row: 1, column: 0 },
    });
    expect(check(problem, { ...certificate, rows: [0,0,1] })).toMatchObject({
      status: "rejected", failure: { condition: "hall_rows_not_distinct", row: 0 },
    });
    for (const c of [
      { ...certificate, columns: [0,1,2,3] }, { ...certificate, columns: [0,1,2,3,5] },
      { ...certificate, rows: [0,1,5] }, { ...certificate, neighbor_columns: [] },
      { ...certificate, added_edges: [] }, { ...certificate, trust: "proved" },
      { ...certificate, schema_version: "unknown" },
    ]) expect(check(problem, c)).toMatchObject({ status: "invalid", input: "certificate" });
  });

  it("agrees with independently enumerated minima on all 512 three-by-three graphs", () => {
    const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    const indices = [0,1,2];
    const subsets = indices.map(i => [i]).concat([[], [0,1], [0,2], [1,2], [0,1,2]]);
    for (let graph = 0; graph < 512; graph++) {
      const hasEdge = (i, j) => (graph & (1 << (3 * i + j))) !== 0;
      const p = { ...problem, size: 3,
        edges: indices.flatMap(i => indices.filter(j => hasEdge(i, j)).map(j => [i,j,"0"])),
      };
      const missing = permutations.map(order => order.filter((j, i) => !hasEdge(i, j)).length);
      const minimum = Math.min(...missing);
      for (const [k, columns] of permutations.entries()) {
        const valid = subsets.some(rows => check(p, { ...certificate, columns, rows }).status === "accepted");
        expect(valid, `graph ${graph}, permutation ${k}`).toBe(missing[k] === minimum);
      }
    }
  });

  it("produces identical receipts from files and stdin and distinguishes rejection from invalid input", () => {
    const cli = fileURLToPath(new URL("./assignment-certificate.mjs", import.meta.url));
    const run = (path, input) => {
      const result = spawnSync(process.execPath, [cli, problemPath, path], {
        input, encoding: "utf8", timeout: 7000, windowsHide: true, shell: false,
      });
      if (result.error) throw result.error;
      return result;
    };
    const file = run(certificatePath);
    const stdin = run("-", certificateBytes);
    expect(file.status).toBe(0);
    expect(stdin.status).toBe(0);
    expect(stdin.stdout).toBe(file.stdout);
    expect(JSON.parse(file.stdout)).toEqual(checkAssignmentCertificate(problemBytes, certificateBytes));
    expect(run("-", JSON.stringify({ ...certificate, rows: [] })).status).toBe(1);
    expect(run("-", JSON.stringify({ ...certificate, columns: [] })).status).toBe(2);
  });
});
