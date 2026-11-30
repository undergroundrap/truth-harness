#!/bin/bash
set -euo pipefail

study=$1
prepared=$2
out=$3
mapfile -t flags < "$prepared/compiler-args.txt"
rustc --version --verbose > "$out/rustc.txt"
grep -Fqx "commit-hash: $(cat "$prepared/compiler-commit.txt")" "$out/rustc.txt"
cat /sys/fs/cgroup/cpuset.cpus.effective > "$out/cpus.txt"
test "$(cat "$out/cpus.txt")" = 15
export TMPDIR=/tmp
export HUM_MEASUREMENT_INPUTS="$out/repeat-input.rs"
mkdir "$out/lib" "$out/blocks"
test ! -e "$out/runs.jsonl"

for variant in baseline candidate; do
  for identity in a b; do
    v="$out/lib/$variant-$identity"
    mkdir "$v"
    rustc "${flags[@]}" --crate-name "hum_timing_$identity" --crate-type rlib \
      "$prepared/$variant/crates/hum-sha256/src/lib.rs" -o "$v/libhum_timing_$identity.rlib"
  done
done

build_benchmark() {
  local layout=$1 first=$2 second=$3
  rustc "${flags[@]}" "$study/measure.rs" \
    --extern "baseline=$out/lib/$first" --extern "candidate=$out/lib/$second" -o "$out/measure-$layout"
  nm -S "$out/measure-$layout" | grep -E 'hum_timing_[ab]14digest_checked' > "$out/symbols-$layout.txt"
}
build_benchmark AB baseline-a/libhum_timing_a.rlib candidate-b/libhum_timing_b.rlib
build_benchmark BA baseline-b/libhum_timing_b.rlib candidate-a/libhum_timing_a.rlib
build_benchmark AA baseline-a/libhum_timing_a.rlib baseline-b/libhum_timing_b.rlib
sha256sum "$out"/measure-* > "$out/benchmarks.sha256"

blocks=$(cat "$out/blocks.txt")
layouts=(AB BA AA)
for ((i=0; i<blocks; i++)); do
  layout=${layouts[i % 3]}
  first=baseline
  args=()
  if ((i / 3 % 2 == 1)); then first=candidate; args=(--candidate-first); fi
  start=$(date --utc +%FT%TZ)
  code=0
  "$out/measure-$layout" "${args[@]}" > "$out/blocks/$i.json" 2> "$out/blocks/$i.stderr" || code=$?
  printf '{"block":%s,"layout":"%s","first":"%s","started":"%s","finished":"%s","exit":%s}\n' \
    "$i" "$layout" "$first" "$start" "$(date --utc +%FT%TZ)" "$code" | tee -a "$out/runs.jsonl"
done
