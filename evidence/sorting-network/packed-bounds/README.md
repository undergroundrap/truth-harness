# Packed certificates for sorting-network suffixes

Fix the first 38 comparators of the published 51-comparator network on 14 wires. The certificate excludes every completion with at most twelve more. It uses seventeen frozen binary inputs and checks 100,983 successor references. Each successor is a subset of the actual output after the stated comparison or identity step. Every terminal state contains an unsorted word. [Exact query](thirty-eight/query.json) · [Checked transition tables](thirty-eight/layers.json)

The source uses compact natural literals for rows and references. A pure Lean macro expands each literal into the original table constructors. The kernel checks the same transition predicate on those constructors. The reusable coverage theorem composes adjacent bounded paths by splitting each proposed tail at the recorded boundary. [Literal expansion](../../../docs/examples/lean-sorting-network/PackedTableSyntax.lean) · [Path composition](../../../docs/examples/lean-sorting-network/SuffixCoverage.lean)

The same generator also replays the entire known five-wire lower bound in both kernels as one 8,152,901-byte export. The unprojected first layer contains 32 words, beyond the packed length field. Projecting away sorted words lets the ordinary predicate check the remaining exact transition witnesses. The bound still covers all networks of length at most eight. [Frozen transfer plan](five/projected-plan.json) · [Combined proof receipt](five/receipt.json)

The backward compression pass reduced the number of words across the tables from 125,200 to 77,384. The complete generated proof source is 826,570 bytes. An early version exceeded 1 GiB while elaborating a dense transition fragment. Checking the same fragment in named subtrees brought its peak down to 718,778,368 bytes and both kernels replayed it. [Witness reduction](thirty-eight/witness-reduction.json) · [Component replay measurements](thirty-eight/component-replays.json)

## Verification scope

- Both kernels separately replay all 146 transition components, the five bounded-path implications, and the closing implication. The generated top-level Lean theorem applies those pieces to the fixed 38-comparator prefix. The largest component export is 11,652,075 bytes. Across component replays the highest peak memory is 903,585,792 bytes and the slowest stage takes 26.375 seconds.
- The complete assembled export was 16,978,636 bytes, above the 16 MiB gate. The saved result records the rejected export before kernel replay. [Combined export attempt](thirty-eight/combined.json)
- Replacing the first reference by an out-of-range ordinal fails kernel reduction. [Frozen control](thirty-eight/negative-plan.json)
- The unrestricted 14-wire existence question remains open.

## Witness transfer

| Fixed prefix | Starting evidence | Work | Result |
| --- | --- | ---: | --- |
| 38 | None | 24 rounds, 2,593,593 transitions | Unresolved at the round cap |
| 38 | Six exact counterexamples from the repair experiment | 24 rounds, 9,017,293 transitions | Sample refuted |
| 38 | Eleven words from the prefix-40 certificate | 11 rounds, 14,556,373 transitions | Sample refuted |
| 36 | None | 24 rounds, 5,248,529 transitions | Unresolved at the round cap |
| 36 | Seventeen words from the prefix-38 certificate | 11 rounds, 30,278,147 transitions | Unresolved at the subset-search cap |

The prefix-40 words cut the number of rounds required to refute a sample at prefix 38. The search did more transition work per round with those words. Both prefix-36 trials remained unresolved. The formal prefix-38 proof uses a separate, minimized seventeen-word sample. [Frozen prefix-38 trial](transfer/plan-38.json) · [Frozen prefix-36 trial](transfer/plan-36.json) · [Scored outcomes](scored.json)

## Offline replay

Build the dev and export-admission images from the [sorting evidence guide](../README.md). The component replay generates trusted statements, checks both kernels, and compiles the combined proof. Each stage keeps the original 1 GiB, two-CPU, 64-PID, and 60-second limits.

```powershell
$src = (New-Item -ItemType Directory .truth-harness/packed-prefix-src).FullName
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --mount "type=bind,src=$src,dst=/evidence" --entrypoint node truth-harness:sorting /workspace/evidence/sorting-network/packed-bounds/replay.mjs --sources /evidence
.\evidence\sorting-network\composed-bounds\replay-modules.ps1 -Sources $src -Output .truth-harness/packed-prefix-replay -ControlKind kernel-reduction -ComponentsOnly
```

Repeat a transfer trial with `node evidence/sorting-network/packed-bounds/transfer-search.mjs 38 previous-prefix` inside the same offline dev Docker image. The archived work counts are deterministic for trials that finish before the wall clock cap.

For the five-wire proof, use `--five-sources` with a new source directory and replace `-ComponentsOnly` by `-MeasureCombined`. The rejected control omits one required successor reference.
