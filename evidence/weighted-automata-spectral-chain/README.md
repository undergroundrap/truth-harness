# Check the spectral part of bounded trace-deficit lower bounds

Two frozen rational automata extend the earlier six-phase case. A signed clock represents each pair of opposite phases with one signed coordinate. A separate constant coordinate gives signed dimension **m + 1**. Shifting by **m** flips every signed coordinate, so the trace is **1 − m**. For a bounded equivalent nonnegative realization, each extra eigenvalue contributes at most one to the real trace. The exact checker closes the lower bounds at **8** and **14** states. [Frozen inputs](suite.json) · [Exact replay and independent oracle results](scored.json)

| Case | Signed rank | Shifted trace | Earlier bound | Bounded trace replay | Certificate bytes |
| --- | ---: | ---: | ---: | --- | ---: |
| Eight-phase spike | 5 | −3 | [6, 8] | [8, 8] | 1,907 |
| Fourteen-phase two-letter spike | 8 | −6 | [9, 14] | [14, 14] | 5,769 |
| Amplified two-letter control | 8 | −48 | [9, 14] | Substochastic condition fails | 5,834 |

The independent oracle computes a nonzero rational Hankel minor and uses the signed action on opposite phases to compute the trace. In the amplification control, the same letter repeatedly returns to the initial phase with a factor of two per step. Its sampled coefficients grow from **2** to **32,768** and **536,870,912**. A corrupted inverse rejects. Reordering `abbb` to `bbab` leaves the two commuting rotations' shift and trace unchanged. These are continuations of the earlier bounded-output case. The distinct tally stays at 56.

## Compiled mathematical chain

The pinned Mathlib source connects the checked Hankel inverse and all-word agreement to a surjective projection of the reachable row span. It proves characteristic polynomial divisibility with multiplicity for an invariant quotient. Positively reachable and coaccessible states in a bounded series give a uniform bound on every entry of the shift powers. Spectral mapping then bounds each complex root's modulus by one. Subtracting the reference root multiset bounds the missing trace by the number of extra states. A separate normalization theorem handles a positive per-shift growth rate. [Lean source](../../docs/examples/lean-weighted-automata-spectral/SpectralChain.lean) · [Benvenuti’s positive-realization trace bound](https://iris.uniroma1.it/handle/11573/1355765)

The source compiles offline in pinned Mathlib and reports `propext`, `Classical.choice`, and `Quot.sound` for the three main declarations. This is **compile-only** evidence for the stated mathematical chain. The independent admission probe refused the narrower spectral theorem at the existing **16 MiB** export limit. A separate streaming measurement counted **310,725,128 bytes** for the completed export. The proof gate keeps its existing limits, and dual-kernel admission for this chain remains open. The existing Lean and NanoDa receipts for the useful-state sandwich and observation projection remain available. [Compilation and export measurements](formal-check.json) · [Prior kernel evidence](../weighted-automata-bounded-trace/README.md#soundness-argument)

## Replay

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-spectral-chain/replay.mjs
```

Build the pinned proof image using the [Lean proof lane setup](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The separate Mathlib dependency build uses the locked upstream revision and its cache. The following compilation uses a 2 GiB offline diagnostic container. The output below it uses the existing 1 GiB proof-stage resource limit and only counts bytes.

```powershell
$m = 'docs/examples/lean-weighted-automata-spectral'
$mount = "type=bind,src=$((Resolve-Path $m).Path),dst=/inputs,readonly"
docker build -t truth-harness:spectral-mathlib $m
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --pids-limit 64 --memory 2g --memory-swap 2g --tmpfs /tmp:rw,nosuid,nodev,size=128m --mount $mount --entrypoint lake truth-harness:spectral-mathlib env lean /inputs/SpectralChain.lean
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --pids-limit 64 --memory 1g --memory-swap 1g --tmpfs /tmp:rw,nosuid,nodev,size=128m --mount $mount --entrypoint /bin/bash truth-harness:spectral-mathlib /inputs/measure-export.sh
```
