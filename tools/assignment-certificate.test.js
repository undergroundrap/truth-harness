import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";

const root = new URL("../fixtures/assignments/", import.meta.url);
const problemPath = fileURLToPath(new URL("fixture_problem.json", root));
const certificatePath = fileURLToPath(new URL("fixture_certificate.json", root));
const problemBytes = readFileSync(problemPath, "utf8");
const certificateBytes = readFileSync(certificatePath, "utf8");
const problem = JSON.parse(problemBytes), candidate = JSON.parse(certificateBytes);
const check = (p, c) => checkAssignmentCertificate(JSON.stringify(p), JSON.stringify(c));
const digest = x => createHash("sha256").update(x).digest("hex");
const cli = fileURLToPath(new URL("./assignment-certificate.mjs", import.meta.url));
const hallProblemPath = fileURLToPath(new URL("hall_problem.json", root));
const hallCertificatePath = fileURLToPath(new URL("hall_certificate.json", root));
const hallProblemBytes = readFileSync(hallProblemPath, "utf8");
const hallCertificateBytes = readFileSync(hallCertificatePath, "utf8");
const hallProblem = JSON.parse(hallProblemBytes), hall = JSON.parse(hallCertificateBytes);

describe("exact assignment certificates", () => {
  it("binds both exact inputs and checks a sparse instance with signed costs and potentials", () => {
    const result = checkAssignmentCertificate(problemBytes, certificateBytes);
    expect(result).toMatchObject({ status: "accepted", proof_checker_backed: false, size: 3, edge_count: 6,
      objective: "9007199254740996", lower_bound: "9007199254740996",
      problem_sha256: digest(problemBytes), certificate_sha256: digest(certificateBytes) });
    expect(result).not.toHaveProperty("trust");
    expect(checkAssignmentCertificate(problemBytes, certificateBytes)).toEqual(result);
  });

  it("rejects a feasible assignment that is worse by one but Number rounds to the same cost", () => {
    expect(Number("9007199254740996")).toBe(Number("9007199254740997"));
    expect(check(problem, { ...candidate, columns: [0,2,1] })).toMatchObject({ status: "rejected", failure: {
      condition: "selected_edge_not_tight", row: 0, column: 0, bound: "9007199254740996", cost: "9007199254740997"
    } });
  });

  it("rejects a repeated column or a forbidden pair", () => {
    expect(check(problem, { ...candidate, columns: [0,0,1] })).toMatchObject({ status: "rejected",
      failure: { condition: "assignment_not_bijective", row: 1, column: 0 } });
    expect(check(problem, { ...candidate, columns: [2,0,1] })).toMatchObject({ status: "rejected",
      failure: { condition: "forbidden_pair", row: 0, column: 2 } });
  });

  it("checks all allowed pairs, not just the chosen ones", () => {
    const changed = structuredClone(problem);
    changed.edges[0][2] = "9007199254740995";
    expect(check(changed, candidate)).toMatchObject({ status: "rejected", failure: {
      condition: "dual_constraint", row: 0, column: 0, bound: "9007199254740996", cost: "9007199254740995"
    } });
  });

  it("does not interpret forbidden pairs as zero-cost edges", () => {
    const n = "9".repeat(128);
    const sparse = { ...problem, size: 2, edges: [[0,0,n],[1,1,n]] };
    const proof = { ...candidate, columns: [0,1], row_potentials: [n,n], column_potentials: ["0","0"] };
    expect(check(sparse, proof)).toMatchObject({ status: "accepted", objective: String(2n * BigInt(n)),
      lower_bound: String(2n * BigInt(n)) });
  });

  it("does not restrict signed totals or impose a normalization on the potentials", () => {
    const p = { ...problem, size: 1, edges: [[0,0,"-100"]] };
    expect(check(p, { ...candidate, columns: [0], row_potentials: ["66"], column_potentials: ["-166"] }))
      .toMatchObject({ status: "accepted", objective: "-100", lower_bound: "-100" });
  });

  it.each([
    ["duplicate edge", p => { p.edges.push(p.edges[0]); }, "duplicate_edge"],
    ["edge out of range", p => { p.edges[0][1] = 3; }, "edge_out_of_range"],
    ["noncanonical signed value", p => { p.edges[0][2] = "-0"; }, "invalid_problem_shape"],
    ["leading zero", p => { p.edges[0][2] = "01"; }, "invalid_problem_shape"],
    ["fractional cost", p => { p.edges[0][2] = "-1.5"; }, "invalid_problem_shape"],
    ["unsafe Number", p => { p.edges[0][2] = 9007199254740992; }, "invalid_problem_shape"],
    ["non-integer size", p => { p.size = 2.5; }, "invalid_problem_shape"],
    ["old schema", p => { p.schema_version = "unknown"; }, "invalid_problem_shape"],
  ])("fails closed on %s", (_name, alter, error) => {
    const p = structuredClone(problem);
    alter(p);
    expect(check(p, candidate)).toMatchObject({ status: "invalid", input: "problem", error });
  });

  it.each([
    ["out-of-range column", c => { c.columns[0] = 3; }, "certificate_dimensions"],
    ["missing potential", c => { c.row_potentials.pop(); }, "certificate_dimensions"],
    ["unsupported trust metadata", c => { c.trust = "proved"; }, "invalid_certificate_shape"],
    ["oversized potential", c => { c.column_potentials[0] = "9".repeat(129); }, "invalid_certificate_shape"],
    ["normalization-like decimal", c => { c.column_potentials[0] = "1e1"; }, "invalid_certificate_shape"],
  ])("rejects malformed certificate: %s", (_name, alter, error) => {
    const c = structuredClone(candidate);
    alter(c);
    expect(check(problem, c)).toMatchObject({ status: "invalid", input: "certificate", error });
  });

  it("rejects duplicate fields, noncanonical number tokens, prototype keys and oversized input", () => {
    for (const raw of [
      problemBytes.replace('"size": 3', '"size": 2, "size": 3'),
      problemBytes.replace('"size": 3', '"size": 3e0'),
      problemBytes.replace('"size": 3', '"size": 3, "__proto__": {}'),
      " ".repeat(65537),
    ]) expect(checkAssignmentCertificate(raw, certificateBytes).status).toBe("invalid");
    expect(checkAssignmentCertificate(problemBytes, certificateBytes.replace('"columns":', '"columns": [], "columns":'))
      .status).toBe("invalid");
  });

  it("matches independently enumerated optima on every two-by-two sparse signed graph", () => {
    const candidates = [[0,1],[1,0]];
    const weights = [undefined,-1,0,1];
    let feasible = 0, infeasible = 0, suboptimal = 0;
    for (let mask = 0; mask < 256; mask++) {
      const matrix = Array.from({ length: 2 }, (_, i) => Array.from({ length: 2 }, (_, j) =>
        weights[(mask >> (2 * (i * 2 + j))) & 3]));
      const edges = matrix.flatMap((row, i) => row.flatMap((cost, j) => cost === undefined ? [] : [[i,j,String(cost)]]));
      const p = { ...problem, size: 2, edges };
      const assignments = candidates.flatMap(columns => {
        const costs = columns.map((j, i) => matrix[i][j]);
        return costs.includes(undefined) ? [] : [{ columns, objective: costs[0] + costs[1] }];
      });
      if (!assignments.length) {
        infeasible++;
        expect(check(p, { ...candidate, columns: candidates[0], row_potentials: ["0","0"],
          column_potentials: ["0","0"] }).status).toBe("rejected");
        continue;
      }

      const best = assignments.reduce((a, b) => a.objective <= b.objective ? a : b);
      const v = [-3,-2,-1,0,1,2,3].map(x => [0,x]).find(values => {
        const u = best.columns.map((j, i) => matrix[i][j] - values[j]);
        return edges.every(([i,j,c]) => u[i] + values[j] <= Number(c));
      });
      expect(v).toBeDefined();
      const proof = { ...candidate, columns: best.columns,
        row_potentials: best.columns.map((j, i) => String(matrix[i][j] - v[j])), column_potentials: v.map(String) };
      feasible++;
      expect(check(p, proof)).toMatchObject({ status: "accepted", objective: String(best.objective) });
      for (const alt of assignments.filter(a => a.objective > best.objective)) {
        suboptimal++;
        expect(check(p, { ...proof, columns: alt.columns }).failure.condition).toBe("selected_edge_not_tight");
      }
    }
    expect(feasible + infeasible).toBe(256);
    expect(suboptimal).toBeGreaterThan(0);
  });

  it("exposes deterministic JSON, byte-faithful stdin, and separate exit statuses", () => {
    const run = (args, input) => {
      const result = spawnSync(process.execPath, [cli, ...args],
        { input, encoding: "utf8", timeout: 7000, windowsHide: true, shell: false });
      if (result.error) throw result.error;
      return result;
    };
    const file = run([problemPath, certificatePath]);
    const stdin = run([problemPath, "-"], certificateBytes);
    expect(file.status, file.stderr).toBe(0);
    expect(stdin.stdout).toBe(file.stdout);
    expect(JSON.parse(stdin.stdout)).toEqual(checkAssignmentCertificate(problemBytes, certificateBytes));
    const rejected = run([problemPath, "-"], JSON.stringify({ ...candidate, columns: [0,2,1] }));
    expect(rejected.status).toBe(1);
    expect(JSON.parse(rejected.stdout).status).toBe("rejected");
    for (const input of [Buffer.from([0xff]), Buffer.from("\ufeff" + certificateBytes)]) {
      const invalid = run([problemPath, "-"], input);
      expect(invalid.status).toBe(2);
      expect(JSON.parse(invalid.stdout)).toMatchObject({ status: "invalid", error: "input_read_failed" });
    }
    expect(run(["-", "-"]).status).toBe(2);
  });
});

