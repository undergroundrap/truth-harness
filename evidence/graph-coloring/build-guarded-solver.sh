#!/bin/bash
set -euo pipefail

archive=$1
driver=$2
output=$3
pin=0a8ea563b5a25f5aa064634814edab45cc0e45111ea0f5d412a565f806fd7e11
printf '%s  %s\n' "$pin" "$archive" | sha256sum --check --status
build=$(mktemp -d /work/cadical.XXXXXX)
tar -xzf "$archive" -C "$build"
tree="$build/cadical-rel-3.0.1"
(
  cd "$tree"
  ./configure
  make -j2
) > "$build/compile.log" 2>&1 || { tail -n 35 "$build/compile.log"; exit 1; }
g++ -std=c++20 -O3 -Wall -Wextra -Werror -pedantic -pthread -I "$tree/src" \
  "$driver" "$tree/build/libcadical.a" -o "$output"
