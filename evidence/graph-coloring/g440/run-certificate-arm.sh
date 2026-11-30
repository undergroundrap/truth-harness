#!/bin/bash
set -euo pipefail

arm=$1
test ! -e /out/proof.lrat
settings=$(python3 - "$arm" <<'PY'
import json
import sys
from pathlib import Path

def read(path):
    return json.loads(Path(path).read_bytes())

arm = sys.argv[1]
plan = read("/source/evidence/graph-coloring/g440/certificate-plan.json")
frozen = read("/source/evidence/graph-coloring/g440/certificate-inputs.json")
assert arm in plan["arms"]
hashes = {**frozen["artifacts"], **{row["name"] + ".cnf": row["sha256"] for row in frozen["split"]["branches"]}}
print(hashes[arm + ".cnf"])
print(plan["solverSha256"])
print(plan["limits"]["solverSecondsPerArm"])
print(plan["limits"]["proofBytesPerArm"] // 1024)
print(*plan["solverArgs"], sep="\n")
PY
)
mapfile -t settings <<< "$settings"
printf '%s  %s\n' "${settings[0]}" "/input/$arm.cnf" "${settings[1]}" /tools/cadical | sha256sum -c

cpu_total() {
  awk '$1 == "usage_usec" { print $2 }' /sys/fs/cgroup/cpu.stat
}

export LC_ALL=C
started=$(date -u +%FT%TZ)
begin=$SECONDS
cpu_start=$(cpu_total)
solver=0
(
  ulimit -f "${settings[3]}"
  exec timeout -k 5s "${settings[2]}s" /tools/cadical "${settings[@]:4}" "/input/$arm.cnf" /out/proof.lrat
) > /out/solver.log 2>&1 || solver=$?
solver_seconds=$((SECONDS - begin))
cpu_used=$(($(cpu_total) - cpu_start))
peak=$(cat /sys/fs/cgroup/memory.peak)
bytes=0
proof_sha=none
if test -f /out/proof.lrat; then
  bytes=$(wc -c < /out/proof.lrat)
  proof_sha=$(sha256sum /out/proof.lrat | cut -d ' ' -f 1)
fi
printf '%s\n' "arm=$arm" "started=$started" "formula_sha256=${settings[0]}" \
  "solver_exit=$solver" "solver_seconds=$solver_seconds" "cpu_microseconds=$cpu_used" \
  "peak_bytes=$peak" "proof_bytes=$bytes" "proof_sha256=$proof_sha" | tee /out/limits.txt
