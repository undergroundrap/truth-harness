#!/bin/bash
set -euo pipefail

coordinates=$1
output=$2
directory=$(cd -- "$(dirname -- "$0")" && pwd)
scope="$directory/research-scope.json"
published="$directory/witness-reuse"
matched="$directory/matched-colorings"
frontier="$directory/frontier-447"

mkdir "$output/seeds"
replay_seed() {
  local label=$1 mode=$2 log=$3 score=$4
  node "$directory/search-447.mjs" "$mode" "$coordinates" "$scope" "$log" \
    "$output/seeds/$label.json" > "$output/seeds/$label-score.json"
  cmp "$output/seeds/$label-score.json" "$score"
}

replay_seed full-base --replay "$frontier/baseline.jsonl" "$frontier/full-baseline-score.json"
replay_seed base --replay-baseline-prefix "$matched/baseline.jsonl" "$matched/baseline-score.json"
replay_seed normalized --replay-normalized "$matched/normalized.jsonl" "$matched/normalized-score.json"
replay_seed triangles --replay-triangles "$matched/triangles.jsonl" "$matched/triangles-score.json"
for trial in guarded phase-hints; do
  node "$directory/guarded-search.mjs" --replay "$coordinates" "$scope" "$frontier/$trial.jsonl" \
    "$output/seeds/$trial.json" > "$output/seeds/$trial-score.json"
  cmp "$output/seeds/$trial-score.json" "$frontier/$trial-score.json"
done

seeds=(
  "$output/seeds/full-base.json" "$output/seeds/base.json" "$output/seeds/normalized.json"
  "$output/seeds/triangles.json" "$output/seeds/guarded.json" "$output/seeds/phase-hints.json"
  "$matched/neighbors.json" "$matched/two-hops.json"
)
node "$directory/deletion-reuse.mjs" --repair-donors "$coordinates" "$scope" \
  "${seeds[@]}" "$frontier/rotation-score.json" > "$output/donor-study.json"
cmp "$output/donor-study.json" "$published/donor-study.json"
node "$directory/deletion-reuse.mjs" --rotate-donors "$coordinates" "$scope" \
  "$output/donor-study.json" "$frontier/rotation-score.json" > "$output/donor-rotations.json"
cmp "$output/donor-rotations.json" "$published/donor-rotations.json"
seeds+=("$output/donor-study.json" "$output/donor-rotations.json")
node "$directory/rotation-447.mjs" "$coordinates" "$scope" "${seeds[@]}" > "$output/donor-census.json"
cmp "$output/donor-census.json" "$published/donor-census.json"

census="$output/donor-census.json"
for trial in 1 2 3; do
  name="round-$trial"
  work="$output/$name"
  mkdir "$work"
  node "$directory/rank-witnesses.mjs" "$coordinates" "$scope" "$census" "$work" "${seeds[@]}"
  seeds+=("$work/default.json" "$work/ranked.json")
  census="$work/census.json"
  node "$directory/rotation-447.mjs" "$coordinates" "$scope" "${seeds[@]}" > "$census"
  for file in plan.json default.json ranked.json census.json; do
    cmp "$work/$file" "$published/$name/$file"
  done
done

work="$output/distinct"
mkdir "$work"
node "$directory/rank-witnesses.mjs" --distinct "$coordinates" "$scope" "$census" "$work" "${seeds[@]}"
node "$directory/rotation-447.mjs" "$coordinates" "$scope" "${seeds[@]}" \
  "$work/ranked.json" "$work/distinct.json" > "$work/census.json"
for file in plan.json ranked.json distinct.json census.json; do
  cmp "$work/$file" "$published/distinct/$file"
done

mkdir "$output/wide"
for trial in 1 2; do
  name="wide/round-$trial"
  work="$output/$name"
  mkdir "$work"
  node "$directory/rank-witnesses.mjs" --wide "$coordinates" "$scope" "$census" "$work" "${seeds[@]}"
  seeds+=("$work/ranked.json" "$work/distinct.json")
  census="$work/census.json"
  node "$directory/rotation-447.mjs" "$coordinates" "$scope" "${seeds[@]}" > "$census"
  for file in plan.json ranked.json distinct.json census.json; do
    cmp "$work/$file" "$published/$name/$file"
  done
done

mkdir "$output/complete"
node "$directory/rotation-447.mjs" "$coordinates" "$scope" --witnesses "$output/complete/witnesses.json" \
  "${seeds[@]}" > "$output/complete/final-census.json"
node "$directory/verify-neighborhood.mjs" "$coordinates" "$scope" "$output/complete/witnesses.json" \
  > "$output/complete/receipt.json"
for file in witnesses.json final-census.json receipt.json; do
  cmp "$output/complete/$file" "$published/complete/$file"
done
printf '%s\n' 'Donor and ranked witness evidence reproduced.'
