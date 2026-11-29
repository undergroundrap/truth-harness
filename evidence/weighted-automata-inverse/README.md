# Check rational reciprocals in word order

A rational word series `F` with nonzero empty coefficient `c` has inverse `c^-1 (1-F/c)*`. The expression compiler checks `c` exactly, constructs the proper series inside the star, and then uses the existing all-word verifier.

| Frozen case | Result | Certificate |
| --- | --- | ---: |
| Inverse Reverses Factor Order | `((2+a)(3+b))^-1` equals `(3+b)^-1 (2+a)^-1` on all words | 861 bytes |
| Incorrect Inverse Order | The wrong order gives values **0** and **1/36** on `ab` | 372 bytes |

The first case uses an 8-state and a 10-state representation and a three-row span. Compilation costs 111 exact scalar operations and replay costs 268. An independent Python oracle uses the coefficient recurrence for reciprocals and checks 63 words per case. Additional controls check both unit identities for `2+a`, normalize a geometric series, and reject a zero empty coefficient. The known inverse laws are regression evidence and add zero to the problem tally. [Frozen expressions and controls](suite.json) · [Exact replay scores](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-inverse/replay.mjs
```

Lean and NanoDa verify `F F^-1 = 1` and `F^-1 F = 1` for any typed model with nonzero empty coefficient. The left inverse follows from convolution associativity and applying the right-inverse construction a second time. Native reciprocal syntax still needs admission to the canonical expression bridge. [Kernel right-inverse receipt](kernel-inverse-receipt.json) · [Kernel left-inverse receipt](kernel-left-inverse-receipt.json) · [Proof assembly](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#check-reciprocals-of-word-expressions)
