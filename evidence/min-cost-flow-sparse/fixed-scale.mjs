import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseBFlowProblem, prepareBFlowProof } from "../../tools/min-cost-flow-proof.mjs";

const hash = raw => createHash("sha256").update(raw).digest("hex");
const int = n => BigInt(n) < 0n ? `(${n})` : String(n);
const list = items => `[${items.join(", ")}]`;

export function fixedLoopProof(parent, stress, modelPath = new URL("../../docs/examples/lean-min-cost-flow/FixedLoops.lean", import.meta.url)) {
  const base = prepareBFlowProof(parent.raw, JSON.stringify(parent.certificate));
  const baseGraph = parseBFlowProblem(parent.raw);
  const graph = parseBFlowProblem(stress.raw);
  assert.deepEqual(graph.vertices, baseGraph.vertices);
  assert.deepEqual(graph.balances, baseGraph.balances);
  assert.deepEqual(graph.arcs.slice(0, baseGraph.arcs.length), baseGraph.arcs);
  const loops = graph.arcs.slice(baseGraph.arcs.length);
  assert.ok(loops.length);
  const chunks = [];
  for (let i = 0; i < loops.length; i += 16) chunks.push(loops.slice(i, i + 16));
  const model = readFileSync(modelPath, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const names = chunks.map((_, i) => i);
  const scope = "fun arc => decide (arc.source = arc.target ∧ arc.lower = arc.upper)";
  const declarations = [
    ...chunks.map((arcs, i) => "def fixedChunk" + i + " : List BFlowArc := " +
      list(arcs.map(arc => "⟨" + [arc.source, arc.target, arc.lower, arc.upper, arc.cost].map(int).join(", ") + "⟩"))),
    "def fixedTail : List BFlowArc := " + names.map(i => "fixedChunk" + i).join(" ++ "),
    "def extendedArcs : List BFlowArc := publishedArcs ++ fixedTail",
    "def extendedValue : Int := " + int(stress.certificate.objective),
  ].join("\n");
  const checks = [
    ...chunks.flatMap((arcs, i) => [
      "private theorem fixedShape" + i + " : fixedChunk" + i + ".all (" + scope + ") = true := by decide +kernel",
      "private theorem fixedCharge" + i + " : bflowFixedCost fixedChunk" + i + " = " +
        int(arcs.reduce((sum, arc) => sum + arc.cost * arc.lower, 0n)) + " := by decide +kernel",
    ]),
    "private theorem fixedVerified : ∀ arc ∈ fixedTail, BFlowFixedLoop arc := by",
    "  intro arc found",
    "  change arc.source = arc.target ∧ arc.lower = arc.upper",
    "  have all : fixedTail.all (" + scope + ") = true := by",
    "    simp only [" + ["fixedTail", "List.all_append", "Bool.and_self", ...names.map(i => "fixedShape" + i)].join(", ") + "]",
    "  exact of_decide_eq_true (List.all_eq_true.mp all arc found)",
    "private theorem charged : publishedOptimum + bflowFixedCost fixedTail = extendedValue := by",
    "  simp only [bflowFixedCost, fixedTail, List.map_append, List.sum_append]",
    "  change publishedOptimum + (" + names.map(i => "bflowFixedCost fixedChunk" + i).join(" + ") + ") = extendedValue",
    "  rw [" + names.map(i => "fixedCharge" + i).join(", ") + "] <;> decide +kernel"
  ].join("\n");
  const theorem = "library_checker_bflow_optimum_with_fixed_loops";
  const statement = [
    "theorem " + theorem + " :",
    "    (∃ flow, BFlowFeasible extendedArcs publishedVertices publishedBalance flow ∧ bflowCost flow = extendedValue) ∧",
    "      (∀ flow, BFlowFeasible extendedArcs publishedVertices publishedBalance flow → extendedValue ≤ bflowCost flow) := by"
  ].join("\n") + "\n";
  const index = base.challenge_source.indexOf("theorem " + base.theorem + " :");
  assert.ok(index > 0);
  const common = "\n" + model + "\n\n" + declarations + "\n\n";
  const challenge_source = base.challenge_source.slice(0, index) + common + statement + "  sorry\n";
  const solution_source = base.solution_source + common + checks + "\n\n" + statement +
    "  have combined := bflow_append_fixed_loops_optimum publishedArcs fixedTail publishedVertices publishedBalance\n" +
    "    fixedVerified publishedOptimum " + base.theorem + "\n" +
    "  simpa only [extendedArcs, charged] using combined\n";
  return { status: "prepared", proof_checker_backed: false, query_sha256: stress.certificate.query_sha256,
    objective: stress.certificate.objective, theorem, reduced_arcs: baseGraph.arcs.length, fixed_loops: loops.length,
    challenge_source, solution_source, challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source) };
}
