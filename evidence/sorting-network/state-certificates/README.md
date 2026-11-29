# Multi-comparator bounds from reachable states

The November 29, 2026 trial used CaDiCaL to propose continuations, tested each proposal against every binary input, and added the least failing input to the next solver round. A feasible five-comparator network replays on all 16 binary inputs for four wires. Separate certificates rule out four comparators on four wires, a 24-comparator completion of a fixed 21-comparator prefix on nine wires, and a 50-comparator completion of a fixed 47-comparator prefix on fourteen wires. [Frozen cases and budgets](plan.json) · [Replay results](scored.json)

| Case | Counterexamples | States at each layer | Legal transitions checked | Raw solver CNF clauses | Terminal CNF clauses | Terminal LRAT bytes |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Four wires, unrestricted | 9 | 1, 7, 34, 98, 162 | 980 | 2,515 | 163 | 568 |
| Nine wires, first 21 comparators fixed | 5 | 1, 6, 17, 28 | 888 | 11,158 | 29 | 98 |
| Fourteen wires, first 47 comparators fixed | 4 | 1, 6, 15, 22 | 2,024 | 33,207 | 23 | 80 |

Each state is the tuple of binary outputs seen on the selected inputs. Once two tails give the same tuple, every possible next comparator gives the same successor. The Lean proof checks the starting tuple, then verifies that the next layer contains every successor under every legal comparator or an identity step. If a comparator would leave all tested words unchanged, the already checked identity successor covers it. Identity steps also pad every shorter tail. The only locked comparators are the explicit prefixes named in the two scoped results. [Finite-state proof](../../../docs/examples/lean-sorting-network/Reachability.lean)

The proof then equates the literal terminal CNF with the encoded final states. The CNF requires at least one final state and rejects each state with an inversion. A sorting tail would reach one of the listed states and set its variable true, giving a satisfying assignment. Lean and NanoDa replay the shorter CaDiCaL RUP certificate and the proof that this contradicts the sorting claim. Removing one reachable state from the first 14-wire successor layer fails kernel reduction while the terminal CNF and its proof bytes stay the same.

The original multi-slot formulas were used to discover counterexamples. Submitting the corresponding raw logs as single Lean proofs hit the 1 GiB memory cap for four and nine wires and the 1 MiB source cap for fourteen wires. The packed, chunked route admitted all three terminal proofs. The 14-wire submission is 25,378 bytes, its proof export 7,787,768 bytes, and separate replay took 9.53 seconds. [Raw and compact measurements](metrics.json)

The four-wire result reproduces the known optimum of five comparators. The 9-wire case extends the fixed-prefix verification. The 14-wire case covers every suffix of up to three comparators after the frozen 47-comparator prefix. Global existence at size 50 remains unresolved. [Published four-wire result](https://bertdobbelaere.github.io/sorting_networks.html#N4L5D3) · [Results and broader research scope](../README.md)

## Offline replay

Use the two images in the [sorting-network guide](../README.md#reproduce-offline). Rebuild the application image from the current checkout so it includes this packet.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/state-certificates/replay.mjs
$p = '.truth-harness/sorting-14-reachable-replay'
./evidence/sorting-network/replay-proof.ps1 -Case state-fourteen-47 -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case state-fourteen-47 -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case state-omit-state -Directory '.truth-harness/sorting-missing-state-control'
```

For the four- and nine-wire statements, use `state-four-lower` and `state-nine-21` with fresh directories.
