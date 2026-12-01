#!/bin/bash
set -euo pipefail

inputs=$1
checker=$2
here=$(dirname "$0")
expected=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["checkerSha256"])' "$here/normalized-plan.json")
printf '%s  %s\n' "$expected" "$checker" | sha256sum -c >&2
prefix=$(timeout -k 3s 90s "$checker" -s "$inputs/original.cnf" "$inputs/normalize.lrat")
grep -qxF 's VALID' <<< "$prefix"
cover=$(timeout -k 3s 90s "$checker" -s "$inputs/coverage.cnf" "$inputs/coverage.lrat")
grep -qxF 's VERIFIED UNSAT' <<< "$cover"

reject() {
  local result rc=0
  result=$(timeout -k 3s 90s "$checker" -s "$1" "$2" 2>&1) || rc=$?
  test "$rc" -eq 1 && ! grep -qxE 's (VALID|VERIFIED UNSAT)' <<< "$result"
}

reject "$inputs/original.cnf" "$inputs/bad-anchor-pivot.lrat"
reject "$inputs/coverage-missing.cnf" "$inputs/coverage.lrat"
cat <<'JSON'
{
  "normalization": "VALID",
  "coverage": "VERIFIED UNSAT",
  "badAnchorPivotExit": 1,
  "missingColorExit": 1
}
JSON
