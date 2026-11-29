# Two-replacement search around the 14-wire construction

On November 29, 2026, Truth Harness exhausted this frozen neighborhood of the published 51-comparator network. For each deletion, it tried every pair of remaining slots with every different legal replacement in each slot. The 51 slices contain 9,922,500 ordered evaluations each. Repeated sequences can occur across slices. The search found no sorting network with 50 comparators in this neighborhood. [Frozen search plan](plan.json) · [All slice results](observed.jsonl)

| Check | Candidates rejected |
| --- | ---: |
| 64 counterexamples reused from the first search | 503,591,614 |
| 169 additional counterexamples learned during this run | 2,455,717 |
| Full binary-input check | 169 |
| Total scheduled evaluations | 506,047,500 |

When a candidate passed the two witness screens, the checker searched the binary words in increasing order and kept the least counterexample. The cached implementation took 12.26 seconds and peaked at 5,906,432 bytes in its search container. The direct implementation starts each fixed-screen check from the input board and took 22.35 seconds at a peak of 6,225,920 bytes. It produced the same bytes for every slice, including new counterexamples. The global 50-comparator existence question remains unresolved. [Search source](two-replacements.cpp) · [Summary](scored.json)

## Offline replay

Build the two versions from the same pinned compiler image. Docker can fetch it on the first build.

```powershell
$p = (Resolve-Path evidence/sorting-network/neighborhood).Path
docker build --target cached -t truth-harness:sortnet-neighborhood-cached $p
docker build --target direct -t truth-harness:sortnet-neighborhood-direct $p
```

The two runs independently compare their output with the published slice record.

```powershell
foreach ($mode in 'cached', 'direct') {
  docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --tmpfs /tmp:rw,nosuid,nodev,size=16m --mount "type=bind,src=$p,dst=/inputs,readonly" --entrypoint /bin/sh "truth-harness:sortnet-neighborhood-$mode" /inputs/replay.sh
}
```
