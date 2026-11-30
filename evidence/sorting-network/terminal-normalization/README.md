# Terminal comparator normalization

If a comparator shares no wire with any later comparator, it can commute to the end. A nonadjacent comparator in that position can be removed while preserving sorting. The Lean theorem applies this published last-layer argument to a shortest completion of any fixed prefix. It gives a canonical completion within the original budget in which every comparator untouched by later comparisons is adjacent. [Last-layer paper](https://arxiv.org/abs/1411.6408) · [Trusted statement](Challenge.lean) · [Lean proof](../../../docs/examples/lean-sorting-network/TerminalNormalization.lean) · [Dual-kernel receipt](receipt.json)

The comparison gate rejects a trusted statement that drops the untouched-by-later-comparisons hypothesis. The accepted export is 6,371,704 bytes. Independent replay takes 1.622 seconds in Lean and 0.868 seconds in NanoDa. The larger peak is 33,583,104 bytes. [Rejected change](statement-control.json) · [Resource measurements](measurements.json)

The four-wire reverse input has six inversions. Each adjacent comparison removes at most one. The certified five-comparator network therefore needs at least one nonadjacent comparison. [Four-wire optimum](../state-certificates/README.md)

## Solver comparison

The experimental SAT arm adds a clause for every nonadjacent comparator at every nonfinal slot. Choosing it requires a later chosen comparator that shares a wire. Both arms use the same time and memory limits. [Frozen cases](plan.json) · [Recorded runs](solver-observations.json)

| Case | Normalized | With terminal constraints |
| --- | --- | --- |
| Four wires, at most four comparators | 46,468-byte UNSAT log | 39,101-byte UNSAT log |
| Four wires, five slots | Valid five-comparator witness | Valid five-comparator witness |
| Nine wires, fixed prefix of length 21, three slots | 44,511-byte UNSAT log | 60,695-byte UNSAT log |
| Fourteen wires, fixed first two disjoint comparators, 48 slots | Unresolved, 24 rounds | Unresolved, 18 rounds |
| Fourteen wires, fixed prefix of length 40, ten slots | 145,072,101-byte UNSAT log | 351,448,748-byte UNSAT log |

The separate theorem proves the normalization rule. Exact binding of the additional emitted clauses and admission of their solver logs remain unresolved. The main solver recipe uses the independently bound normalized encoding. These trials leave the unrestricted fourteen-wire question open.

## Offline replay

Build the pinned [sorting dev and proof images](../README.md#reproduce-offline) and run from the repository root. The challenge and solution are assembled from the fixed statement and reusable model files.

```powershell
$src = (New-Item -ItemType Directory .truth-harness/sorting-terminal-src).FullName
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 --mount "type=bind,src=$src,dst=/evidence" --entrypoint node truth-harness:sorting /workspace/evidence/sorting-network/terminal-normalization/replay.mjs --sources /evidence
$p = '.truth-harness/sorting-terminal-packet'
$name = 'TruthHarness.Sorting.Normalization.normalizeTerminal'
./tools/lean-export-proof.ps1 -Challenge "$src/challenge.lean" -Solution "$src/solution.lean" -Theorem $name -Packet $p
./tools/lean-export-proof.ps1 -Replay -Challenge "$src/challenge.lean" -Theorem $name -Packet $p
```

For the rejection case, generate a fresh packet using `wrongStatement.lean` as the challenge. For a fresh solver trial, run `run-sat.mjs CASE ARM /evidence` from this folder in the [pinned solver image](../raw-sat/README.md#offline-replay). The plan lists the zero-based case numbers and the two arm names. Timing affects the number of rounds in capped runs.
