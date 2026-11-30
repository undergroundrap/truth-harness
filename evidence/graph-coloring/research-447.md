# A bounded search for a 447-vertex unit-distance graph

Every edit in the frozen family is four-colorable. The published certificate gives all 672 colorings, and independent integer-arithmetic replay checked every edge. [Statement and evidence](four-colorings-of-g449-edits.md)

Heule and Przybocki report that each proper induced subgraph of their 449-vertex graph is four-colorable. Pegg and Filho subsequently reported two 448-vertex constructions. We froze a search that removes three original points and inserts one new point. Exact coordinate arithmetic determines every retained and new edge. The resulting **672 cases** cover the stated edit neighborhood. [Author paper](https://arxiv.org/html/2611.28518v1) · [Exact geometry of both reported 448-vertex constructions](g448/README.md) · [Frozen plan](research-plan.json) · [Exact scope](research-scope.json)

Erik deNeve subsequently published a 440-vertex construction and reported checked refutations of four-colorability. Truth Harness replayed its geometry, five-coloring and exact SAT formula. [G440 evidence and lower-bound replay gap](g440/README.md)

## Checked witnesses on a matched sample

| First 24 edits | Proper four-colorings found | Timeouts | Solver time |
| --- | ---: | ---: | ---: |
| [Base formula](matched-colorings/baseline-score.json) | 1 | 23 | 690.860 seconds |
| [Color exclusivity and triangle anchors](matched-colorings/normalized-score.json) | 2 | 22 | 691.736 seconds |
| [Plus the six clauses for each triangle](matched-colorings/triangles-score.json) | 2 | 22 | 668.392 seconds |

The five successful edits are distinct. Each witness checks against the original exact edge list. A proper four-coloring rules out that edit as a five-chromatic construction. A timeout leaves the case unresolved.

## Reuse across the full edit neighborhood

Two nearby edits share most original vertices. Keep the already checked colors on their common vertices. The new problem has at most four missing colors: up to three restored original vertices and the inserted point. The first method fills only these places. The second also releases any immediate neighbors and uses a bounded list-coloring search. Every completed witness then goes through the original graph checker.

| Witnesses supplied | Method | Extra candidates ruled out | Candidate and witness pairs checked |
| --- | --- | ---: | ---: |
| One from the base run | [Fill changed vertices](matched-colorings/single.json) | 20 | 24,952 |
| Three from the first two runs | [Fill changed vertices](matched-colorings/three.json) | 39 | 43,658 |
| The same three | [Release immediate neighbors](matched-colorings/neighbors.json) | 54 | 50,000 |
| The same three | [Release vertices within two hops](matched-colorings/two-hops.json) | 75 | 50,000 |

Both neighborhood trials use a cap of 256 search nodes per completion and reach the shared limit of 50,000 candidate and witness pairs. The two-hop run checks **78 of the 672** cases, including the three seeds. Each method reuses witnesses it finds during its own run.

The full base run tried 124 cases within its one-hour cumulative solver budget. Six produced checked colorings and 118 timed out. The four scheduled single-deletion donor searches each timed out after 300 seconds. We retained their formulas' hashes, measured attempts, and empty donor result. [Full baseline attempts](frontier-447/baseline.jsonl) · [Baseline score](frontier-447/full-baseline-score.json) · [Donor attempts](frontier-447/donors.jsonl) · [Donor score](frontier-447/donors-score.json)

## Exact rotational equivalence

Multiplication by `ζ^6` rotates the points by `2π/7`. The checker evaluates all seven powers in the exact coordinate algebra, verifies that each one permutes the original vertices and preserves all G449 edges, and maps each proposed insertion and deletion triple back into the frozen scope where possible. This groups the 672 edits into **372 classes**. Swapping two entries in the proposed vertex permutation is rejected because it fails edge preservation.

The solver logs and neighborhood completions supply overlapping witnesses. The rotation study deduplicates those inputs and rechecks every transferred coloring against the receiving graph's exact edges. It starts from **83 distinct checked edits** and transfers witnesses to **131 more**, ruling out **214 edits across 72 classes**. The remaining **458 edits** fall in **300 classes**. [Rotation checker](rotation-447.mjs) · [Witnesses and class counts](frontier-447/rotation-score.json)

## Kernel replay on a repaired candidate

Edit 29 is the first new witness produced by one-hop repair. Regenerating its points independently reconstructs all **99,681 pairs** and matches the candidate's 2,188 edges. Lean and NanoDa then check those edges against the same stated four-color witness in one **2,179,086-byte** export. The control makes the first edge monochromatic and fails Lean reduction. The result excludes this exact edit as a five-chromatic construction. The geometric reconstruction uses the executable integer-arithmetic checker. [Dual-kernel receipt](frontier-447/candidate-29-receipt.json)

A follow-up used the verified bank to recover a 448-vertex donor coloring, then ranked witnesses by how well their assigned colors fit each new edit. Two further rounds with a larger bounded recoloring neighborhood closed the remaining classes. [Donor proof, ranked study, and replay](witness-reuse.md)

## Incremental SAT inputs

The [guarded plan](guarded-plan.json) retains one formula with 2,261 variables and 12,357 clauses. Each case sets 461 assumptions for the old vertex deletions and the new-point selection. The shared triangle anchor remains present in every edit. The executable projection check verifies that each of the 672 assumptions leaves precisely the expected constraints after relabeling the retained graph. Any isolated deleted vertices can use color zero. A changed deletion assumption is rejected. The driver control solves a satisfiable case, then an unsatisfiable case, then the original satisfiable case with the same solver. The full one-hour guarded run checked one proper coloring at edit 2 and interrupted 120 other solves. [Projection receipt](guarded/projection.json) · [Assumption reset control](guarded/reset-control.jsonl) · [Guarded attempts](frontier-447/guarded.jsonl) · [Guarded score](frontier-447/guarded-score.json)

## A checked witness as a SAT search hint

The matched trial uses the same solver binary, guarded formula, first 24 schedules, and 30-second cap in both arms. The hinted arm uses the earlier checked coloring of edit 5 as decision phase preferences on the original vertices it retains. A deliberate conflict in the smoke test preserves the satisfiable, unsatisfiable, satisfiable sequence. The driver rejects an attempted phase on a guard variable. [Frozen plan](phase-search-plan.json) · [Exact trial inputs](frontier-447/phase-input.json) · [Controls](frontier-447/phase-controls.json)

| Arm | Proper four-colorings | Interrupted | Solver time |
| --- | ---: | ---: | ---: |
| [Default phases](frontier-447/phase-no-hints-score.json) | 0 | 24 | 720.033 seconds |
| [Phases from edit 5](frontier-447/phase-hints-score.json) | 3 | 21 | 630.141 seconds |

The hinted arm recovers the seed and produces proper four-colorings for edits **17 and 18**. The replay checks each against its exact graph. This is a comparison on one frozen sample and one seed. [Default attempt log](frontier-447/phase-no-hints.jsonl) · [Hinted attempt log](frontier-447/phase-hints.jsonl) · [Run limits](frontier-447/phase-run.json)

A fresh comparison took the first 48 unresolved rotation representatives beyond the earlier base run's 124-case prefix. With the same guarded formula and limit, default phases checked no coloring, phases from edit 5 checked edit 132, and phases from the repaired edit 29 checked edits 132 and 175. This gives two distinct checked witnesses on the held-out sample. [Frozen representative plan](representative-search-plan.json) · [Matched inputs](frontier-447/representatives/inputs.json) · [Run limits](frontier-447/representatives/run.json)

| Decision phases | Proper four-colorings | Interrupted | Solver time |
| --- | ---: | ---: | ---: |
| [Default](frontier-447/representatives/default-score.json) | 0 | 48 | 1,440.089 seconds |
| [Solver witness from edit 5](frontier-447/representatives/5-score.json) | 1 | 47 | 1,414.760 seconds |
| [Repaired witness from edit 29](frontier-447/representatives/29-score.json) | 2 | 46 | 1,421.846 seconds |

## Replay

Prepare the [pinned G449 input](g449/README.md#offline-replay) and the [offline Node solver image](README.md#offline-replay). Mount the project read-only as `/source`, the pinned coordinate file as `/inputs/G449.k21`, and an empty scoped output directory when generating new data. Use the same Docker flags and resource limits as the coloring replay.

```text
node /source/evidence/graph-coloring/search-447.mjs --replay-baseline-prefix /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/baseline.jsonl
node /source/evidence/graph-coloring/search-447.mjs --replay-normalized /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/normalized.jsonl
node /source/evidence/graph-coloring/search-447.mjs --replay-triangles /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/triangles.jsonl
node /source/evidence/graph-coloring/search-447.mjs --repair-neighbors /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/baseline.jsonl /source/evidence/graph-coloring/matched-colorings/normalized.jsonl
```

Use `--repair` for completion without releasing neighbors. Omit the normalized log to start from the one base witness. Run `guarded-search.mjs --prepare` with the same coordinate and scope paths and an empty writable output directory to regenerate the guarded CNF and assumption schedule. The pinned [solver builder](build-guarded-solver.sh) takes the upstream archive, [driver](guarded-solver.cpp), and binary output path.

Use `--repair-two-hops` with the same two input logs to reproduce `two-hops.json`. Each base, normalized, and triangle replay accepts an optional output path for its checked witness list. Replay the full run with `--replay` and `frontier-447/baseline.jsonl`; replay the donor attempts with `deletion-reuse.mjs --replay`. Pass the four witness lists for the full base, first 24 base, normalized, and triangle runs to `rotation-447.mjs` after the pinned coordinate and scope paths, followed by `neighbors.json` and `two-hops.json`. Its standard output reproduces the rotation receipt.

For the phase comparison, run `guarded-search.mjs --prepare-phase-trial` with the pinned coordinates, scope, fresh output directory, and `matched-colorings/baseline.jsonl`. The offline builder needs writable `/work` and `/tmp` tmpfs mounts. Call the built driver with the two generated paths `guarded.cnf schedule.txt`, then add `phases.txt` as the third argument for the hinted arm. Run `guarded-search.mjs --replay` with the coordinates, scope and each saved arm's attempt log to replay its checked witness counts.

For the representative comparison, use `representative-search.mjs --prepare` with coordinates, scope, the full guarded input directory, and a fresh output directory. Use the guarded CNF and reduced schedule, with either phase file as the optional third argument. Use `--replay` with the coordinates, scope, and saved arm log to verify the physical case indices and witness counts.

To replay edit 29, run `candidate-witness-input.mjs` with the pinned coordinate path, exact scope path, `matched-colorings/neighbors.json`, and a fresh graph JSON output path. Feed that graph to `witness-sources.mjs --graph` and check the generated sources via `replay-modules.ps1 -ControlKind kernel-reduction -MeasureCombined` as in the [G449 witness replay](g449/README.md#offline-replay).
