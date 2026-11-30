#!/bin/bash
set -euo pipefail

upstream=$1
manifest=$2
output=$3
budget=${4:-10800}
case "$budget" in ''|*[!0-9]*|0) exit 2 ;; esac

python3 - "$upstream" "$manifest" <<'PY'
import hashlib
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
with open(sys.argv[2]) as source:
    pins = json.load(source)["sha256"]
for name, expected in pins.items():
    actual = hashlib.sha256((root / name).read_bytes()).hexdigest()
    if actual != expected:
        raise SystemExit("SHA-256 mismatch for " + name)
PY

scratch=$(mktemp -d /work/g449.XXXXXX)
mkdir "$scratch/bin" "$scratch/job"
# The pinned base image lacks column. The upstream invocation only formats the final table.
printf '#!/bin/sh\nfor arg do :; done\ncat "$arg"\n' > "$scratch/bin/column"
chmod +x "$scratch/bin/column"
export PATH="$scratch/bin:$PATH"
export WORK="$scratch/job"
ln -s "$output/results.tsv" "$WORK/results.tsv"
ln -s "$output/lsr-check.log" "$WORK/lsr-check.log"

begin=$SECONDS
set +e
timeout --kill-after=15s "${budget}s" bash -c '
  source "$0"
  printf "generator_exit=%s\nlsr_checker_exit=%s\n" "${codes[0]}" "${codes[1]}"
  test "${codes[0]}" -eq 0 && test "${codes[1]}" -eq 0
' "$upstream/verify.sh" 2>&1 | tee "$output/stream.log"
status=("${PIPESTATUS[@]}")
set -e

for artifact in base.cnf dsr-trim.log case{1,2,3,4,5,6}.solver.log coverage.solver.log; do
  if [ -f "$WORK/$artifact" ]; then cp "$WORK/$artifact" "$output/"; fi
done
printf 'exit=%s\nlog_exit=%s\nwall_seconds=%s\ncgroup_peak_bytes=%s\nbudget_seconds=%s\n' \
  "${status[0]}" "${status[1]}" "$((SECONDS - begin))" "$(cat /sys/fs/cgroup/memory.peak)" "$budget" |
  tee "$output/limits.txt"

test "${status[1]}" -eq 0
if [ "${status[0]}" -ne 0 ]; then exit "${status[0]}"; fi
grep -qx 's VERIFIED UNSAT' "$output/lsr-check.log"
sha256sum "$output/base.cnf"
