# First-collision replay on signed DAGs

Signed Double Collision DAG has **eight** unrestricted path pairs and **six** vertex-disjoint pairs. The disjoint cost spectrum is **−2, 1, 2, 5** with multiplicities **1, 1, 2, 2**. One invalid pair collides twice and is charged only to its first collision. At cost **−2**, the checker subtracts one colliding pair and retains the other, establishing the optimum and its multiplicity. [Frozen suite](suite.json) · [Exact score and certificates](scored.json)

```truth-harness
expect: exact-computed
compute 8 - 1 - 1
```

The 2026-11-29 freeze includes a stationary route that occupies its terminal and makes the cheapest unrestricted partner infeasible. The valid partner costs **1**. The equal-cost pairing control has one valid pair at cost **5** under each pairing. The determinant of the unrestricted path matrix vanishes because the two contributions have opposite signs. The fixed-pair checker retains the specified positive count. [Gessel and Viennot on path determinants](https://www.sciencedirect.com/science/article/pii/0001870885901215)

The independent oracle enumerates individual paths and their Cartesian product on these small graphs. It checks the full coefficient counts, including the first collision of each invalid pair. The replay engine uses path polynomials and does not enumerate route pairs. In the first case it performs **56** coefficient updates and emits a **334-byte** certificate. These counters describe different operations. The controls also confirm the empty disjoint spectrum when all pairs collide, exact exponents above the safe JavaScript-number range, and a limited result with a one-term budget. Wrong digests, false counts, omitted collision buckets, backward edges, and duplicate edges are rejected.

Lean and NanoDa replay four finite identities used by the method. Their statements concern typed path lists and signed coefficients. The serialized graph and executable recurrence are checked by exact replay and the independent oracle. Narrowing the computation to low costs when the full support exceeds the budget remains open. [Classification](kernel-classification-receipt.json) · [Prefix gluing](kernel-glue-receipt.json) · [Coefficient partition](kernel-partition-receipt.json) · [Cost convolution](kernel-convolution-receipt.json)

```powershell
docker build --target dev -t truth-harness:disjoint-dag-cost-spectrum .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:disjoint-dag-cost-spectrum node evidence/disjoint-dag-cost-spectrum/replay.mjs
```

Run the formal checks with the [Lean proof lane image](../../docs/LEAN_PROOF_LANE.md).

```powershell
$dag = 'docs/examples/lean-disjoint-dag-spectrum'
foreach ($theorem in @('dag_first_collision_classification', 'dag_first_collision_glue', 'dag_collision_coefficient_partition', 'dag_cost_count_convolution')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$dag/Challenge.lean" -Solution "$dag/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$dag/Challenge.lean" -Theorem $theorem -Packet $packet
}
```
