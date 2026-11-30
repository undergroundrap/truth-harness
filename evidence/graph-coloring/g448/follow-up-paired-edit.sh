#!/bin/bash
set -euo pipefail

case_index=$1
four_sha=$2
[[ "$case_index" =~ ^(0|[1-9][0-9]*)$ && "$four_sha" =~ ^[0-9a-f]{64}$ ]]
four="/input/$case_index-four.cnf"
five="/input/$case_index-five.cnf"
proof=/out/proof.lrat
solver=/tools/cadical
checker=/tools/lsr-check

printf '%s  %s\n' "$four_sha" "$four" \
  a5770e4279edc02c212abb6cfb185ed8f789400effb655bf72c6afecc6afb7d5 "$solver" \
  4391d7029e33d3f6f6d985e2482192ddb10be8ea4f80aaeac4a00513593c53e2 "$checker" | sha256sum -c
test -s "$five"
test ! -e "$proof"
ulimit -f 524288

cpu_total() {
  awk '$1 == "usage_usec" { print $2 }' /sys/fs/cgroup/cpu.stat
}

started=$(date --utc +%FT%TZ)
solver_start=$(date +%s)
cpu_start=$(cpu_total)
solver_exit=0
checker_exit=not-run
five_exit=not-run
four_refutation=unverified
checker_seconds=0
five_seconds=0
timeout -k 3s 900s "$solver" --forcephase --scorefactor=950 --sat --lrat --binary=false \
  "$four" "$proof" > /out/four-solver.log 2>&1 || solver_exit=$?
solver_seconds=$(($(date +%s) - solver_start))

if test "$solver_exit" = 20 && grep -qx 's UNSATISFIABLE' /out/four-solver.log; then
  checker_start=$(date +%s)
  checker_exit=0
  timeout -k 3s 180s "$checker" -s "$four" "$proof" \
    > /out/lsr-check.log 2>&1 || checker_exit=$?
  checker_seconds=$(($(date +%s) - checker_start))
  if test "$checker_exit" = 0 && grep -qx 's VERIFIED UNSAT' /out/lsr-check.log; then
    four_refutation=verified
    five_start=$(date +%s)
    five_exit=0
    timeout -k 3s 60s "$solver" --forcephase --scorefactor=950 --sat "$five" \
      > /out/five-solver.log 2>&1 || five_exit=$?
    five_seconds=$(($(date +%s) - five_start))
  fi
fi
cpu_used=$(($(cpu_total) - cpu_start))
proof_bytes=0
proof_sha=none
if test -f "$proof"; then
  proof_bytes=$(wc -c < "$proof")
  proof_sha=$(sha256sum "$proof" | cut -d ' ' -f 1)
fi

printf '%s\n' \
  "case_index=$case_index" "started_utc=$started" "finished_utc=$(date --utc +%FT%TZ)" \
  "solver_exit=$solver_exit" "solver_wall_seconds=$solver_seconds" \
  "checker_exit=$checker_exit" "checker_wall_seconds=$checker_seconds" "four_refutation=$four_refutation" \
  "five_solver_exit=$five_exit" "five_solver_wall_seconds=$five_seconds" \
  "cpu_microseconds=$cpu_used" "cgroup_peak_bytes=$(cat /sys/fs/cgroup/memory.peak)" \
  "proof_bytes=$proof_bytes" "proof_sha256=$proof_sha" | tee /out/limits.txt
