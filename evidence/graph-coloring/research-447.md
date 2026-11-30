# A bounded search for a 447-vertex unit-distance graph

Heule and Przybocki report that each proper induced subgraph of their 449-vertex graph is four-colorable. Pegg and Filho subsequently reported 448-vertex constructions. We froze a search that removes three original points and inserts one new point. Exact coordinate arithmetic determines every retained and new edge. The resulting **672 cases** cover the stated edit neighborhood. The unrestricted question of a 447-vertex five-chromatic unit-distance graph remains open. [Author paper](https://arxiv.org/html/2611.28518v1) · [Reported 448-vertex constructions](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html) · [Frozen plan](research-plan.json) · [Exact scope](research-scope.json)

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

The last comparison uses a cap of 256 search nodes per completion and reaches the shared limit of 50,000 candidate and witness pairs. Starting from all three directly checked cases, it independently validates **57 of the 672** candidates as four-colorable. The two methods each reuse witnesses they discover during their own run.

## Incremental SAT inputs

The [guarded plan](guarded-plan.json) retains one formula with 2,261 variables and 12,357 clauses. Each case sets 461 assumptions for the old vertex deletions and the new-point selection. The shared triangle anchor remains present in every edit. The executable projection check verifies that each of the 672 assumptions leaves precisely the expected constraints after relabeling the retained graph. Any isolated deleted vertices can use color zero. A changed deletion assumption is rejected. The driver control solves a satisfiable case, then an unsatisfiable case, then the original satisfiable case with the same solver. [Projection receipt](guarded/projection.json) · [Assumption reset control](guarded/reset-control.jsonl)

## Replay

Prepare the [pinned G449 input](g449/README.md#offline-replay) and the [offline Node solver image](README.md#offline-replay). Mount the project read-only as `/source`, the pinned coordinate file as `/inputs/G449.k21`, and an empty scoped output directory when generating new data. Use the same Docker flags and resource limits as the coloring replay.

```text
node /source/evidence/graph-coloring/search-447.mjs --replay-baseline-prefix /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/baseline.jsonl
node /source/evidence/graph-coloring/search-447.mjs --replay-normalized /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/normalized.jsonl
node /source/evidence/graph-coloring/search-447.mjs --replay-triangles /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/triangles.jsonl
node /source/evidence/graph-coloring/search-447.mjs --repair-neighbors /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/matched-colorings/baseline.jsonl /source/evidence/graph-coloring/matched-colorings/normalized.jsonl
```

Use `--repair` for completion without releasing neighbors. Omit the normalized log to start from the one base witness. Run `guarded-search.mjs --prepare` with the same coordinate and scope paths and an empty writable output directory to regenerate the guarded CNF and assumption schedule. The pinned [solver builder](build-guarded-solver.sh) takes the upstream archive, [driver](guarded-solver.cpp), and binary output path.
