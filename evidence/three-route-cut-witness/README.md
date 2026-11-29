# Recover a signed optimal triple through monotone cuts

The frozen **57-vertex** DAG has three shared gate vertices separating its private signed stages. It admits **3,188,646** feasible route triples. The two optimal gate assignments are \((0,1,2)\) and \((1,0,2)\), and each extends to 4,096 optimal triples at cost **−8**. Fixing route 0 to gate 0 leaves 4,096 optimal triples. Fixing route 1 to gate 0 also leaves 4,096. Fixing both leaves zero. [Frozen graph construction and expectations](suite.json) · [Exact spectra, witnesses, and controls](scored.json)

The exact count is the product of the local stage cost histograms and the enumeration of 27 possible gate assignments. A separate complete joint frontier independently checks every coefficient. The witness commands recover a concrete feasible triple from a replayed optimal spectrum and check it against the original graph. [Analytic oracle](oracle.mjs) · [Joint frontier](../three-route-cutoff/oracle.py)

## Keep crossing choices compatible

For a threshold in a topological order, a route whose terminals straddle that threshold has exactly one crossing arc. A route staying on one side has zero. Consider two groups of remaining crossing arcs for one active commodity. They partition all still-feasible triples by that commodity's crossing. To test one group, clear that commodity's bit from the other group's arcs and replay the exact cutoff. A positive count lets the search keep the tested group. An exact empty count lets it keep the complementary group. All later probes retain earlier decisions, so the search keeps a common witness as it reduces the choices. Other commodities retain their bits on shared arcs.

The starting certificate proves the original optimum. Every successful restriction retains a triple at that cost. The cut search processes thresholds in median order, keeping one supported crossing per active label. On the remaining graph the source determines each path in order. A separate replay verifies all endpoints, arc masks, vertex disjointness, original signed cost, and query digest before accepting a witness. A resource refusal keeps the checked lower bound and leaves witness recovery open. [Published monotone-cut factorization and correlated extraction](https://arxiv.org/html/2611.02154v1#S3)

Lean and NanoDa check the exact crossing count of a strictly forward walk and the cardinality partition for the two choices. The serialized graph, probe decisions, and resulting witness have exact replay. [Crossing theorem](kernel-crossing-receipt.json) · [Choice partition](kernel-partition-receipt.json)

| Extraction | Exact probes | Probe coefficient updates | Arcs in witness | Witness bytes |
| --- | ---: | ---: | ---: | ---: |
| Monotone cuts | 43 | 2,084 | 30 | 260 |
| Grouped deletion | 133 | 3,476 | 30 | 260 |

Both methods use the same suffix-potential cutoff checker for their probes. The counts exclude the common initial spectrum replay. The cut search examines 2,828 currently allowed arc choices while collecting crossing groups and makes six deductions from empty tested groups. The methods select different optimal gate assignments. These measurements apply to this graph.

The controls reject a wrong ownership bit, a shared gate, a wrong cost, and a mismatched graph digest. Under a one-probe budget the method preserves the −8 lower bound and returns a resource refusal. A spectrum that excludes every tuple through −9 establishes a lower bound and gives no starting optimum for extraction. [Rejected controls](scored.json)

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-witness .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-witness node evidence/three-route-cut-witness/replay.mjs
```

The standalone command accepts the same query and optimal spectrum as the [three-route cutoff checker](../three-route-cutoff/README.md). Save the `witness` field from the search output and pass it to the independent checker.

```text
node tools/three-route-witness.mjs find query.json spectrum.json
node tools/three-route-witness.mjs check query.json witness.json
```

Use `--grouped` for ordinary grouped deletion and `--max-probes 512` to reproduce the comparison budget. The checker on its own establishes a feasible upper bound. The search combines it with the accepted lower bound from the spectrum.

Use the [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) for the two formal statements.

```powershell
$example = 'docs/examples/lean-three-route-cut-witness'
foreach ($theorem in @('monotone_cut_crossing_count', 'cut_choice_partition')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$example/Challenge.lean" -Solution "$example/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$example/Challenge.lean" -Theorem $theorem -Packet $packet
}
```

Both kernels now check this graph's exact query and witness bytes with a matching price lower bound. Formalizing the extraction algorithm itself and reducing probes remain open. [Concrete graph and witness proof](../three-route-kernel-bound/README.md)
