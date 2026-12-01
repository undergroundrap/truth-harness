# Normalize G440 and split on a vertex color

The [earlier G440 study](README.md#independent-certificate-attempt) ruled out a branch that assigned two colors to an anchored vertex. This study compares an unsplit solver run with a four-way partition on a vertex that can still take any color under unit propagation. Both solve the same normalized formula for Erik deNeve’s G440. [Published graph and exact original CNF](README.md)

## Verified normalization and coverage

The generator keeps all 8,839 original clauses and their triangle anchors, then appends six pairwise color exclusions per vertex. Together with the existing at-least-one rows, those give exactly one color at each of the 440 vertices. The pinned LSR checker validates all 2,640 additions by resolution asymmetric tautology (RAT). Each clause pivots on an unanchored color literal whose sole positive occurrence is in its vertex’s at-least-one row. Resolving with that row produces a tautology. The checker rejects the control that pivots on an anchored color without accounting for its unit clause. A separate parser compares the live clauses in proof order against the exact normalized DIMACS and all four leaf files. [Frozen input hashes](normalized-inputs.json) · [Independent binding](normalized-binding.json) · [LSR receipt](normalized-structure.json)

Lean and NanoDa check that the anchored graph encoding is equisatisfiable with the normalized form under the three triangle-edge premises. The same theorem covers four single-color assumptions when their disjunction occurs in the common formula. The executable binding checks the exact DIMACS rows and the LSR checker separately validates their normalization prefix. [Kernel receipt](normalized-receipt.json) · [Kernel export](normalized-solution.ndjson.gz)

The frozen selector chose zero-based vertex **30**. Each of its four colors remained live under unit propagation and assigned 26–28 additional Boolean variables. Their negations, together with the original vertex-color clause, form the independently checked cover. Omitting the final color leaves a satisfying assignment and fails the cover replay. [Selection rule and limits](normalized-plan.json)

## Matched solver budgets

The split and unsplit strategies each get 900 seconds of solver CPU time and 6 GiB of proof space in total. Each color worker gets 225 CPU seconds and 1.5 GiB of proof space. The split can run on four CPUs in parallel. Wall time is recorded separately from measured process CPU time.

The first launch lost the color-worker timing receipts because its runner asserted a tight cutoff after the kernel had already stopped the child. The corresponding unsplit job was stopped to restart both strategies together. The retry polls Linux process CPU usage and stops each worker half a second before its cap, then records the reaped child’s actual CPU time. A control checks normal completion, a busy process reaching the CPU cutoff and a sleeping process reaching the wall cutoff. The frozen formulas and solver arguments are identical across the two launches. [First launch failure](normalized-first-attempt.json) · [Meter control](normalized-meter-control.json)

| Strategy | Solver CPU seconds | Raw proof bytes | Checked refutations |
| --- | ---: | ---: | ---: |
| Unsplit | 899.531 | 3,842,105,344 | 0 of 1 |
| Four color cases | 898.196 | 4,083,724,288 | 0 of 4 |

Each solver reached its CPU cutoff before a verdict. The independent artifact replay confirms the formula and proof-prefix digests. The proofs of normalization and coverage replay separately. The experiment gives no lower bound for G440 and leaves all four genuine color choices unresolved. The largest color-worker wall time was 336 seconds, and the unsplit wall time was 1,248 seconds. Since neither strategy reached a verdict, these wall times measure resource use. Raw proof prefixes remain local. [Run and replay records](normalized-attempts.json) · [Frozen inputs commit](https://github.com/undergroundrap/truth-harness/commit/ef4c14d3eef7665785c1750fd7c860c99fcbc152) · [Meter correction](https://github.com/undergroundrap/truth-harness/commit/5d2c403f54222326e40fd63fc6add3993fe464c3)

## Offline replay

Use the [pinned author inputs, images and binaries](README.md#offline-replay), with the repo at `/source`, the author checkout at `/external`, the binaries at `/tools` and a fresh writable `/input`. Run generation and the LSR checks in the offline C++ image. Use the same `/input` read-only for the Node binding check.

```bash
set -euo pipefail
g=/source/evidence/graph-coloring/g440
python3 -B "$g/prepare-normalized.py" /external/G440_k4.cnf /input \
  | cmp - "$g/normalized-inputs.json"
bash "$g/check-normalized-proofs.sh" /input /tools/lsr-check \
  | cmp - "$g/normalized-structure.json"
# Run the next command in the offline Node image.
node "$g/verify-normalized-inputs.mjs" /input | cmp - "$g/normalized-binding.json"
```

For each `arm` in `unsplit color0 color1 color2 color3`, mount the generated inputs and binaries read-only and supply a separate writable `/out`. Use one CPU, 1 GiB of memory, and 64 PIDs per solver. For replay, mount the result read-only with 2.5 GiB of memory. Regenerate the kernel challenge using `node "$g/normalized-sources.mjs" /out`. Replay the supplied decompressed export and receipt with `tools/lean-export-proof.ps1 -Replay` and theorem `g440_normalized_cover` as in the [pinned export gate](../README.md#offline-replay).

```bash
python3 -B "$g/run-normalized-arm.py" "$arm" /input /tools/cadical /out
python3 -B "$g/replay-certificate-arm.py" /input /out /tools/lsr-check "$arm" normalized
```
