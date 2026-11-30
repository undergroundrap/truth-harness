# From exact coefficients to Euclidean distance

Lean compiles a bridge from the coefficient model to distance in the complex plane. For any positive integer denominator, its symbolic unit test is equivalent to Euclidean distance one. For twelve-coefficient vectors, equality of the represented points implies equality of the input vectors. A third statement transports the existing predicate on ordered, labeled point pairs to the Euclidean model. [Lean source](../../../docs/examples/lean-graph-coloring/CyclotomicEuclidean.lean) · [Finite G449 coefficient proof](coordinate-proof.md)

The bridge identifies the exact list `phi42` by expanding the sixth cyclotomic polynomial and using the cyclotomic factorization for 6 × 7. It uses the minimal polynomial of the primitive 42nd root for divisibility over the integers. In that model the inverse polynomial evaluates to the complex conjugate of the root. The norm identity gives the distance test. The degree bound below twelve gives injectivity on the input vectors.

Compilation completed in ten seconds under 1 GiB. The first fresh-archive replay timed out at 60 seconds with swap explicitly disabled. A second replay using the documented memory setting completed the theorem and axiom audit in 16 seconds with zero measured swap use. Lean's axiom audit lists `propext`, `Classical.choice`, and `Quot.sound` for both final declarations. The standard independent gate reached its **16 MiB** output limit on the metric theorem. A separate measurement stopped both the trusted statement export and the proof export at **64 MiB**. This record supplies Lean compilation evidence for the Euclidean bridge. Dual-kernel export admission remains open. [Source digests and resource measurements](euclidean-compile.json)

## Offline compile and axiom audit

Prepare the repository's [pinned Lean 4.36 and Mathlib image](../../../docs/examples/lean-weighted-automata-spectral/Dockerfile). Its Mathlib revision is `fc4f59e577feb1a4956671bc04ac18aaaf8cd842`. Build the following additional modules inside that image before the read-only replay.

```bash
lake build Mathlib.Algebra.Polynomial.CoeffList \
  Mathlib.RingTheory.Polynomial.Cyclotomic.Expand \
  Mathlib.Analysis.Complex.Basic Mathlib.Tactic.NormNum Mathlib.Tactic.Ring
```

For the proof itself, use a network-disabled, read-only container with 1 GiB, two CPUs, 64 PIDs, and a writable `/tmp` tmpfs. Mount `docs/examples/lean-graph-coloring` read-only at `/inputs` and run from the image's Mathlib project directory.

```bash
timeout --kill-after=5s 60s lake env sh -ec '
  export LEAN_PATH="/tmp:$LEAN_PATH"
  cp /inputs/CyclotomicResidues.lean /inputs/CyclotomicEuclidean.lean /tmp/
  cd /tmp
  lean -o CyclotomicResidues.olean CyclotomicResidues.lean
  printf "\n#print axioms TruthHarness.Cyclotomic.exact_euclidean_model\n#print axioms TruthHarness.Cyclotomic.exact_euclidean_edges\n" >> CyclotomicEuclidean.lean
  lean CyclotomicEuclidean.lean
'
```
