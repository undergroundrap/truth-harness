# Calibrate the shifted trace to a weighted growth rate

A nonnegative equivalent upper witness admits a growth certificate when a strictly positive vector `v` and a positive rational rate `g` satisfy `A[a] v ≤ g v` in every row for every letter `a`. This implies each output on a length-`k` word is at most `B g^k` for a fixed finite constant `B`.

The frozen half-rate six-phase series has a decaying tail. Its signed dimension is **5** and the third power has trace **−15/64**. The uniform unit certificate gives **[6, 7]** on the unskewed model. A diagonal change makes some raw row sums exceed one. The weighted certificate verifies a shift growth cap of **1/8** on that model, gives a trace deficit of **15/8** in units of the cap, and closes the interval at **7**. The certificate is **1,975 bytes**. Exact lower-bound work takes 1,018 scalar operations compared with 1,042 for the unit bound on the unskewed witness. The two checks also use independent equivalence replays. [Frozen model, potential and expected outcomes](suite.json) · [Receipts and work](scored.json)

The exact checker validates the vector and rate against the same upper witness whose signed equivalence it checks. In the trimmed candidate, the prefix and suffix weights now bound each entry of the shift powers after division by `g^(k · shift.length)`. The eigenvalues of the normalized shift have modulus at most one. If the signed trace is `t < 0`, at least `ceil(-t / g^shift.length)` further states are needed. [Bounded trace argument](../weighted-automata-bounded-trace/README.md)

The independent Python oracle checks all 49 entries of the diagonal conjugacy and the weighted row condition. Invalid vector length, a zero vector entry, an all-ones normalization on the skew model, an artificially small rate, and simultaneous bound modes reject. This case tests a new bound on a continuation of the decaying series. The tally counts the original problem once. [Hadjicostis’s trace bound](https://www.sciencedirect.com/science/article/pii/S0167691199000055)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-growth-trace/replay.mjs
```

Lean and NanoDa verify the typed weighted output-growth inequality and the useful-transition sandwich specialized to arbitrary prefix, middle, and suffix words. The eigenvalue bound and block-triangular inclusion have a documented mathematical argument and remain outside the kernel receipt. [Weighted output theorem](kernel-growth-receipt.json) · [Useful transition theorem](kernel-useful-receipt.json)

The spectral follow-up compiles the positive-growth normalization and the invariant quotient argument in pinned Mathlib. The export measurement is recorded as compile-only evidence. [Spectral and normalization sources](../weighted-automata-spectral-chain/README.md#compiled-mathematical-chain)
