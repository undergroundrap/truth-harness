import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";

const dir = new URL("../fixtures/assignments/", import.meta.url);
const path = name => fileURLToPath(new URL(name + ".json", dir));
const read = name => readFileSync(path(name), "utf8");
const load = name => JSON.parse(read(name));
const problem = load("weighted_repair_problem"), plan = load("weighted_repair_certificate");
const restricted = load("restricted_repair_problem"), obstruction = load("restricted_repair_certificate");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const check = (p, c) => checkAssignmentCertificate(JSON.stringify(p), JSON.stringify(c));

describe("weighted and restricted assignment repairs", () => {
  it("verifies two additions are cheaper than one using exact prices and derived links", () => {
    const p = read("weighted_repair_problem"), c = read("weighted_repair_certificate");
    const result = checkAssignmentCertificate(p, c);
    expect(Number("9007199254740997")).toBe(Number("9007199254740996"));
    expect(result).toMatchObject({
      status: "accepted", conclusion: "minimum_cost_repair", proof_checker_backed: false,
      scope: "supplied-square-assignment-with-restricted-nonnegative-addition-costs",
      problem_sha256: digest(p), certificate_sha256: digest(c), edge_count: 5,
      objective: "9007199254740996", lower_bound: "9007199254740996",
      columns: [0,2,1], added_edges: [[1,2,"3"],[2,1,"9007199254740993"]],
    });
    expect(result).not.toHaveProperty("trust");
    const expensive = check(problem, { ...plan, columns: [0,1,2], row_potentials: ["0","0","9007199254740994"] });
    expect(expensive).toMatchObject({ status: "rejected", failure: {
      condition: "dual_constraint", row: 2, column: 1, cost: "9007199254740993", bound: "9007199254740994",
    } });
    expect(expensive).not.toHaveProperty("conclusion");
  });

  it("does not permit a missing link, and does report a permitted zero-price addition", () => {
    expect(check(problem, { ...plan, columns: [1,0,2] })).toMatchObject({ status: "rejected",
      failure: { condition: "forbidden_pair", row: 0, column: 1 } });
    const p = { ...problem, size: 1, existing_edges: [], allowed_additions: [[0,0,"0"]] };
    expect(check(p, { ...plan, columns: [0], row_potentials: ["0"], column_potentials: ["0"] }))
      .toMatchObject({ status: "accepted", objective: "0", added_edges: [[0,0,"0"]] });
  });

  it("checks the complete permitted graph, not just the original eligibility or low prices", () => {
    expect(check(restricted, obstruction)).toMatchObject({
      status: "accepted", conclusion: "no_permitted_repair", proof_checker_backed: false,
      witness: { rows: [0,1,2], neighbor_columns: [0,1], deficiency: 1 },
    });
    const expanded = { ...restricted, allowed_additions: [...restricted.allowed_additions, [2,2,"9".repeat(128)]] };
    const rejected = check(expanded, obstruction);
    expect(rejected).toMatchObject({ status: "rejected", failure: {
      condition: "hall_not_deficient", row_count: 3, neighbor_count: 3,
    } });
    expect(rejected).not.toHaveProperty("conclusion");
    expect(check(problem, { ...obstruction, rows: [2] })).toMatchObject({ status: "rejected",
      failure: { condition: "hall_not_deficient", neighbor_count: 2 } });
  });

  it("fails closed on invalid prices, ambiguous pairs, caller-supplied evidence, and cross-mode certificates", () => {
    for (const price of ["-1", "01", "1.0", "9".repeat(129), 1]) {
      expect(check({ ...problem, allowed_additions: [[2,2,price]] }, plan))
        .toMatchObject({ status: "invalid", input: "problem" });
    }
    for (const edge of [[0,0,"5"], [2,2,"8"]]) {
      expect(check({ ...problem, allowed_additions: [...problem.allowed_additions, edge] }, plan))
        .toMatchObject({ status: "invalid", input: "problem", error: "duplicate_edge" });
    }
    expect(check({ ...problem, allowed_additions: [[3,0,"0"]] }, plan))
      .toMatchObject({ status: "invalid", input: "problem", error: "edge_out_of_range" });
    expect(check(problem, { ...plan, columns: [0,0,2] })).toMatchObject({ status: "rejected",
      failure: { condition: "assignment_not_bijective", row: 1, column: 0 } });
    const invalidDim = check(problem, { ...plan, columns: [0,1,3] });
    expect(invalidDim).toMatchObject({ status: "invalid", input: "certificate", error: "certificate_dimensions" });
    for (const c of [load("repair_certificate"), load("hall_certificate"), load("fixture_certificate"),
      { ...plan, trust: "proved" }, { ...plan, added_edges: [] }, { ...obstruction, neighbor_columns: [] }]) {
      expect(check(problem, c)).toMatchObject({ status: "invalid", input: "certificate" });
    }
    expect(check(load("hall_problem"), plan)).toMatchObject({ status: "invalid", input: "certificate" });
  });

  it("agrees with independent enumeration on all 256 two-by-two permission and price graphs", () => {
    const permutations = [[0,1],[1,0]];
    const options = [undefined, 0, 0, 3]; // Forbidden, existing, free addition, priced addition.
    for (let graph = 0; graph < 256; graph++) {
      const p = { ...problem, size: 2, existing_edges: [], allowed_additions: [] };
      const kind = (i, j) => (graph >> (2 * (2 * i + j))) & 3;
      const price = (i, j) => options[kind(i, j)];
      for (const i of [0,1]) for (const j of [0,1]) {
        if (kind(i, j) === 1) p.existing_edges.push([i,j]);
        if (kind(i, j) >= 2) p.allowed_additions.push([i,j,String(price(i, j))]);
      }
      const possible = permutations.flatMap(columns => {
        const costs = columns.map((j, i) => price(i, j));
        return costs.includes(undefined) ? [] : [{ columns, sum: costs[0] + costs[1] }];
      }).sort((a, b) => a.sum - b.sum);
      const noRepair = [[0],[1],[0,1]].some(rows => check(p, { ...obstruction, rows }).status === "accepted");
      expect(noRepair, `graph ${graph}`).toBe(possible.length === 0);
      if (!possible.length) continue;

      const { columns, sum } = possible[0];
      const v = [-3,-2,-1,0,1,2,3].map(x => [0,x]).find(v => {
        const u = columns.map((j, i) => price(i, j) - v[j]);
        return [0,1].every(i => [0,1].every(j => price(i, j) === undefined || u[i] + v[j] <= price(i, j)));
      });
      expect(v, `graph ${graph}`).toBeDefined();
      const cert = { ...plan, columns, row_potentials: columns.map((j, i) => String(price(i, j) - v[j])),
        column_potentials: v.map(String) };
      expect(check(p, cert)).toMatchObject({ status: "accepted", objective: String(sum) });
      for (const assignment of possible.filter(x => x.sum > sum)) {
        expect(check(p, { ...cert, columns: assignment.columns }).status).toBe("rejected");
      }
    }
  });

  it("can certify 64 maximum-price purchases with wider potentials than individual prices", () => {
    const size = 64;
    const cols = Array.from({ length: size }, (_, i) => i);
    const maxPrice = BigInt("9".repeat(128));
    // The triangular graph forces the diagonal, but free forward pairs constrain the dual.
    const p = { ...problem, size, existing_edges: cols.slice(0, -1).map(i => [i,i + 1]),
      allowed_additions: cols.map(i => [i,i,String(maxPrice)]) };
    const cert = { ...plan, columns: cols, row_potentials: cols.map(i => String(BigInt(i + 1) * maxPrice)),
      column_potentials: cols.map(i => String(-BigInt(i) * maxPrice)) };
    expect(cert.row_potentials.at(-1)).toHaveLength(130);
    expect(check(p, cert)).toMatchObject({ status: "accepted", objective: String(64n * maxPrice),
      lower_bound: String(64n * maxPrice) });
    const oversized = check(p, { ...cert, column_potentials: ["9".repeat(131), ...cert.column_potentials.slice(1)] });
    expect(oversized).toMatchObject({ status: "invalid", input: "certificate", error: "invalid_certificate_shape" });
  });

  it("preserves byte-faithful CLI receipts and distinct exit statuses", () => {
    const cli = fileURLToPath(new URL("./assignment-certificate.mjs", import.meta.url));
    const run = (file, input) => {
      const r = spawnSync(process.execPath, [cli, path("weighted_repair_problem"), file], {
        input, encoding: "utf8", timeout: 7000, windowsHide: true, shell: false,
      });
      if (r.error) throw r.error;
      return r;
    };
    const file = run(path("weighted_repair_certificate")), stdin = run("-", read("weighted_repair_certificate"));
    expect(file.status, file.stderr).toBe(0);
    expect(stdin.status, stdin.stderr).toBe(0);
    expect(file.stdout).toBe(stdin.stdout);
    expect(JSON.parse(file.stdout)).toEqual(checkAssignmentCertificate(read("weighted_repair_problem"),
      read("weighted_repair_certificate")));
    expect(run("-", JSON.stringify({ ...plan, columns: [1,0,2] })).status).toBe(1);
    expect(run("-", JSON.stringify({ ...plan, columns: [] })).status).toBe(2);
  });
});
