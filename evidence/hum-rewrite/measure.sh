#!/bin/bash
set -euo pipefail

study=$1
out=$2
test -s "$out/input-receipt.json"
mapfile -t args < "$out/compiler-args.txt"
export TMPDIR=/tmp
export HUM_MEASUREMENT_INPUTS="$out/benchmark-input.rs"

rustc --version --verbose > "$out/rustc.txt"
grep -Fqx "commit-hash: $(cat "$out/compiler-commit.txt")" "$out/rustc.txt"
objdump --version > "$out/objdump.txt"
sed -n '/^model name/{p;q;}' /proc/cpuinfo > "$out/cpu.txt"

for variant in baseline candidate; do
  dir="$out/$variant"
  crate="$dir/crates/hum-sha256/src/lib.rs"
  rustc "${args[@]}" --crate-type lib --emit obj "$dir/majority.rs" -o "$dir/majority.o"
  (
    cd "$dir"
    objdump -d -M intel --disassemble=hum_majority majority.o > instructions.txt
    objdump -r -j .text.hum_majority majority.o > relocations.txt
    if grep -q 'RELOCATION RECORDS FOR' relocations.txt; then
      echo 'Unexpected relocation in the measured symbol' >&2
      exit 1
    fi
    objcopy --dump-section .text.hum_majority=majority.bin majority.o
    sha256sum majority.bin > majority.sha256
    wc -c < majority.bin > code-bytes.txt
    grep -Ec '^[[:space:]]*[[:xdigit:]]+:[[:space:]]+' instructions.txt > instructions-count.txt
  )
  rustc "${args[@]}" --crate-name "hum_sha256_$variant" --test "$crate" -o "$dir/crate-tests"
  "$dir/crate-tests" --test-threads=1 > "$dir/tests.txt"
  rustc "${args[@]}" --crate-name "hum_sha256_$variant" --crate-type rlib \
    "$crate" -o "$dir/libhum_sha256_$variant.rlib"
done

rustc "${args[@]}" "$study/measure.rs" \
  --extern "baseline=$out/baseline/libhum_sha256_baseline.rlib" \
  --extern "candidate=$out/candidate/libhum_sha256_candidate.rlib" \
  -o "$out/measure"
"$out/measure" > "$out/timing.json"
