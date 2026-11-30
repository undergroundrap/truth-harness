#!/bin/bash
set -euo pipefail
mapfile -t args < /config/compiler-args.txt
rustc "${args[@]}" --crate-name hum_sha256 --crate-type lib --emit llvm-ir,obj \
  --out-dir /out /pinned/crates/hum-sha256/src/lib.rs
nm -S --size-sort /out/hum_sha256.o > /out/symbols.txt
