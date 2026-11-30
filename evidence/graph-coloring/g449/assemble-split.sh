#!/bin/bash
set -euo pipefail

inputs=$1
name=$2
parts=$3
plan=$4
output=$5
here=$(cd -- "$(dirname -- "$0")" && pwd)
case "$name" in case1|case2|case3) ;; *) exit 2 ;; esac
test -x "$inputs/bin/lsr-check"
test -f "$inputs/$name.cnf"
test -d "$output"
test -z "$(ls -A -- "$output")"
scratch=$(mktemp -d /work/g449-assembly.XXXXXX)
mkdir "$scratch/formulas"
python3 "$here/split-lrat.py" prepare "$inputs/$name.cnf" "$plan" "$scratch/formulas"

parameters=$(python3 - "$name" "$plan" "$inputs/$name.cnf" <<'PY'
import json, pathlib, sys
name, plan, formula = sys.argv[1:]
row = json.loads(pathlib.Path(plan).read_bytes())
assert row["case"] == name
with open(formula, encoding="ascii") as cnf:
    _, _, variables, clauses = cnf.readline().split()
assert int(clauses) == row["baseClauses"]
print(variables, clauses, row["firstSplit"], *(child["split"] for child in row["children"]))
PY
)
read -r variables clauses root left right <<< "$parameters"
g++ -std=c++17 -O3 -Wall -Wextra -Werror "$here/assemble-split.cc" -o "$scratch/assemble"

workers=()
trap 'for pid in "${workers[@]}"; do kill "$pid" 2>/dev/null || true; done' EXIT
for branch in split00 split01 split10 split11; do
  cmp "$parts/$branch.cnf" "$scratch/formulas/$branch.cnf"
  read -r label solver compressor _ < "$parts/$branch.result.tsv"
  test "$label" = "$branch"
  test "$solver" -eq 20
  test "$compressor" -eq 0
  mkfifo "$scratch/$branch.lrat"
  gzip -dc "$parts/$branch.lrat.gz" > "$scratch/$branch.lrat" &
  workers+=("$!")
done

mkfifo "$scratch/check.fifo" "$scratch/archive.fifo"
"$inputs/bin/lsr-check" -s "$inputs/$name.cnf" < "$scratch/check.fifo" > "$output/checker.log" 2>&1 &
checker_pid=$!
(set -o pipefail; gzip -1 < "$scratch/archive.fifo" | split -b 128M -d -a 2 - "$output/$name.lrat.gz.part-") &
archive_pid=$!
workers+=("$checker_pid" "$archive_pid")
start=$(date +%s)

set +e
"$scratch/assemble" "$scratch" "$variables" "$clauses" "$root" "$left" "$right" |
  tee --output-error=exit "$scratch/check.fifo" "$scratch/archive.fifo" | sha256sum > "$output/assembled.sha256"
pipeline=("${PIPESTATUS[@]}")
if test "${pipeline[0]}" -ne 0; then
  for pid in "${workers[@]:0:4}"; do kill "$pid" 2>/dev/null || true; done
fi
wait "$checker_pid"
checker_exit=$?
wait "$archive_pid"
archive_exit=$?
unpack_exit=0
for pid in "${workers[@]:0:4}"; do wait "$pid" || unpack_exit=$?; done
workers=()
set -e

printf 'assemble_exit=%s\ntee_exit=%s\nhash_exit=%s\nchecker_exit=%s\narchive_exit=%s\nunpack_exit=%s\nwall_seconds=%s\ncgroup_peak_bytes=%s\n' \
  "${pipeline[0]}" "${pipeline[1]}" "${pipeline[2]}" "$checker_exit" "$archive_exit" "$unpack_exit" \
  "$(($(date +%s) - start))" "$(cat /sys/fs/cgroup/memory.peak)" | tee "$output/limits.txt"
test "${pipeline[0]}" -eq 0
test "${pipeline[1]}" -eq 0
test "${pipeline[2]}" -eq 0
test "$checker_exit" -eq 0
test "$archive_exit" -eq 0
test "$unpack_exit" -eq 0
grep -x 's VERIFIED UNSAT' "$output/checker.log"
(cd "$output" && sha256sum "$name".lrat.gz.part-*) > "$output/segments.sha256"
