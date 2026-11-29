import { createHash } from "node:crypto";

export const hash = raw => createHash("sha256").update(raw).digest("hex");
const terms = terms => terms.length ? terms.join(" + ") : "0";

export function proofSources(problem, candidate, witness = candidate.flow) {
  const { arcs, balances } = problem;
  const theorem = "published_flow_optimum";
  const names = arcs.map((_, i) => `x${i}`);
  const params = names.join(" ");
  const int = n => BigInt(n) < 0n ? `(${n})` : String(n);
  const cost = terms(arcs.map((arc, i) => `${int(arc[4])} * ${names[i]}`));
  const conditions = [
    ...arcs.flatMap((arc, i) => [`${int(arc[2])} ≤ ${names[i]}`, `${names[i]} ≤ ${int(arc[3])}`]),
    ...balances.map((balance, v) => `(${terms(names.filter((_, i) => arcs[i][0] === v))}) - ` +
      `(${terms(names.filter((_, i) => arcs[i][1] === v))}) = ${int(balance)}`)
  ];
  const target = int(candidate.objective);
  const statement = [
    "import Std",
    "",
    "def publishedFeasible (" + params + " : Int) : Prop :=",
    "  " + conditions.join(" ∧\n  "),
    "",
    "def publishedCost (" + params + " : Int) : Int :=",
    "  " + cost,
    "",
    "theorem " + theorem + " :",
    `    (∃ ${params} : Int, publishedFeasible ${params} ∧ publishedCost ${params} = ${target}) ∧`,
    `    (∀ ${params} : Int, publishedFeasible ${params} → ${target} ≤ publishedCost ${params}) := by`,
  ].join("\n") + "\n";
  const challenge_source = statement + "  sorry\n";
  const solution_source = statement + [
    "  constructor",
    "  · exact ⟨" + witness.map(int).join(", ") + ", by unfold publishedFeasible; decide +kernel, by decide +kernel⟩",
    "  · intro " + params + " feasible",
    "    unfold publishedFeasible at feasible",
    "    unfold publishedCost",
    "    omega",
  ].join("\n") + "\n";
  return { theorem, challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source),
    challenge_source, solution_source };
}

export function smtSource(problem, upper) {
  const { arcs, balances } = problem;
  const names = arcs.map((_, i) => `x${i}`);
  const int = n => BigInt(n) < 0n ? `(- ${-BigInt(n)})` : String(n);
  const sum = parts => parts.length === 0 ? "0" : parts.length === 1 ? parts[0] : `(+ ${parts.join(" ")})`;
  const cost = sum(arcs.map((arc, i) => `(* ${int(arc[4])} ${names[i]})`));
  return [
    "(set-logic QF_LIA)",
    "(set-option :produce-models true)",
    ...names.map(name => `(declare-fun ${name} () Int)`),
    ...arcs.map((arc, i) => `(assert (and (<= ${int(arc[2])} ${names[i]}) (<= ${names[i]} ${int(arc[3])})))`),
    ...balances.map((value, vertex) => `(assert (= ${sum(names.flatMap((name, i) => {
      const direction = Number(arcs[i][0] === vertex) - Number(arcs[i][1] === vertex);
      return direction === 0 ? [] : [direction === 1 ? name : `(- ${name})`];
    }))} ${int(value)}))`),
    `(define-fun cost () Int ${cost})`,
    ...(upper === undefined ? ["(minimize cost)", "(check-sat)", `(get-value (${names.join(" ")} cost))`] : [
      `(assert (< cost ${int(upper)}))`, "(check-sat)"
    ])
  ].join("\n") + "\n";
}
