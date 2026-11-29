# Repeat proper weighted word expressions

Truth Harness compiles a proper weighted series into a rational automaton for its star. A series is proper when its empty-word coefficient is exactly zero. The compiler checks this coefficient after evaluating the operand, so cancelling constants can establish properness.

| Frozen case | Result | Certificate |
| --- | --- | ---: |
| Weighted Star Denesting | The known denesting identity holds on all words. The representations use 5 and 9 states. | 899 bytes |
| Cancelled Constant Star | The two rational constants cancel. A two-row span verifies all-word equality. | 564 bytes |
| Reversed Star Chunk | Reversing the chunk exposes outputs **−2/15** and **0** on `ab`. | 372 bytes |

The independent Python oracle computes coefficients by splitting each word into nonempty segments. It checks 63 words per case. The replay also rejects the operand `1+a`, accepts the constant series produced by starring zero, and rejects a stale certificate. [Frozen assumptions and outcomes](suite.json) · [Exact score](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-star/replay.mjs
```

Lean and NanoDa replay the typed feedback construction against the sum over nonempty segmentations. The proof assumes a zero empty coefficient. The exact serialized expression cases use the JavaScript compiler and span checker. The formal theorem and instance replay cover those two scopes separately. [Kernel receipt](kernel-star-receipt.json) · [Proof replay setup](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#repeat-proper-word-expressions)

The denesting identity is established rational-series algebra. The tally includes the in-house cancellation case once and treats its negative controls as evidence for the same capability. [Berstel and Reutenauer on noncommutative rational series](https://beckassets.blob.core.windows.net/product/readingsample/848885/9780521190220_excerpt_001.pdf)
