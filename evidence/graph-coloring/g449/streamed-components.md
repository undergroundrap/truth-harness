# Replaying the G449 lower bound in components

The exact 9,241-clause G449 formula feeds a symmetry-breaking proof, six case refutations, and a coverage refutation. Each case adds a different partial assignment as unit clauses. The coverage formula asserts that none of the six partial assignments holds. A complete lower bound requires the prefix, the case refutations, and coverage. [Author construction and verification](https://arxiv.org/html/2611.28518v1#S2.SS5) · [Pinned source and original command](README.md#upstream-lsr-command)

## Original streamed attempts

Both full upstream runs used a 10,800-second watchdog, three CPUs and 3 GiB. Each finished case 1 and reached the watchdog during case 2. The first reached 21,371,088 case 2 conflicts and a 2,933,350,400-byte peak. The retry reached 16,656,418 conflicts and a 2,342,424,576-byte peak. Both exited 124 after 10,801 seconds. The complete original base-formula verdict remains unresolved in these runs. [Measured attempts](split-evidence/component-replay.json)

## Symmetry prefix and case coverage

Running the authors' pinned `dsr-trim` produces a 377,803,241-byte LSR prefix. The independently invoked `lsr-check` returns `s VALID` and records that the prefix has no empty clause. An exact parser starts from the original DIMACS, applies 10,627 additions and 2,898 deletions by clause ID, and finds 16,970 live clauses. Their set matches the coverage formula before its six final clauses. The matcher confirms that the final clauses negate exactly the six recorded assignments and that each case draws all other clauses from that live formula. Reversing one literal in the last coverage clause fails this check. [Exact prefix bindings](split-evidence/prefix-binding.json) · [Checker and control measurements](split-evidence/component-replay.json)

Lean and NanoDa replay a theorem that transfers a refutation of each case formula to the corresponding case under the shared formula. The theorem uses inclusion of literal sets so clause order can vary. It proves that those six contradictions and the stated coverage contradiction imply a contradiction in the shared formula. Its hypotheses are the case and coverage refutations established by the separate LSR replays. [Lean model](../../../docs/examples/lean-sorting-network/RupCoverage.lean) · [Dual-kernel receipt](split-evidence/streamed-coverage-receipt.json)

## Split the long cases

For cases 2 and 3, a split on a Boolean variable and then one variable in each child gives four subcases. Lean and NanoDa check the exact case trees and the generic claim that a refutation at every leaf excludes the whole parent formula. [Case 2 plan](split-evidence/case2-plan.json) · [Case 3 plan](split-evidence/case3-plan.json) · [Kernel coverage receipt](split-evidence/coverage-receipt.json)

Separate invocations of the pinned checker accept all four leaves of case 2 and all four leaves of case 3. The original case 2 and case 3 formulas each also receive a complete checked contradiction assembled from their leaves. An earlier case 2 producer's compression failed with a memory-allocation error. The first joined case 2 checker exited 137 at a 2.5 GiB peak. Replaying the same leaves with a 4 GiB cap accepted the parent in 574.320 seconds with a 2,902,175,744-byte peak. The case 3 checker accepted its parent in 495.623 seconds under the original 2.5 GiB cap. [Branch and parent receipts](split-evidence/completed-cases.json)

The independent direct runs also check the original case 4, case 5, and case 6 formulas. The first cache producer reached its fixed cutoff during case 6. The retry emitted the proof as 16 compressed segments and reached a solver result in 1,782 seconds. The separate pinned checker returned `s VERIFIED UNSAT` in 103.645 seconds. [Case 4 and case 5](split-evidence/component-replay.json) · [Case 6 and its earlier limit](split-evidence/completed-cases.json)

The assembler weakens each learned clause by the negation of its two-literal assumption, renumbers its live hints, and uses the sibling conclusions to close the parent. The resulting proof is streamed through `lsr-check` against the original parent CNF. The saved compressed stream is divided into 128 MiB segments. A separate check verifies their hashes and the raw output digest. The driver rejects a branch record with timeout exit 124 before assembling.

The case 1 control produced the same **174,180,731-byte** LRAT with both assemblers. In one matched offline run the Python reference took 24.292 seconds and the compiled pipeline took 2.460 seconds. Both used the same four input proofs, output digest, two CPUs and 1 GiB. The production driver passed the original case 1 formula to `lsr-check`, which returned `s VERIFIED UNSAT`. [Case 1 plan](split-evidence/case1-plan.json) · [Assembly measurements](split-evidence/component-replay.json)

The same compiled producer can append the case proofs and coverage contradiction to a checked prefix. A six-case smoke test derives the empty clause. On the real G449 input, appending the first case proof gave a valid prefix in 21 seconds. [Native composition pilot](split-evidence/component-replay.json)

## Staged closing argument

The accepted LSR prefix preserves satisfiability from the original four-color formula to its live clauses. The binder identifies those clauses and the six assignments in the checked files. For any satisfying assignment of the live clauses, the six checked case refutations force all six negated cubes. Those negations and the live clauses form the independently refuted coverage formula. The kernel composition theorem gives the contradiction. Together with the exact formula binding and the five-color witness, the staged checks establish chromatic number five for the pinned graph. [Replay receipt](chromatic-replay.json)

The first attempt to stream the complete assembled proof through one invocation of the pinned checker reached the **6 GiB** cap. The kernel reported an out-of-memory kill after the producer emitted the first three case exclusions. The checker returned no base-formula verdict. The attempt's recorded hash covers the partial stream. [Full-stream measurements](split-evidence/root-replay-attempts.json)

The retry with a 7,000 MiB resident limit and 1,840 MiB of allowed swap reached case 6. Reads from the Windows-backed mount failed on eight compressed segments. The checker returned `s VALID` for a prefix without an empty clause. The recorded container events show zero out-of-memory kills in that run.

Replaying the same proof with the hash-verified final inputs on a read-only Docker volume completed all six cases and the coverage contradiction. The pinned checker returned **`s VERIFIED UNSAT`** against the original 9,241-clause DIMACS. The checker took **1,552.021 seconds**, the container's measured memory peak was **7,317,499,904 bytes**, and each pipeline stage exited zero. The receipt binds the complete raw proof stream to its SHA-256. [Original-formula replay and earlier limits](split-evidence/root-replay-attempts.json)

A control tested the LRAT trimmer bundled in the pinned CaDiCaL release. It reduced case 1 from 156,201,642 to 152,566,487 bytes, and the original checker accepted the trimmed proof against the same case formula. [Trimmer control](split-evidence/root-replay-attempts.json)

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

For cases 2 and 3, use the corresponding frozen plan and substitute its parent formula and branch budget in the procedure above. Run the four branch producers concurrently within the plan's shared watchdog. The assembler checks the precise branch CNFs and replays the assembled proof against the original parent formula. Run its case 2 and case 3 invocations with a 2,100-second cap, a fresh output directory, and a writable `/work` tmpfs. The successful case 2 replay uses four CPUs and 4 GiB. The case 3 replay uses three CPUs and 2.5 GiB. Set `TMPDIR=/work` for the C++ compiler.

For the trimming control, extract `cadical-rel-3.0.1/test/cnf/lrat-trim.c` from the pinned CaDiCaL archive. Build it with `gcc -O3 -DNDEBUG` in the offline C++ image. Run `lrat-trim -a --no-check /input/case1.cnf /parts/case1.lrat /out/trimmed-case1.lrat`. Check the output with the pinned `lsr-check -s /input/case1.cnf /out/trimmed-case1.lrat`.

The case 6 producer uses two CPUs, 1.5 GiB, and 64 PIDs. With the author formulas and binaries mounted at `/input`, prepare a fresh writable `/out` and a `/work` tmpfs. Run this inside the offline C++ image.

```bash
set -euo pipefail
mkfifo /work/case6.lrat
(gzip -1 < /work/case6.lrat | split -b 128M -d -a 2 - /out/case6.lrat.gz.part-) &
writer=$!
solver=0
timeout --kill-after=10s 5400s /input/bin/cadical --forcephase --scorefactor=950 --sat --lrat --binary=false \
  /input/case6.cnf /work/case6.lrat > /out/case6.solver.log 2>&1 || solver=$?
if [ "$solver" -ne 20 ]; then kill "$writer" 2>/dev/null || true; fi
wait "$writer"
test "$solver" -eq 20
grep -qx 's UNSATISFIABLE' /out/case6.solver.log
(cd /out && sha256sum case6.lrat.gz.part-*) > /out/segments.sha256
timeout --kill-after=5s 1800s bash -euo pipefail -c '
  cat /out/case6.lrat.gz.part-* | gzip -dc | /input/bin/lsr-check -s /input/case6.cnf
' > /out/case6.lsr-check.log
grep -x 's VERIFIED UNSAT' /out/case6.lsr-check.log
```

To stream a full recomposition when all branch proofs are available, pass the binder an extra fresh path `/out/mapping.txt`. It records the original live clause IDs and the negated cube for each stage. Compile `assemble-split.cc` with the flags in `assemble-split.sh`. Mount the raw text proofs or use FIFOs named `case1.lrat` through `case6.lrat` and `coverage.lrat` in `/proofs`. The checker receives the resulting stream against the original formula.

For the Docker-managed input run, copy the sixteen case 6 segments and their manifest into a local Docker volume. Verify `sha256sum --check segments.sha256` after the copy. Copy the raw case 1 and coverage proofs into the same volume and verify their hashes against the [short-branch receipt](short-branches.json). Mount the volume read-only in the checker container. Use the same four CPUs, 7,000 MiB resident limit, 1,840 MiB swap allowance, 128 PID limit, and 4,200-second watchdog as the Windows-backed retry.

```bash
set -o pipefail
(cat /out/symmetry.lsr && /work/assemble --compose /out/mapping.txt /proofs) |
  /input/bin/lsr-check -s /input/base.cnf
```
