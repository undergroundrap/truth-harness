# Tighten three-route cutoff replay with commodity suffix costs

Three masked lanes cross five signed-cost stages before their only shared exit. The frozen graph has **67 vertices** and **114,791,256** independent route triples. Of these, **57,395,628** are vertex-disjoint. The optimum is **−8** with **32,768** optimal triples. The shared-potential and suffix-potential modes produce the same **393-byte** certificate at cutoff −8. [Frozen construction and expected counts](suite.json) · [Scored replay](scored.json)

Each stage has two zero-cost branches and a strictly more expensive decoy. One zero-cost branch incurs a positive charge before an equal negative charge. At the exit, only one label can use the shared vertex. The three savings are 8, 5, and 3. The route triple that takes all three savings costs −16 and collides. The optimum uses the saving of 8 and the two direct exits. There are two independent zero-cost choices at each of the 15 stages, giving \(2^{15}\) optimal triples. The analytic oracle multiplies the local stage cost histograms. The complete joint frontier independently reproduces the full spectra and all five cutoffs. [Analytic oracle](oracle.mjs) · [Joint frontier](../three-route-cutoff/oracle.py)

## Why the tighter cutoff is sound

For each commodity \(i\), compute the shortest permitted suffix cost \(d_i(v)\) to its own target in reverse topological order. At the target the empty suffix costs zero. At each earlier vertex the minima from its outgoing arcs are already final. A vertex without a permitted suffix cannot occur in a complete route of that commodity. Discard arcs to those vertices and return empty spectra when a source has no permitted suffix.

For every retained allowed arc \(u\to v\), the checked reduced cost \(w(u,v)+d_i(v)-d_i(u)\) is nonnegative. Telescoping shifts the complete tuple cost by \(-\sum_i d_i(s_i)\). The shifted ceiling is \(C-\sum_i d_i(s_i)\). At a source-anchored tuple prefix with original cost \(P\), the normalized guard is exactly \(P+\sum_i d_i(v_i)\le C\). Each legal suffix costs at least \(p(t_i)-p(v_i)\) for any checked shared potential \(p\). The new guard is therefore at least as restrictive for such prefixes. Fragment tables that start away from the sources have different potential offsets.

The first-event identity follows from weighted concatenation of legal route fragments. That identity applies when each label gives its own weights to the allowed arcs. The suffix mode changes only the internal weights and the cutoff. The output uses the original costs and preserves the original query digest. [Published first-event recurrence](https://arxiv.org/html/2611.02154v1#S4) · [Previously checked telescoping](../disjoint-dag-cost-cap/kernel-potential-receipt.json)

Lean and NanoDa check source-anchored guard equivalence and guard dominance from typed suffix witnesses and shared reduced-cost inequalities. The executable reverse-topological distance calculation and graph encoding have exact replay and independent comparisons. [Guard equivalence](kernel-guard-equivalence-receipt.json) · [Guard dominance](kernel-guard-dominance-receipt.json)

## Measured work at cutoff −8

| Method | Coefficient updates | Peak stored states | Peak stored coefficients | Maximum row support | Certificate bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shared-potential first event | 56,348 | 157 | 1,427 | 46 | 393 |
| Suffix-potential first event | 232 | 127 | 133 | 4 | 393 |
| Complete joint frontier | 325 | 8 | 8 | 1 | 393 |

The first-event modes each check 198 arcs in their potential passes. The frontier computes separate signed suffix minima and retains only pending joint keys. The table excludes transient products and the frontier row currently being processed. These counts measure work and retained storage on this graph. The frontier retains less memory. A four-term budget accepts the suffix replay and refuses shared-potential replay with the same certificate.

The cap −17 is below the independent floor, so suffix replay performs no coefficient updates. The cap −9 proves the lower bound −8. Lowering a decoy's cost from 9 to 8 makes it contribute exactly **16,384** additional independent tuples at cutoff −8, all in the simultaneous collision bucket. Removing both incoming arcs to the third destination yields empty spectra. [Controls and exact receipts](scored.json)

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-suffix .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-suffix node evidence/three-route-suffix-potentials/replay.mjs
```

Add `--potential suffix` before the query filename in the [three-route spectrum command](../three-route-cutoff/README.md#replay). The default shared mode preserves the earlier replay strategy. Either mode accepts the same capped certificate.

Use the [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) for the two formal statements.

```powershell
$example = 'docs/examples/lean-three-route-suffix'
foreach ($theorem in @('three_suffix_guard_equivalence', 'three_suffix_guard_dominates')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$example/Challenge.lean" -Solution "$example/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$example/Challenge.lean" -Theorem $theorem -Packet $packet
}
```

The suffix cutoff is reused to construct an explicit optimal triple. Reducing retained prefix rows remains open. [Monotone-cut extraction](../three-route-cut-witness/README.md)
