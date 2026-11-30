# Exact coordinate replay for G449

The two coordinate proofs bind the original K21 file to a labeled coefficient list and verify precisely which labeled pairs are unit distances in the coefficient model. The independent integer-arithmetic replay reconstructs the same graph. These proofs use the author's pinned 449 coordinate rows and denominator 49. [G449 input and exact replay](README.md) · [Author paper](https://arxiv.org/abs/2611.28518)

## Read the original coordinate file

The K21 parser checks the header, signed decimal coefficients, declared row count, and colors in the five-color palette. Twelve ranges preserve all **18,096 bytes** of the pinned input. The theorem binds the decoded vectors and labels to the geometry proof's `originalPoints` and the decoded colors to the pinned palette. It also verifies the label sequence from 0 to 448.

Both kernels accepted the combined proof in a **5,658,594-byte** export. Lean replay took 19.820 seconds and NanoDa took 10.160 seconds. Making the first coefficient `-76` instead of `-77` fails Lean reduction. The first implementation put all byte groups in one source file and reached the 60-second compilation limit. Separate modules for the byte groups fit the fixed gate. [Parser](../../../docs/examples/lean-graph-coloring/K21Input.lean) · [Read and replay receipts](coordinate-receipt.json) · [Compilation limit](coordinate-limit.json)

## Verify exactly the unit pairs

Put \(\zeta=\exp(i\pi/21)\). The input represents each point by twelve integer coefficients and the common denominator 49. The polynomial \(\Phi_{42}\) has degree twelve, and \(I(X)=(1-\Phi_{42}(X))/X\) represents the inverse of \(X\) at a root. For a difference polynomial \(D\), the unit-distance condition in this model is divisibility of \(D(X)D(I(X))-49^2\) by \(\Phi_{42}(X)\).

Every listed edge has one of **49** oriented differences in increasing vertex order. For each direction, the kernel checks a polynomial quotient and the edge list that uses it. To exclude missing edges, the proof reduces the unit condition modulo 100003, where 3304 is a root and its inverse is 24123. A valid polynomial identity must satisfy this modular test. The finite proof checks all **100,576** pairs in 31 ranges and finds exactly the **2,198** listed edges. The closing implication uses the range computations and the direction identities to prove both directions. [Algebra and finite check](../../../docs/examples/lean-graph-coloring/CyclotomicResidues.lean) · [Component and closing receipts](algebraic-geometry-receipt.json)

Both kernels accepted the 31 row ranges, 49 direction groups and a separate closing proof that uses those groups as premises. The closing export used **7,353,631 bytes** and replayed in 2.639 seconds in Lean and 1.603 seconds in NanoDa. Both joined attempts reached the 60-second limit in both kernels. Lean rejects altering the modular projection or giving an edge an invalid coordinate-block reference. [First joined replay limit](algebraic-geometry-limit.json)

The coefficient theorem uses the primitive-root polynomial model. A separate Lean compilation checks the distance and distinctness statements for its interpretation in the plane. The independent export of that bridge reaches the output limit. [Euclidean proof and limits](euclidean-proof.md) · [Streamed LSR checker](README.md#upstream-lsr-command)

## Offline replay

Use the same [pinned inputs and offline containers](README.md#offline-replay). Mount the exact coordinate file as `/inputs/G449.k21` and use fresh writable output directories. The dependencies for both checks are included in the generated sources.

```bash
node /source/evidence/graph-coloring/g449/residue-sources.mjs /inputs/G449.k21 /geometry-sources
node /source/evidence/graph-coloring/g449/coordinate-sources.mjs /inputs/G449.k21 /geometry-sources /coordinate-sources
```

Pass each directory to `replay-modules.ps1` with `-ControlKind kernel-reduction -MeasureCombined`. The second generator binds its coordinate theorem to the exact `Data.lean` emitted by the first.
