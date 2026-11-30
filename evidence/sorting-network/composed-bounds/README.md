# Composed certificates for longer sorting prefixes

The exact statement fixes the first 40 comparators of the published 51-comparator network on 14 wires and rules out every completion with at most 10 more comparators. The certificate starts with eleven frozen binary inputs. For each possible comparison or identity step, each retained state has a named successor contained in its exact output. Every terminal state contains an unsorted word. [Exact query](forty/query.json) · [Transition tables](forty/layers.json)

The forward and reverse witness deletion runs each reduced the initial 19 inputs to eleven. Starting with the reverse result, the backward witness pass reduced the total number of words across rows from 19,144 to 18,924. The checker validates 27,230 explicit successor references. [Minimization plan](probes/antichain-minimize40-plan.json) · [Backward pass](forty/witness-reduction.json)

## What each checker established

| Stage | Outcome |
| --- | --- |
| Ordinary single-source export | Timed out at 60 seconds. Peak memory was 1,010,655,232 bytes. |
| Separate proof files importing all table literals from one module | The shared data module reached 1 GiB and exited 137. |
| Table declarations split by layer | Successful elaboration and exact statement comparison. The 14 checked transition premises and their closing implication each replayed in Lean and NanoDa. |
| Combined 12,210,528-byte export | Exact statement comparison passed. In the recorded sequential run NanoDa replayed in 59.745 seconds. Lean reached the 60-second cutoff. An earlier concurrent run hit the cutoff in both kernels. |
| Wrongly substitute the second transition premise for the first | Lean rejects the composition with an unsolved goal and produces no proof module for it. |

The successful component replays used a 655,747-byte source package. The largest transition fragment exported 3,130,235 bytes. The closing implication exported 9,839,685 bytes. The largest component stage used 370,069,504 bytes and the slowest took 25.819 seconds. The generated top-level Lean source applies the checked implication to the named transition theorems. The combined proof still lacks a successful Lean replay within the single-stage cap. Global existence of a 50-comparator network remains unresolved. [Measured replay](forty/receipt.json) · [Failed prototypes](probes/resource-failures.json)

## Offline replay

Build both images in the [sorting evidence guide](../README.md). The commands regenerate the data modules and trusted statements, replay the 15 proof components, check the wrong-premise control, and export and compare the exact final theorem. Each stage uses the original one-GiB, two-CPU, 64-PID, and 60-second limits. The receipt is saved in the new output directory.

```powershell
$src = (New-Item -ItemType Directory .truth-harness/composed-prefix-src).FullName
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --mount "type=bind,src=$src,dst=/evidence" --entrypoint node truth-harness:sorting /workspace/evidence/sorting-network/composed-bounds/replay.mjs --sources /evidence
.\evidence\sorting-network\composed-bounds\replay-modules.ps1 -Sources $src -Output .truth-harness/composed-prefix-replay
```

Add `-MeasureCombined` and use a new output directory to measure the single combined kernel replay separately. The component statuses still come from individual verifier invocations. [Original component plan](subset-composition-plan.json) · [Coverage evidence](scored.json)