describe("assignment infeasibility certificates", () => {
  it("derives the complete neighborhood, sorts the witness, and binds both inputs", () => {
    const result = checkAssignmentCertificate(hallProblemBytes, hallCertificateBytes);
    expect(result).toMatchObject({
      status: "accepted", conclusion: "infeasible", proof_checker_backed: false,
      problem_sha256: digest(hallProblemBytes), certificate_sha256: digest(hallCertificateBytes),
      witness: { rows: [0,1,2], neighbor_columns: [0,1], deficiency: 1 },
    });
    expect(result).not.toHaveProperty("trust");
    const reordered = check(hallProblem, { ...hall, rows: [2,0,1] });
    expect(reordered.witness).toEqual(result.witness);
    expect(reordered.certificate_sha256).not.toBe(result.certificate_sha256);
    expect(check(hallProblem, { ...hall, rows: [4] })).toMatchObject({ status: "rejected",
      failure: { condition: "hall_not_deficient" } });
  });

  it("rejects a short neighborhood as soon as another column is eligible", () => {
    const expanded = { ...hallProblem, edges: [...hallProblem.edges, [2,2,"999999999999999999999"]] };
    const result = check(expanded, hall);
    expect(result).toMatchObject({ status: "rejected",
      failure: { condition: "hall_not_deficient", row_count: 3, neighbor_count: 3 } });
    expect(result).not.toHaveProperty("conclusion");
    expect(check(hallProblem, { ...hall, rows: [0,0,1] })).toMatchObject({ status: "rejected",
      failure: { condition: "hall_rows_not_distinct", row: 0 } });
  });

  it("accepts an isolated row but fails closed on malformed witnesses", () => {
    const isolated = { ...hallProblem, edges: hallProblem.edges.filter(([i]) => i !== 1) };
    expect(check(isolated, { ...hall, rows: [1] })).toMatchObject({ status: "accepted",
      witness: { rows: [1], neighbor_columns: [], deficiency: 1 } });
    for (const c of [{ ...hall, rows: [] }, { ...hall, rows: [-1] }, { ...hall, rows: [5] },
      { ...hall, schema_version: "unrecognized" }, { ...hall, neighbor_columns: [] },
      { ...hall, trust: "proved" }]) {
      expect(check(hallProblem, c)).toMatchObject({ status: "invalid", input: "certificate" });
    }
  });

  it("matches direct perfect-matching enumeration on all 512 three-by-three graphs", () => {
    const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    const indices = [0,1,2];
    for (let graph = 0; graph < 512; graph++) {
      const hasEdge = (i, j) => (graph & (1 << (3 * i + j))) !== 0;
      const edges = indices.flatMap(i => indices.filter(j => hasEdge(i, j)).map(j => [i,j,"0"]));
      const p = { ...hallProblem, size: 3, edges };
      const hasMatching = permutations.some(order => order.every((j, i) => hasEdge(i, j)));
      let hasWitness = false;
      for (let selection = 1; selection < 8; selection++) {
        const rows = indices.filter(i => (selection & (1 << i)) !== 0);
        const result = check(p, { ...hall, rows });
        if (result.status === "accepted") {
          expect(hasMatching, `accepted witness on graph ${graph} with rows ${rows}`).toBe(false);
          hasWitness = true;
        } else {
          expect(result.status).toBe("rejected");
        }
      }
      expect(hasWitness, `graph ${graph}`).toBe(!hasMatching);
    }
  });

  it("supports the same CLI exit codes and byte-faithful file and stdin receipts", () => {
    const run = (path, input) => spawnSync(process.execPath, [cli, hallProblemPath, path],
      { input, encoding: "utf8", timeout: 7000, windowsHide: true, shell: false });
    const file = run(hallCertificatePath);
    const stdin = run("-", hallCertificateBytes);
    expect(file.status, file.stderr).toBe(0);
    expect(stdin.status, stdin.stderr).toBe(0);
    expect(stdin.stdout).toBe(file.stdout);
    expect(JSON.parse(file.stdout)).toEqual(checkAssignmentCertificate(hallProblemBytes, hallCertificateBytes));
    expect(run("-", JSON.stringify({ ...hall, rows: [0] })).status).toBe(1);
    expect(run("-", JSON.stringify({ ...hall, rows: [] })).status).toBe(2);
  });
});
