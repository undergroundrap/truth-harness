import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { parseBFlowProblem, prepareBFlowProof } from "./min-cost-flow-proof.mjs";

const graph = "2 3\n1\n-1\n0 1 -9 10 -4\n0 1 1 1 2\n1 0 0 2 9007199254740997\n";
const digest = raw => createHash("sha256").update(raw).digest("hex");
const certificate = { query_sha256: digest(graph), objective: "2", flows: ["0", "1", "0"], potentials: ["0", "0"] };

it("preserves a cyclic multigraph, signed bounds and exact integer coefficients in the original statement", () => {
  const { arcs, balances } = parseBFlowProblem(graph);
  expect(balances).toEqual([1n, -1n]);
  expect(arcs[0].lower).toBe(-9n);
  expect(arcs[1]).toEqual({ source: 0, target: 1, lower: 1n, upper: 1n, cost: 2n });
  expect(arcs[2].cost).toBe(9007199254740997n);
  const result = prepareBFlowProof(graph, JSON.stringify(certificate));
  expect(result.status).toBe("prepared");
  expect(result.proof_checker_backed).toBe(false);
  expect(result.challenge_source).toContain("⟨1, 0, 0, 2, 9007199254740997⟩");
  const changed = prepareBFlowProof(graph, JSON.stringify({ ...certificate, potentials: ["-1", "0"] }));
  expect(changed.challenge_sha256).toBe(result.challenge_sha256);
  expect(changed.solution_sha256).not.toBe(result.solution_sha256);
});

it("rejects invalid arcs, wrong certificate dimensions, duplicate fields and a byte-mismatched query", () => {
  expect(() => parseBFlowProblem(graph.replace("1 0 0 2", "2 0 0 2"))).toThrow("Invalid flow arc");
  expect(() => parseBFlowProblem(graph.replace("1 1 2", "2 1 2"))).toThrow("Invalid flow arc");
  expect(() => prepareBFlowProof(graph, JSON.stringify({ ...certificate, flows: ["1"] }))).toThrow("Invalid flow certificate");
  expect(() => prepareBFlowProof(graph, JSON.stringify(certificate).replace('"objective":', '"objective":"1","objective":'))).toThrow("Duplicate JSON");
  expect(() => prepareBFlowProof(graph + "\n", JSON.stringify(certificate))).toThrow("input digest");
});

it("prepares a zero-arc problem without adding an arc", () => {
  const raw = "1 0\n0\n";
  const result = prepareBFlowProof(raw, JSON.stringify({ query_sha256: digest(raw), objective: "0", flows: [], potentials: ["0"] }));
  expect(result.challenge_source).toContain("def edgeChunk0 : List BFlowArc := []");
  expect(result.solution_source).toContain("def flowChunk0 : BFlow := edgeChunk0.zip []");
});

it("binds cut proofs to the same graph and rejects duplicate or out-of-range vertices", () => {
  const raw = "2 1\n2\n-2\n0 1 0 1 55\n";
  const cut = { query_sha256: digest(raw), cut: [0], direction: "upper" };
  const upper = prepareBFlowProof(raw, JSON.stringify(cut));
  const lower = prepareBFlowProof(raw, JSON.stringify({ ...cut, cut: [1], direction: "lower" }));
  expect(upper.claim).toBe("infeasible");
  expect(upper.proof_checker_backed).toBe(false);
  expect(lower.challenge_sha256).toBe(upper.challenge_sha256);
  expect(upper.cut_gap).toBe("1");
  expect(lower.cut_gap).toBe(upper.cut_gap);
  expect(() => prepareBFlowProof(raw, JSON.stringify({ ...cut, cut: [0, 0] }))).toThrow("Invalid flow cut");
  expect(() => prepareBFlowProof(raw, JSON.stringify({ ...cut, cut: [2] }))).toThrow("Invalid flow cut");
});

it("binds signed canonical bytes and rejects a whitespace variant in exact binding mode", () => {
  const result = prepareBFlowProof(graph, JSON.stringify(certificate), { bindInput: true });
  expect(result.theorem).toBe("library_checker_bflow_optimum_on_original_input");
  expect(result.canonical_input_bound).toBe(true);
  expect(result.challenge_source).toContain("bflowWireText publishedVertices publishedArcs publishedBalances = publishedWire");
  const variant = graph.replace("2 3", "2  3");
  const cert = JSON.stringify({ ...certificate, query_sha256: digest(variant) });
  expect(prepareBFlowProof(variant, cert).status).toBe("prepared");
  expect(() => prepareBFlowProof(variant, cert, { bindInput: true })).toThrow("canonical decimal rows");
});

it("prepares checked sparse updates and price lookups without changing the ordinary proof path", () => {
  const proposal = JSON.stringify(certificate);
  const ordinary = prepareBFlowProof(graph, proposal);
  const sparse = prepareBFlowProof(graph, proposal, { sparseBalances: true, bindInput: true });
  expect(sparse.balance_check).toBe("checked-arc-updates");
  expect(sparse.checked_price_cache).toBe(true);
  expect(sparse.canonical_input_bound).toBe(true);
  expect(sparse.query_sha256).toBe(ordinary.query_sha256);
  expect(sparse.solution_source).toContain("bflow_net_vector_sound winner");
  expect(sparse.solution_source).toContain("bflow_lookup_floor prices cachedPrice");
  expect(ordinary.solution_source).not.toContain("bflow_lookup_floor");
});
