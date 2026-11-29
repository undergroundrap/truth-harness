# Kernel verification of published sorting constructions

On November 29, 2026, Lean and NanoDa accepted exact sorting statements for the frozen 9-, 10-, and 14-wire networks. A fresh published 16-wire network with 60 comparators also replayed. Each theorem says that the concrete sequence sorts every natural-number input. The frozen 3-wire network failed kernel reduction with an independently checked binary counterexample. [Recorded proofs](scored.json) · [Fresh published input](holdout.json)

The proof packs all binary inputs into one natural-number bit mask per wire. Bitwise AND and OR implement the lower and upper outputs of a comparator on all inputs at once. A theorem proves that projecting the bit at any input index gives the ordinary network execution on that binary word. The kernel checks inclusion of each earlier output mask in every later mask. The zero–one theorem then lifts Boolean sorting to natural-number sorting. [Packed proof and interface](../../../docs/examples/lean-sorting-network/PackedConstruction.lean)

| Wires | Comparators | Binary inputs represented | Export bytes | Independent replay (s) |
| --- | ---: | ---: | ---: | ---: |
| 9 | 25 | 512 | 7,445,888 | 7.60 |
| 10 | 29 | 1,024 | 7,449,074 | 7.90 |
| 14 | 51 | 16,384 | 7,471,719 | 7.55 |
| 16 | 60 | 65,536 | 7,478,634 | 8.11 |

The 16-wire holdout's export is 32,746 bytes larger than the 9-wire export in these runs. The existing executable verifier covers the same binary input set, and the independent kernel route checks the packed computation and its lifting theorem. These are upper-bound constructions. The [full 9-wire result](../full-nine/README.md) also has a separately checked matching lower bound. [Resource measurements](metrics.json)

## Offline replay

Use the [two proof images and build commands](../README.md#reproduce-offline) with the current checkout.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/packed-constructions/replay.mjs
$p = '.truth-harness/sorting-packed-16'
./evidence/sorting-network/replay-proof.ps1 -Case packed-sixteen -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case packed-sixteen -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case packed-broken -Directory '.truth-harness/sorting-packed-broken'
```

Use `packed-nine`, `packed-ten`, or `packed-fourteen` for the earlier published constructions. [Source construction tables](https://bertdobbelaere.github.io/sorting_networks.html)
