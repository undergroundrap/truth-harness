# Replaying the G449 lower bound in components

The exact 9,241-clause G449 formula feeds a symmetry-breaking proof, six case refutations, and a coverage refutation. Each case adds a different partial assignment as unit clauses. The coverage formula asserts that none of the six partial assignments holds. A complete lower bound requires the prefix, the case refutations, and coverage. [Author construction and verification](https://arxiv.org/html/2611.28518v1#S2.SS5) · [Pinned source and original command](README.md#upstream-lsr-command)

## Original streamed attempts

Both full upstream runs used a 10,800-second watchdog, three CPUs and 3 GiB. Each finished case 1 and reached the watchdog during case 2. The first reached 21,371,088 case 2 conflicts and a 2,933,350,400-byte peak. The retry reached 16,656,418 conflicts and a 2,342,424,576-byte peak. Both exited 124 after 10,801 seconds. The complete original base-formula verdict remains unresolved in these runs. [Measured attempts](split-evidence/component-replay.json)

## Symmetry prefix and case coverage

Running the authors' pinned `dsr-trim` produces a 377,803,241-byte LSR prefix. The independently invoked `lsr-check` returns `s VALID` and records that the prefix has no empty clause. An exact parser starts from the original DIMACS, applies 10,627 additions and 2,898 deletions by clause ID, and finds 16,970 live clauses. Their set matches the coverage formula before its six final clauses. The matcher confirms that the final clauses negate exactly the six recorded assignments and that each case draws all other clauses from that live formula. Reversing one literal in the last coverage clause fails this check. [Exact prefix bindings](split-evidence/prefix-binding.json) · [Checker and control measurements](split-evidence/component-replay.json)

Lean and NanoDa replay a theorem that transfers a refutation of each case formula to the corresponding case under the shared formula. The theorem uses inclusion of literal sets so clause order can vary. It proves that those six contradictions and the stated coverage contradiction imply a contradiction in the shared formula. Its hypotheses are the case and coverage refutations established by the separate LSR replays. [Lean model](../../../docs/examples/lean-sorting-network/RupCoverage.lean) · [Dual-kernel receipt](split-evidence/streamed-coverage-receipt.json)

## Split the long cases

For cases 2 and 3, a split on a Boolean variable and then one variable in each child gives four subcases. Lean and NanoDa check the exact case trees and the generic claim that a refutation at every leaf excludes the whole parent formula. [Case 2 plan](split-evidence/case2-plan.json) · [Case 3 plan](split-evidence/case3-plan.json) · [Kernel coverage receipt](split-evidence/coverage-receipt.json)

Separate LSR checks accepted three leaves of case 2 and all four leaves of case 3. Independent checks also accepted the full original case 4 and case 5 formulas. An alternate case 2 producer interrupted when its compressed output writer returned a memory-allocation error. The completed leaves and direct checks record the exact formula hashes, proof hashes, and limits. [Completed checks and cache failure](split-evidence/component-replay.json)

The assembler weakens each learned clause by the negation of its two-literal assumption, renumbers its live hints, and uses the sibling conclusions to close the parent. The resulting proof is streamed through `lsr-check` against the original parent CNF. The saved compressed stream is divided into 128 MiB segments. A separate check verifies their hashes and the raw output digest. The driver rejects a branch record with timeout exit 124 before assembling.

The case 1 control produced the same **174,180,731-byte** LRAT with both assemblers. In one matched offline run the Python reference took 24.292 seconds and the compiled pipeline took 2.460 seconds. Both used the same four input proofs, output digest, two CPUs and 1 GiB. The production driver passed the original case 1 formula to `lsr-check`, which returned `s VERIFIED UNSAT`. [Case 1 plan](split-evidence/case1-plan.json) · [Assembly measurements](split-evidence/component-replay.json)

The same compiled producer can append the case proofs and coverage contradiction to a checked prefix. A six-case smoke test derives the empty clause. On the real G449 input, appending the first case proof gave a valid prefix in 21 seconds. [Native composition pilot](split-evidence/component-replay.json)

## Offline replay

Use the [pinned source and C++ image](README.md#offline-replay), a read-only `/source` repository and an `/input` directory holding the unmodified author formulas, binaries and symmetry proof. Use fresh writable output directories. Run the prefix and binding in a network-disabled container with two CPUs, 1 GiB and 64 PIDs.

```bash
cd /input
timeout --kill-after=5s 240s bin/dsr-trim -f -A base.cnf sb.dsr /out/symmetry.lsr
timeout --kill-after=5s 240s bin/lsr-check -s base.cnf /out/symmetry.lsr
python3 /source/evidence/graph-coloring/g449/bind-streamed-parts.py /input /out/symmetry.lsr > /out/prefix-binding.json
```

Use the two source generators in the offline Node image. Run `streamed-coverage-sources.mjs /out/prefix-binding.json <fresh-output>` for `streamed_case_coverage`. Run `split-coverage-sources.mjs <case2-plan> <case3-plan> <fresh-output>` for `g449_split_coverage`. Apply the [Lean and NanoDa export gate](../README.md#offline-replay) to each generated pair of sources.

To regenerate the case 1 assembly control, mount a fresh writable `/parts` directory and run within the case plan's limits. Its four branches use the pinned CaDiCaL options recorded by the author.

```bash
g=/source/evidence/graph-coloring/g449
python3 "$g/split-lrat.py" prepare /input/case1.cnf "$g/split-evidence/case1-plan.json" /parts
for branch in split00 split01 split10 split11; do
  fifo="/tmp/$branch.lrat"
  mkfifo "$fifo"
  gzip -1 < "$fifo" > "/parts/$branch.lrat.gz" &
  writer=$!
  solver=0
  begun=$SECONDS
  timeout --kill-after=5s 180s /input/bin/cadical --forcephase --scorefactor=950 --sat --lrat --binary=false \
    "/parts/$branch.cnf" "$fifo" > "/parts/$branch.solver.log" 2>&1 || solver=$?
  if [ "$solver" -ne 20 ]; then kill "$writer" 2>/dev/null || true; fi
  compressor=0
  wait "$writer" || compressor=$?
  printf '%s\t%s\t%s\t%s\n' "$branch" "$solver" "$compressor" "$((SECONDS - begun))" > "/parts/$branch.result.tsv"
  test "$solver" -eq 20 && test "$compressor" -eq 0 || exit 1
done
timeout --kill-after=5s 420s bash "$g/assemble-split.sh" /input case1 /parts "$g/split-evidence/case1-plan.json" /out
```

For an already completed branch, `gzip -dc /parts/<branch>.lrat.gz | /input/bin/lsr-check -s /parts/<branch>.cnf` replays its proof. Use `set -o pipefail` and check for `s VERIFIED UNSAT`. For an already assembled parent, concatenate its numbered gzip segments in order and decode them into the same checker against the parent formula.

To stream a full recomposition when all branch proofs are available, pass the binder an extra fresh path `/out/mapping.txt`. It records the original live clause IDs and the negated cube for each stage. Compile `assemble-split.cc` with the flags in `assemble-split.sh`. Mount the raw text proofs or use FIFOs named `case1.lrat` through `case6.lrat` and `coverage.lrat` in `/proofs`. The checker receives the resulting stream against the original formula.

```bash
set -o pipefail
(cat /out/symmetry.lsr && /work/assemble --compose /out/mapping.txt /proofs) |
  /input/bin/lsr-check -s /input/base.cnf
```
