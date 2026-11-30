# Paired unit-distance edits of the Pegg–Filho graphs

This experiment asks whether one of the frozen 447-point edits needs five colors. Each edit starts from 448A or 448B, removes three original points, and inserts two distinct points with an exact unit edge between them. The two insertions cannot be colored independently. [Pinned input geometry](README.md) · [Published construction report](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html)

The November 30 literature check found the published 449-vertex construction and the authors’ reported 448-vertex examples. The 448B report describes a solver refutation with DRAT certification in progress. Searches of the author sources and recent papers found no published 447-vertex resolution. [Heule and Przybocki](https://arxiv.org/abs/2611.28518) · [Pegg and Filho’s reported examples](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html)

## Frozen scope

The exact arithmetic uses both pinned seeds and the pinned G449. The generator translated seed points along the **126** checked directions, kept a deterministic shortlist, and checked every pair of shortlist points for unit distance. It selected 24 insertion pairs per seed and ten deletion triples per pair. The **480** scheduled cases passed the coordinate-set and specified coordinate-relabeling duplicate screens against one another, the shared 447-point core, and the 672 prior edits. Their ordered case SHA-256 is `80f268460d6fdd6ce8313bbfa36afbd726c652e96b99dcf550f1a5125da7aec2`. [Frozen protocol and budgets](paired-edit-plan.json) · [Exact scheduled cases](paired-edit-scope.json)

The matched comparison gives each method up to 30 seconds per candidate on the same checked formula. The reuse arm spends part of that budget on verified prior donors and passes any remaining budget to a fresh solver, with donor phases when it reaches the solver. Both arms validate proposed colorings against the exact edges. The frozen follow-up prioritizes unconfirmed solver refutations and then the earliest remaining cases. A candidate counts as a research resolution after the exact geometry, a five-coloring, and a bound original-formula contradiction all replay.

## Regenerate the scope offline

Prepare the [pinned seeds and images](README.md#offline-replay). Mount the source at `/source`, the exact imported graphs at `/graphs`, the pinned G449 coordinates at `/upstream/G449.k21`, and a fresh writable directory at `/out`. Use the Node image with networking disabled and the freeze limits in the plan.

```bash
node /source/evidence/graph-coloring/g448/paired-edits.mjs --freeze \
  /graphs /upstream/G449.k21 /out/paired-edit-scope.json
cmp /out/paired-edit-scope.json /source/evidence/graph-coloring/g448/paired-edit-scope.json
```

## Run the matched search

Build the [comparison driver](../guarded-solver.cpp) in the pinned C++ image. Use a writable executable tmpfs at `/work`, the pinned [CaDiCaL source archive](../g449/upstream.json) at `/upstream/tools/cadical-rel-3.0.1.tar.gz`, and the solver output directory at `/out`.

```bash
bash /source/evidence/graph-coloring/build-guarded-solver.sh \
  /upstream/tools/cadical-rel-3.0.1.tar.gz \
  /source/evidence/graph-coloring/guarded-solver.cpp /out/paired-solver
```

Run each shard from 0 through 5 in a separate offline Node container with one CPU, 1,024 MiB of RAM and 64 PIDs. Mount the binary read-only at `/paired-solver` and give each shard a fresh `/out`. The runner checks the prior witnesses before projecting their colors onto an edited graph. It resolves ties in projected coverage by the prior edit order, followed by the order of rotated donors. It starts a new solver for each arm that uses one.

```bash
timeout --signal=TERM --kill-after=5s 5200s node \
  /source/evidence/graph-coloring/g448/compare-paired-edits.mjs \
  --compare /graphs /upstream/G449.k21 /paired-solver /out "$shard"
```

The arm clock includes donor selection and solver startup. A process watchdog enforces the remaining wall budget. CPU time comes from the container's cgroup and includes the solver subprocess. Formula generation and shared input setup run outside both arm clocks. Replay checks the mathematical witnesses and recomputes the recorded comparison metrics. A fresh timing run may vary.

## Check the saved witnesses

Mount the six shard output directories under `/attempts` in the offline Python container. The independent geometry replay uses the pinned author arithmetic to check every seed point pair and each insertion's edges, regenerates both ordered CNFs, and checks the saved colorings.

```bash
python3 -B /source/evidence/graph-coloring/g448/verify-paired-edits.py \
  /graphs /upstream/build.py /attempts/{0,1,2,3,4,5}/attempts.jsonl
```

Add `--export /followup` with a fresh writable directory to emit unanchored four- and five-color CNFs for the frozen follow-up selection. For each selected index, mount those CNFs read-only at `/input`, the pinned author-built binaries read-only at `/tools`, and a fresh output directory at `/out`. Use the 1,024 MiB, one-CPU and 64-PID limits and the original four-color SHA-256 from the schedule.

```bash
bash /source/evidence/graph-coloring/g448/follow-up-paired-edit.sh \
  "$index" "$four_sha256"
```

Place the follow-up outputs in `/followup/INDEX` next to the emitted CNFs. Add `--follow-up /followup --checker /tools/lsr-check` to the Python witness replay to check any resulting models and independently rerun the checker on a completed four-color proof. A five-chromatic claim requires both the checked lower bound and the checked five-color witness.
