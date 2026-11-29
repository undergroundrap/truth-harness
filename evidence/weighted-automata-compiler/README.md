# Check the typed semantics of canonical word expressions

The frozen signed unary expression `(-2a/3)*` equals `1 + (-2a/3)(-2a/3)*`. The checker compiles 3 and 6 states and checks a three-row all-word span. Changing the leading weight on the right to **−1/2** gives outputs **−2/3** and **−1/2** on `a`. The independent Python oracle computes the original coefficients directly as powers for lengths 0 through 32 and checks the edited length-one coefficient. This known unfolding identity is a compiler check and adds zero to the problem tally. [Frozen input and mutation](suite.json) · [Exact replay receipt](scored.json)

The compositional theorem proves the evaluator and the finite rational automata agree for every word when compilation succeeds. Both kernels also accept a concrete statement that includes the exact canonical query bytes and proves equality of the two typed expressions. Exact replay independently verifies the serialized span and regenerates both proof sources byte for byte. [Compiler theorem receipt](kernel-compiler-receipt.json) · [Canonical input theorem receipt](kernel-wire-receipt.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-compiler/replay.mjs
$p = 'evidence/weighted-automata-compiler'
$packet = Join-Path ([IO.Path]::GetTempPath()) ('truth-expression-' + [guid]::NewGuid())
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem weighted_wire_expression_equivalent -Packet $packet
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Theorem weighted_wire_expression_equivalent -Packet $packet -Replay
```

For the generic theorem, assemble the base [automata sources](../../docs/examples/lean-weighted-automata-equivalence/) followed by the [Cauchy](../weighted-automata-cauchy/), [proper-star](../weighted-automata-star/), and [compiler](.) fragments. The repository proof regression script shows the exact assembly. The changed trusted challenge rejects the old proof at comparison. Exact replay also rejects stale, noncanonical, priced, nonbinary, and false-span packets. The canonical bridge handles unpriced binary syntax. Syntax outside that subset stays in the exact expression checker. [Rational-series reference](https://beckassets.blob.core.windows.net/product/readingsample/848885/9780521190220_excerpt_001.pdf)
