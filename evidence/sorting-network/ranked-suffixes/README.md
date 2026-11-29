# Ranked-state bounds for a fixed 14-wire prefix

The earlier dual-kernel proof fixed the first 47 comparators of the published 51-comparator construction. This experiment lengthens the free tail. Lean and NanoDa rule out a completion of length at most four after fixing 46 comparators, and of length at most six after fixing 44 comparators. Every legal oriented pair is allowed in the free tail. The global 50-comparator question remains open. [Frozen cases](frozen.json) · [Replay record](scored.json)

The ranked certificate assigns each joint binary state a lower bound on its remaining distance to sorted outputs. A positive bound requires an unsorted sample. Each comparator that changes the state can reduce its bound by at most one. The index checks the actual tuple before accepting a bound. Following any short comparator sequence therefore leaves a positive bound, which prevents that sequence from sorting every sample. Sorting all natural inputs would sort every binary sample. [Soundness proof](../../../docs/examples/lean-sorting-network/RankedTrace.lean)

| Fixed prefix | Free slots | Samples | Reachable rows | Lean compile peak bytes | Replay |
| --- | ---: | ---: | ---: | ---: | --- |
| 46 | 4 | 5 | 46 | 234,651,648 | Terminal RUP and both kernels in 10.43 s |
| 44 | 6 | 7 | 424 | 227,610,624 | Ranked certificate and both kernels in 24.01 s |
| 42 | 8 | 9 | 3,680 | 799,227,904 | Ranked compile hit the 60 s limit |

The compact layer checker also timed out on prefix 44 under the same compile limit, peaking at 678,199,296 bytes. Raising only the ranked root from 7 to 8 would exclude the published 51-comparator completion. Lean rejected the changed local rank check and admission produced no packet. [Measurements](metrics.json) · [Frozen mutation](control.json)

## Reuse trial

With the same budgets, four saved counterexamples reduced the number of rounds in all six paired trials. The work reduction depended on the prefix. For prefix 46 with at most 50 total comparators, transitions fell from 5,697 to 4,996. For prefixes 44 and 42, fewer rounds used slightly more transitions. Both arms ran out of transition budget at prefixes 40 and 38. Each proposed completion was independently checked on all binary inputs. [Paired runs and replay](scored.json) · [Witness-selection plan](witness-plan.json)

## Offline replay

Use the [app and proof image build commands](../README.md#reproduce-offline) with the current checkout. The evidence replay recomputes the paired trials, witness selection and source digests. The proof commands run the independent kernels.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/ranked-suffixes/replay.mjs
$p = '.truth-harness/sorting-ranked-44'
./evidence/sorting-network/replay-proof.ps1 -Case ranked-44 -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case ranked-44 -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case ranked-46 -Directory '.truth-harness/sorting-ranked-46'
./evidence/sorting-network/replay-proof.ps1 -Case ranked-raised -Directory '.truth-harness/sorting-ranked-raised'
```

The source generator also accepts `--sources compact-44` and `--sources ranked-42`. To reproduce a compile measurement, save the generated solution and run `timeout -k 5s 60s lean -j 2 /inputs/Solution.lean` in the same offline proof image with that solution mounted read-only.