#!/bin/bash
set -euo pipefail

source_file=/inputs/SpectralChain.lean
theorem=TruthHarness.matrix_trace_deficit_of_charpoly_factor
roots=$(lean --run /opt/truth-harness/lean-export-compare.lean roots "$theorem")
imports=$(lake env printenv LEAN_PATH)
scratch=$(mktemp -d)
{
  sed -n '1,4p' "$source_file"
  printf '\n'
  sed -n '/^open scoped BigOperators Matrix.Norms.Operator NNReal$/,/^end TruthHarness$/p' "$source_file"
} > "$scratch/solution.lean"
printf 'Subclaim source SHA-256\n'
sha256sum "$scratch/solution.lean"
cd "$scratch"
export LEAN_PATH="$scratch:$imports"
timeout 180s bash -o pipefail -c 'lean -o solution.olean solution.lean && leanexport solution -- "$@" | wc -c' _ $roots
