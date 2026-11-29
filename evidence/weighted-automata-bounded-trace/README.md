# Certify stronger trace bounds for bounded rational series

A negative signed transition trace excludes a nonnegative realization of the same size. A uniformly bounded output limits how much each extra state can add to that trace. Truth Harness checks a stronger bound using a full-rank signed realization, an exact shifted Hankel trace, and an equivalent nonnegative upper witness whose transition rows sum to at most one.

| Frozen case | Signed trace of the third power | Previous interval | New result | Certificate |
| --- | ---: | ---: | --- | ---: |
| Six-Phase Bounded | −2 | [5, 6] | [6, 6] | 1,386 bytes |
| Decaying Six-Phase Plus Tail | −311/256 | [6, 7] | [7, 7] | 2,216 bytes |
| Amplifying Six-Phase | −16 | [5, 6] | Bounded rule rejected | 1,390 bytes |

A separately frozen two-letter holdout has positive traces for each letter, each square, and `ab`. The composed word `ababab` has trace **−127/64** and closes **[6, 7]** at **7**. It uses a 2,224-byte certificate. An independent oracle computes the traces on the constant plus signed opposite-phase basis. [Multiletter holdout](multiletter-holdout.json)

The six-phase continuation is already in the catalog. The decaying case adds one original solved instance. Its independent oracle computes an exact recurrence, checks a nonsingular Hankel minor, and computes the trace of the companion power. The bounded replay uses 454 and 1,042 rational operations for the two accepted cases. The corresponding previous bounds used 418 and 993. [Frozen inputs and expected outcomes](suite.json) · [Scores and certificates](scored.json)

## Soundness argument

1. The upper witness is nonnegative and its transition matrices are substochastic. Its all-word series is bounded by the sum of the initial row times the maximum final entry. The exact span replay transfers that output bound to any equivalent candidate.
2. In any nonnegative candidate, keep only states reachable with positive weight from the start and able to reach the final output with positive weight. This preserves every coefficient. Fix a shift word `s` and let `C` be its transition matrix on the surviving states. For states `i,j`, choose a prefix reaching (i) and a suffix leaving (j), with respective positive weights `u_i,v_j`. Each coefficient of the prefix, `s^k`, and suffix sandwiches `$u_i(C^k)_{ij}v_j# Certify stronger trace bounds for bounded rational series

A negative signed transition trace excludes a nonnegative realization of the same size. A uniformly bounded output limits how much each extra state can add to that trace. Truth Harness checks a stronger bound using a full-rank signed realization, an exact shifted Hankel trace, and an equivalent nonnegative upper witness whose transition rows sum to at most one.

| Frozen case | Signed trace of the third power | Previous interval | New result | Certificate |
| --- | ---: | ---: | --- | ---: |
| Six-Phase Bounded | −2 | [5, 6] | [6, 6] | 1,386 bytes |
| Decaying Six-Phase Plus Tail | −311/256 | [6, 7] | [7, 7] | 2,216 bytes |
| Amplifying Six-Phase | −16 | [5, 6] | Bounded rule rejected | 1,390 bytes |

The six-phase continuation is already in the catalog. The decaying case adds one original solved instance. Its independent oracle computes an exact recurrence, checks a nonsingular Hankel minor, and computes the trace of the companion power. The bounded replay uses 454 and 1,042 rational operations for the two accepted cases. The corresponding previous bounds used 418 and 993. [Frozen inputs and expected outcomes](suite.json) · [Scores and certificates](scored.json)

## Soundness argument

1. The upper witness is nonnegative and its transition matrices are substochastic. Its all-word series is bounded by the sum of the initial row times the maximum final entry. The exact span replay transfers that output bound to any equivalent candidate.
2. In any nonnegative candidate, keep only states reachable with positive weight from the start and able to reach the final output with positive weight. This preserves every coefficient. Fix a shift word `s` and let `C` be its transition matrix on the surviving states. For states `i,j`, choose a prefix reaching (i) and a suffix leaving (j), with respective positive weights `u_i,v_j`. Each coefficient of the prefix, `s^k`, and suffix  from above. Hence every entry of `C^k` is bounded uniformly in `k`. An eigenvector for an eigenvalue of modulus greater than one would contradict these entry bounds. All eigenvalues of `C` therefore have modulus at most one.
3. On the span of the surviving candidate’s reachable rows, map each reachable row after a word to the corresponding signed row. Equality on all suffixes makes this map well-defined because the certified signed Hankel minor gives full observability. The same minor gives reachability, so the map is onto and commutes with transitions. The signed shift is a quotient of the reachable invariant subspace. Bases adapted to the subspace and the quotient make the transition block triangular, so the signed eigenvalues occur in the candidate with multiplicity.
4. The trace of the candidate shift is nonnegative. If the signed trace `t` is negative, at least $\lceil -t\rceil$ extra eigenvalues are necessary because the real part of any extra eigenvalue is at most one. Removed states can only increase the size of the original candidate.

Both kernels check the matrix-entry sandwich in step 2 and the onto observation projection and transition map in step 3. The block-triangular spectral inclusion and spectral modulus steps remain mathematical justification for the exact checker. They have no kernel receipt. The trace-deficit mechanism in positive realization has established prior art. This checkpoint gives an ordered-word replay and a new in-house holdout. [Sandwich theorem receipt](kernel-sandwich-receipt.json) · [Observation projection receipt](kernel-projection-receipt.json) · [Benvenuti’s lower bound and its antecedent](https://iris.uniroma1.it/retrieve/handle/11573/1355765/1343828/Benvenuti_Preprint_Alower-bound_2020.pdf)

Pinned Mathlib now compiles the complete spectral argument. The independent export limit keeps the resulting chain at compile-only. Two larger exact replays close at eight and fourteen states. [Spectral follow-up](../weighted-automata-spectral-chain/README.md)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-bounded-trace/replay.mjs
```
