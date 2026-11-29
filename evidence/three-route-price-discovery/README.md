# Discover vertex prices and check a pricing gap

Z3 proposed integer price hints for the original, edited, and 57-vertex masked graphs. Their independently checked bounds meet witness costs **−10**, **−11**, and **−8**. The original and holdout hints reproduce the earlier checked proof sources. The edited case uses price **7** at vertex 5 and independently replays in Lean and NanoDa. [Prior concrete proofs](../three-route-kernel-bound/README.md) · [Recorded solver proposals](scored.json) · [Edited proof receipt](edited-found-kernel-receipt.json)

The integer constraints set each source potential to zero, bound potential increases on every owned arc by its signed cost plus the arrival charge, and require the discounted total at the targets to equal the witness cost. The search includes only vertices with incoming arcs owned by at least two labels. A price paid by at most one label raises that label's minimum charged cost by at most the price itself. Its deduction therefore cancels any increase. Omitting these variables preserves every attainable lower-bound target.

The preparer recomputes shortest charged costs from the suggested prices and emits a proof only when the bounds meet. On a rerun, the solver can suggest a different valid price vector. The evidence checks both the live proposal and the specific saved hints that were admitted. The positive cases use two, two, and three price variables.

## A gap with a finite optimum

The frozen graph extends the earlier parity obstruction by giving each commodity a private fallback. The cheapest fallback adds one to the independent floor. The complete joint frontier, the first-event checker, and a 27-tuple exhaustive oracle agree on **13** feasible triples and **two** optima at **0**. Z3 reports unsatisfiable when asked for an integer price hint closing the interval **[−1, 0]**. [Frozen case and derivation](suite.json) · [Exact query](query.json) · [Optimal witness](witness.json)

Two equally weighted families of legal but intersecting routes each cost **−1**. The checker verifies each arc's commodity mask and every weighted arrival count. No vertex receives more weight than the total family weight of two. For any nonnegative price vector, the price bound is at most the discounted total of every relaxed family. Taking the weighted mean makes the excess arrival charge nonpositive, so the price bound is at most **−1**. This ceiling follows from the checked mixture independently of the solver search. The zero-price bound meets it. Duplicating the intersecting family exceeds average capacity and rejects. A wrong commodity and a stale graph binding also reject. [Mixture](mixture.json) · [Exact ceiling and rejections](scored.json)

The arithmetic theorem already replayed for cyclic routing accepts arbitrary finite weight, cost, price, and excess arrays. Its premises here come from the exact masked-route and average-arrival checks, with edge potentials telescoping along each individual path. Lean and NanoDa check the integer arithmetic statement. A common denominator extends the pricing argument to rational prices. [Reused arithmetic theorem and proof](../ring-price-ceiling/README.md) · [Typed edge-potential model](../../docs/examples/lean-three-route-wire/Model.lean)

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-prices .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-prices node evidence/three-route-price-discovery/replay.mjs
```

```text
node tools/three-route-price-discovery.mjs canonical-query.json canonical-witness.json
node tools/three-route-price-ceiling.mjs query.json mixture.json
```

For the new edited proof replay, use the [concrete proof commands](../three-route-kernel-bound/README.md#replay) with the earlier edited query and witness and this directory's [solver price hint](edited-found-prices.json). The follow-up proves the finite parity optimum by composing different price bounds over every crossing arc. [Complete cut proof](../three-route-cut-optimum/README.md)
