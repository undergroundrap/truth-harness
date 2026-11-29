import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseBFlowProblem } from "../../tools/min-cost-flow-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
export const frozen = JSON.parse(read("freeze.json")).cases;

export function input(spec) {
  const raw = read("upstream/" + spec.id + ".in");
  assert.equal(createHash("sha256").update(raw).digest("hex"), spec.sha256);
  return parseBFlowProblem(raw);
}

export function candidateSmt({ arcs, balances, vertices }, includeDual = true) {
  const x = arcs.map((_, i) => `x${i}`);
  const p = vertices.map(v => `p${v}`);
  const int = n => n < 0n ? `(- ${-n})` : String(n);
  const sum = parts => parts.length === 0 ? "0" : parts.length === 1 ? parts[0] : `(+ ${parts.join(" ")})`;
  return [
    "(set-logic QF_LIA)",
    "(set-option :produce-models true)",
    ...[...x, ...(includeDual ? p : [])].map(name => `(declare-fun ${name} () Int)`),
    ...(includeDual ? ["(assert (= p0 0))"] : []),
    ...vertices.map(v => `(assert (= ${sum(arcs.flatMap((a, i) => {
      if (a.source === a.target) return [];
      if (a.source === v) return [x[i]];
      if (a.target === v) return [`(- ${x[i]})`];
      return [];
    }))} ${int(balances[v])}))`),
    ...arcs.flatMap(({ source, target, lower, upper, cost }, i) => {
      const reduced = `(- (+ ${int(cost)} ${p[source]}) ${p[target]})`;
      return [
        `(assert (<= ${int(lower)} ${x[i]}))`,
        `(assert (<= ${x[i]} ${int(upper)}))`,
        ...(includeDual ? [
          `(assert (=> (> ${x[i]} ${int(lower)}) (<= ${reduced} 0)))`,
          `(assert (=> (< ${x[i]} ${int(upper)}) (>= ${reduced} 0)))`
        ] : [])
      ];
    }),
    `(define-fun cost () Int ${sum(arcs.map((a, i) => `(* ${int(a.cost)} ${x[i]})`))})`,
    "(check-sat)",
    `(get-value (${[...x, ...(includeDual ? p : []), "cost"].join(" ")}))`
  ].join("\n") + "\n";
}
