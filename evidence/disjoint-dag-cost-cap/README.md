# Low-cost replay for a signed DAG

Negative Exit with Expensive Decoys has **51** disjoint path pairs and a unique optimum of **−10**. The full spectrum peaks at **40** terms and stops under a two-term budget. With a cutoff of **−10**, replay stays within that budget and certifies the same optimum. The cheapest valid first-label route pays **100** before a **−110** exit, so pruning original signed prefixes at the total-cost cutoff would discard it. [Frozen suite](suite.json) · [Replay output](scored.json)

```truth-harness
expect: exact-computed
compute 100 - 110
```

The 2026-11-29 freeze sets the graph, 24 decoys, caps, and expected results. Before running either method, the expected total was corrected from **50** to **51** by counting **26** first-label routes, **2** second-label routes, and one colliding pair. The exhaustive oracle checks all **52** unrestricted pairs. It agrees with both the complete spectrum and every tested prefix of it. [Independent oracle](../disjoint-dag-cost-spectrum/oracle.mjs)

The potentials shift every complete pair cost up by **130**, so the reduced cutoff is **120**. The capped independent spectrum contains **−20** and **−10** in original costs. The shared vertex removes the pair costing **−20**. Replaying at **−11** certifies that no pair meets that cutoff, yielding a lower bound of **−10**. At **−200**, the reduced cutoff is negative and the polynomial work count is zero. The cutoff **−8** admits two pairs and **2,000** covers all **51**. A mismatched cutoff, above-cutoff coefficient, and wrong query digest reject.

| Replay | Peak terms | Coefficient updates attempted | Reweighting arc checks | Certificate bytes |
| --- | ---: | ---: | ---: | ---: |
| Full spectrum | 40 | 172 | 0 | 1,239 |
| At most −10 | 2 | 100 | 110 | 277 |

Fifty of the capped coefficient updates are pruned by cost. The table reports operation counts and space measured in terms. Wall-clock timing remains unmeasured. Both kernels check telescoping and finite-convolution truncation. The replay engine separately checks the serialized graph and exact coefficient arrays. Constructing explicit optimal paths from a counted coefficient remains open. [Potential proof](kernel-potential-receipt.json) · [Truncation proof](kernel-cap-convolution-receipt.json)

```powershell
docker build --target dev -t truth-harness:disjoint-dag-cost-cap .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:disjoint-dag-cost-cap node evidence/disjoint-dag-cost-cap/replay.mjs
```

Use the [Lean proof lane](../../docs/LEAN_PROOF_LANE.md) to replay the two formal statements.

```powershell
$dag = 'docs/examples/lean-disjoint-dag-spectrum'
foreach ($theorem in @('dag_potential_telescopes', 'dag_cost_cap_convolution')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$dag/Challenge.lean" -Solution "$dag/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$dag/Challenge.lean" -Theorem $theorem -Packet $packet
}
```
