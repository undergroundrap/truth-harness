#!/bin/bash
set -euo pipefail

inputs=$1
checker=$2
here=$(dirname "$0")
expected=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["checkerSha256"])' "$here/certificate-plan.json")
printf '%s  %s\n' "$expected" "$checker" | sha256sum -c >&2
binding=$(python3 -B "$here/verify-certificate-inputs.py" "$inputs")
prefix=$(timeout -k 3s 90s "$checker" -s "$inputs/original.cnf" "$inputs/strengthening.lrat")
grep -qxF 's VALID' <<< "$prefix"
cover=$(timeout -k 3s 90s "$checker" -s "$inputs/coverage.cnf" "$inputs/coverage.lrat")
grep -qxF 's VERIFIED UNSAT' <<< "$cover"
wrong=0
missing=$(timeout -k 3s 90s "$checker" -s "$inputs/coverage-missing.cnf" "$inputs/coverage.lrat" 2>&1) || wrong=$?
test "$wrong" -eq 1
if grep -qxF 's VERIFIED UNSAT' <<< "$missing"; then exit 1; fi
python3 - "$binding" "$wrong" <<'PY'
import json
import sys

receipt = json.loads(sys.argv[1])
receipt.update(prefixVerdict="VALID", coverageVerdict="VERIFIED UNSAT", missingCoverageExit=int(sys.argv[2]))
print(json.dumps(receipt, indent=2))
PY
