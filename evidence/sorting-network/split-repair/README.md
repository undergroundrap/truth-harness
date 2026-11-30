# Split repair of the 14-wire sorting network

We removed comparator 33 from the published [51-comparator network](https://bertdobbelaere.github.io/sorting_networks.html#N14L51D10). The resulting schedule fails on six binary words. The frozen search replaces exactly two comparators on each side of a specified cut. Each replacement changes the existing pair to one of the other 90 pairs. The position numbers refer to the schedule after the deletion. [Earlier exact counterexamples](../deep-neighborhood/beam-counterexamples.json) · [Local scope](plan.json) · [Wide scope](wide-plan.json)

The executable search computes the middle outputs of every left repair on twelve binary witnesses. For each right repair it checks which distinct middle words finish sorted. A trie visits only left branches that the right repair sorts on the sample. Every surviving pair goes through the 64 original witnesses, then 169 witnesses from the two-replacement search, then the adaptive bank. Any remaining schedule is checked against all 16,384 binary words. This covers the full Cartesian product within each named scope. The two scopes overlap.

| Editable positions on either side of the cut | Schedules covered | Pairs that pass the sample | All-input checks |
| --- | ---: | ---: | ---: |
| 18–33 and 34–49 | 944,784,000,000 | 683,951,821 | 2 |
| 0–24 and 25–49 | 5,904,900,000,000 | 4,029,499,296 | 31 |

The scopes jointly cover 6,684,346,800,000 distinct schedules after removing the overlap. The wide run takes 661.971 seconds and peaks at 251,453,440 bytes. Both scopes finish without a 50-comparator sorter. The unrestricted 14-wire existence question remains unresolved. This evidence is an exact executable search. [Local log](local.jsonl) · [Wide log](wide.jsonl) · [Scored search](scored.json)

## Witness reuse

The matched local trial adds twelve earlier counterexamples to the sample and covers the same repair schedules. The extra witnesses reduce the number of compatible pairs from 683,951,821 to 231,425,960. The trie processes more nodes, and both trials reach the same two all-input checks. Both reject those schedules. The witness-reuse run takes 44.728 seconds and peaks at 161,837,056 bytes. The matching 12-word run takes 81.088 seconds and peaks at 141,029,376 bytes. These times include container startup and compilation. [Frozen comparison](reuse-plan.json) · [24-word log](local-24.jsonl) · [Measurements](measurements.json)

Direct and split screening agree on each of 4,096 schedules in the frozen differential control. All fail the witness sample. The same comparison on already sorted inputs accepts all 4,096. The positive control checks the split join can recover all compatible pairs.

## Offline replay

Build the [pinned deep search image](../deep-neighborhood/README.md#offline-replay) once. Replay from the repository root. Each scope has a 900-second search limit, two CPUs, 1 GiB of memory, and 64 PIDs. The script compares the new results byte for byte.

```powershell
$p = (Resolve-Path evidence/sorting-network).Path
foreach ($scope in 'local', 'local-24', 'wide') {
  docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --tmpfs /tmp:rw,exec,nosuid,nodev,size=64m --mount "type=bind,src=$p,dst=/inputs,readonly" --entrypoint /bin/sh truth-harness:sortnet-deep /inputs/split-repair/replay.sh $scope
}
```

Run `node evidence/sorting-network/split-repair/replay.mjs` in the [offline dev image](../README.md#reproduce-offline) to check the frozen inputs, work counts, and overlap.
