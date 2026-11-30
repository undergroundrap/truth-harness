# Symmetry reduction for the first two comparators

On November 29, 2026, Truth Harness checked a size-preserving normalization for sorting networks. For any legal first comparator, a sorter can be relabeled to start with that comparator without increasing its size. The proof follows the relabeling through the suffix and forces the final wire permutation to be increasing using sorted binary outputs. [First-comparator proof](../../../docs/examples/lean-sorting-network/FirstComparator.lean) · [Prior work on size-optimal sorting networks](https://arxiv.org/abs/1405.5754)

For four or more wires, the first two distinct comparators of a minimum-size sorter have five oriented shapes. Reversing the wires and complementing the binary values preserves sorting and size. This pairs shared-high with shared-low, and chain-down with chain-up. The three remaining starting pairs cover every network in the original length budget.

| Shape | Representative prefix |
| --- | --- |
| Disjoint | `(0,1), (2,3)` |
| Shared low endpoint | `(0,1), (0,2)` |
| Ascending chain | `(0,1), (1,2)` |

[Five-shape coverage](../../../docs/examples/lean-sorting-network/TwoPrefixCases.lean) · [Reflection](../../../docs/examples/lean-sorting-network/PrefixReflection.lean) · [Three-case theorem](../../../docs/examples/lean-sorting-network/ThreePrefixCases.lean)

## Checked instances

| Claim | Exact evidence | Proof export |
| --- | --- | ---: |
| Every three-wire sorter uses at least three comparators | Fix the first comparator, check a 68-clause exact DIMACS formula and its 881-byte CaDiCaL LRAT log, then apply the general first-comparator theorem. [CNF](raw-three/query.cnf) · [LRAT](raw-three/proof.lrat) · [Lean and NanoDa receipt](raw-three/receipt.json) | 9,929,689 B |
| Every four-wire sorter uses at least five comparators | Check all binary inputs for each of three representatives with up to two additional comparators. Apply the general three-case theorem. [Lean and NanoDa receipt](four/receipt.json) | 9,830,187 B |
| Every four-wire sorter uses at least six comparators | The same proof generator with one extra comparator is rejected. [Frozen invalid bound](two-prefix-control.json) · [Rejection](control.json) | |

These reproduce known lower bounds without changing the count of solved problems. The separate solver trials on all five shapes produced UNSAT logs for the four- and five-wire lower bounds. The five-wire logs are 950,179 to 1,914,702 bytes, down from 7,030,430 bytes in a single fixed-first run with its own learned input sequence. Each 14-wire branch timed out after 35 to 45 rounds. The logs from this trial matrix are observations from the SAT solver. The checked claims above have their own proof receipts. [Frozen budgets](two-prefix-plan.json) · [Trial records](solver-runs/) · [Score](scored.json)

The single-fixed-first search also left the published nine-wire bound unresolved after 48 rounds. On fourteen wires, a trial seeded with twelve earlier witnesses timed out after testing 30 distinct words. Starting without those seeds timed out after 39 words. Both remain unresolved. [Frozen first-comparator trials](first-plan.json)

Independent replay took 13.408 seconds for the three-wire SAT proof and 12.456 seconds for the four-wire three-case proof. The two solution export stages peaked at 373,030,912 and 374,104,064 bytes respectively. [Resource measurements](metrics.json)

## Offline replay

Build the dev and export-admission images from [the sorting evidence guide](../README.md), then run from the repository root.

```powershell
$base = '.truth-harness/prefix-symmetry'
foreach ($case in 'symmetry-first', 'symmetry-four', 'symmetry-false-five') {
  .\evidence\sorting-network\replay-proof.ps1 -Case $case -Directory "$base/$case"
}
foreach ($case in 'symmetry-first', 'symmetry-four') {
  .\evidence\sorting-network\replay-proof.ps1 -Case $case -Directory "$base/$case" -Replay
}
```

To repeat a bounded solver trial, use `node evidence/sorting-network/prefix-symmetry/replay.mjs --solve GROUP SHAPE /evidence` inside the offline, resource-capped [CaDiCaL image](../README.md#solver-exploration). Group indices 0, 1, and 2 select four, five, and fourteen wires. Shape indices follow the frozen plan. Timing can change the number of rounds completed on 14 wires. Global existence of a 50-comparator sorter remains unresolved.
