# Deeper repair of 14-wire sorting networks

On November 29, 2026, Truth Harness froze further searches around the published 51-comparator construction and the [52-comparator, depth-9 construction](https://bertdobbelaere.github.io/sorting_networks.html#N14L52D9). The inputs use ascending comparators on wires numbered from zero. The search checks 64 earlier binary counterexamples, then the 169 from the [two-replacement run](../neighborhood/README.md), then up to 192 newly learned words. Each survivor is checked against all 16,384 binary inputs. When it fails, the search saves its least failing word if the witness bank has room.

| Frozen scope | Scheduled evaluations | Original wall time | Original container peak |
| --- | ---: | ---: | ---: |
| Delete one of indices 50 through 43 from the 51-comparator construction and replace exactly three positions. [Plan](three-replacement-plan.json) · [Log](three-replacements.jsonl) | 114,307,200,000 | 1,874.595 s | 6,955,008 B |
| Delete index 33 and replace exactly three remaining positions. [Plan](deletion33-plan.json) · [Log](deletion33.jsonl) | 14,288,400,000 | 312.484 s | 5,648,384 B |
| Delete any two positions from the 52-comparator construction, then replace zero, one or two positions. [Plan](alternate-14-plan.json) · [Log](alternate-14.jsonl) | 13,163,203,326 | 254.609 s | 6,426,624 B |
| Total | 141,758,803,326 | | |

Each published log records the covered slices and counts at each screen. Different edits can produce the same schedule. All three neighborhoods finished without a 50-comparator sorter. This is an exact executable search over the named scopes. Global existence remains unresolved.

## Focused repair

We compared retaining one versus eight schedules for further single-position edits, with 250,000 unique edits per arm. Both runs started from all distinct one-deletion schedules. They ended with the same deletion-only schedule, produced by removing comparator 33 from the published 51-comparator construction. Scalar execution independently verified exactly six failing words, in least-significant-wire-first order, **207, 831, 1008, 15375, 15552, 16176**. This directed the separate three-replacement search at deletion 33. [Frozen comparison](beam-plan.json) · [Width 1](beam-1.jsonl) · [Width 8](beam-8.jsonl) · [Failing inputs and outputs](beam-counterexamples.json)

## Offline replay

The first build can fetch the pinned compiler image. Every search runs with the network disabled, a read-only filesystem, 1 GiB of memory, two CPUs and 64 PIDs. Each recomputed log is compared byte for byte.

```powershell
$p = (Resolve-Path evidence/sorting-network).Path
docker build -t truth-harness:sortnet-deep -f "$p/deep-neighborhood/Dockerfile" $p
foreach ($scope in 'three', 'deletion33', 'alternate', 'beam-1', 'beam-8') {
  docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --tmpfs /tmp:rw,nosuid,nodev,size=16m --mount "type=bind,src=$p,dst=/inputs,readonly" --entrypoint /bin/sh truth-harness:sortnet-deep /inputs/deep-neighborhood/replay.sh $scope
}
```

Run the structural comparison and independent scalar counterexample replay from the repository root with `node evidence/sorting-network/deep-neighborhood/replay.mjs` in the [dev Docker image](../../../README.md). The [receipt](scored.json) records the exact totals.
