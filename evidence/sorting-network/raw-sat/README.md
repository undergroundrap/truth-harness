# Streaming and frame clauses for sorting-network SAT

On November 29, 2026, Truth Harness used the raw CaDiCaL proof to rule out every three-wire network of length at most two. The solver also generated a three-comparator network that sorts all eight binary inputs. This reproduces the published three-wire optimum. The accepted Lean theorem equates the literal 230-clause CNF with the model formula and derives the lower bound from CaDiCaL's 2,944-byte ASCII LRAT proof. Both kernels rechecked the proof independently. [Frozen cases](known-plan.json) · [Raw DIMACS](query.cnf) · [Raw LRAT](proof.lrat) · [Proof receipt](receipt.json) · [Published benchmark](https://bertdobbelaere.github.io/sorting_networks.html#N3L3D3)

Every slot allows all increasing-index comparator pairs and an identity step. A valid shorter network is padded with identities, and its wire values provide a satisfying assignment for every tested input. Selector bits separate the legal comparator choices. Each comparator contributes gate clauses for its two output wires. A frame clause requires an unchanged value on any other wire. The Lean witnesses cover both the original full transition formula and the new frame formula. Neither unrestricted search fixes a prefix or uses symmetry pruning. [Full trace model](../../../docs/examples/lean-sorting-network/TraceCNF.lean) · [Frame model](../../../docs/examples/lean-sorting-network/SparseCNF.lean)

The changed-formula control flips one initial-state unit and keeps the solver proof unchanged. Kernel reduction rejects the exact-formula equality before any lower-bound receipt can be produced. [Control definition](controls.json)

The receipt was regenerated after the frame satisfiability theorem exposed its comparator choices for [verified normalization](../normalized-sat/README.md). The DIMACS and LRAT bytes are identical to the original release. [Original and refreshed measurements](metrics.json)

## Unrestricted search measurements

A monolithic JavaScript encoder failed at the heap limit on the 14-wire query. The streamed version emits the same DIMACS bytes in batches. It reached round 16 before the solver hit its per-round timeout. The frame encoding completed the 24-round budget and lowered peak memory from 460 MB to 219 MB. These measurements include the solver and the encoding process. Neither version decided the unrestricted 14-wire target. The nine-wire experiments likewise left their SAT searches unresolved, and the separate Isabelle-extracted replay establishes the published optimum. [Frozen unrestricted budget](global-plan.json) · [Frozen comparison](sparse-plan.json) · [Results](scored.json) · [Earlier replay](../full-nine/README.md)

| Query | Encoding | Rounds | Added witnesses | Last solver formula clauses | Peak bytes | Result |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 9 wires, at most 24 | Full streamed | 24 | 24 | 407,791 | 122,142,720 | Round budget |
| 9 wires, at most 24 | Frames | 24 | 24 | 134,911 | 71,696,384 | Round budget |
| 14 wires, at most 50 | Full streamed | 16 | 15 | 2,068,955 | 460,320,768 | Per-round timeout |
| 14 wires, at most 50 | Frames | 24 | 24 | 692,971 | 218,603,520 | Round budget |

## Offline replay

Build the two [sorting proof images](../README.md#reproduce-offline) from this checkout. Recheck the bound and its control in the usual isolated proof lane.

```powershell
$p = '.truth-harness/sorting-raw-three'
./evidence/sorting-network/replay-proof.ps1 -Case sat-three -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case sat-three -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case sat-wrong-formula -Directory '.truth-harness/sorting-raw-control'
```

For an independent solver run, build the local image that joins Node and pinned CaDiCaL. Use new output directories when comparing runs.

```powershell
docker build --network none --file evidence/sorting-network/raw-sat/Dockerfile -t truth-harness:sorting-solver .
$out = (New-Item -ItemType Directory -Path '.truth-harness/sorting-solver-replay').FullName
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 --mount "type=bind,src=$out,dst=/evidence" --entrypoint node truth-harness:sorting-solver evidence/sorting-network/raw-sat/replay.mjs --search three frame /evidence
```

Use `three-upper`, `nine`, or `fourteen` for the other frozen queries and `full` for the full transition encoding. [Proof limits and recorded failure](metrics.json)
