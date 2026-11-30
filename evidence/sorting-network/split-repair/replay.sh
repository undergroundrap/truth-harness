#!/bin/sh
set -efu

case "${1:-}" in
  local) first=18; join=34; count=12; input=inputs.txt ;;
  wide) first=0; join=25; count=12; input=inputs.txt ;;
  local-24) first=18; join=34; count=24; input=inputs-24.txt ;;
  *) echo "Choose local, wide, or local-24." >&2; exit 2 ;;
esac

root=/inputs/split-repair
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT HUP INT TERM
g++ -DTRUTH_SORT_SAMPLE_WORDS="$count" -std=c++20 -Wall -Wextra -Werror -pedantic -O3 -I/inputs/neighborhood "$root/repair.cpp" -o "$tmp/repair"
timeout 900 "$tmp/repair" "$first" "$join" < "$root/$input" > "$tmp/result.jsonl"
cmp "$tmp/result.jsonl" "$root/$1.jsonl"
tail -n 1 "$tmp/result.jsonl"
