# Subset certificates for fixed sorting prefixes

Every comparator preserves inclusion between sets of binary words. If a retained set is contained in a larger set, a continuation that sorts the larger set must sort the retained set too. The checker follows the named subset witness after each possible comparator or identity. It checks the initial subset against the actual prefix and verifies that every terminal representative has a failing word. Already sorted words can be removed because all subsequent comparators fix them. [Lean model](../../../docs/examples/lean-sorting-network/SubsetReachability.lean) · [Frozen comparison](plan.json)

## A stronger fourteen-wire bound

Both Lean and NanoDa rule out every tail of at most eight comparators after the first 42 comparators of the published 51-comparator construction. The prior independently checked bound fixed the first 44 comparators. The new proof covers all oriented pairs in the free tail and uses 6,513 successor references. The unrestricted size-50 question remains open. [Receipt](forty-two/receipt.json) · [Earlier ranked bound](../ranked-suffixes/README.md)

| Case | Exact terminal states | Minimal subsets | After removing sorted words |
| --- | ---: | ---: | ---: |
| Five wires, no prefix | 580 | 4 | — |
| Fourteen wires, first 44 fixed | 321 | 22 | — |
| Fourteen wires, first 42 fixed | 2,183 | 111 | 13 |

On the 42-comparator prefix, the output-set proof and the initial subset proof hit the 60-second compile limit. Projecting sorted words reduced total stored words from 9,252 to 3,956. The projected proof compiled in 49.06 seconds, peaked at 378,482,688 bytes, exported 8,530,021 bytes, and independently replayed in 61.65 seconds across the replay stages. A missing successor reference makes the first closure test false and leaves no proof packet. [Measurements](metrics.json) · [Frozen mutation](control.json)

The same model verifies the full five-wire lower bound through a second form of certificate. The two proofs support one published five-wire optimum in the coverage tally. [Subset proof receipt](five/receipt.json) · [Rank proof and construction](../output-sets/README.md)

## Offline replay

Build the [sorting app and proof images](../README.md#reproduce-offline) from the current checkout. The score regenerates the subset tables and verifies their proof-source hashes.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/subset-bounds/replay.mjs
$p = '.truth-harness/sorting-subset-42'
./evidence/sorting-network/replay-proof.ps1 -Case subset-forty-two -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case subset-forty-two -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case subset-five -Directory '.truth-harness/sorting-subset-five'
./evidence/sorting-network/replay-proof.ps1 -Case subset-bad-ref -Directory '.truth-harness/sorting-subset-bad-ref'
```