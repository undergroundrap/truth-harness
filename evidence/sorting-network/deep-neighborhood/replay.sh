#!/bin/sh
set -eu

cd /inputs/deep-neighborhood
case "${1:-}" in
  three) timeout 3600s three-replacements tail < three-replacements.input > /tmp/result; expected=three-replacements.jsonl ;;
  deletion33) timeout 900s three-replacements deletion33 < three-replacements.input > /tmp/result; expected=deletion33.jsonl ;;
  alternate) timeout 900s alternate-14 < alternate-14.input > /tmp/result; expected=alternate-14.jsonl ;;
  beam-1|beam-8) timeout 900s repair-beam "${1#beam-}" < ../neighborhood/inputs.txt > /tmp/result; expected="$1.jsonl" ;;
  *) echo "Choose three, deletion33, alternate, beam-1 or beam-8" >&2; exit 2 ;;
esac
cmp "$expected" /tmp/result
printf '{"status":"replayed","scope":"%s","resultSha256":"%s","containerPeakBytes":%s}\n' "$1" \
  "$(sha256sum /tmp/result | cut -d ' ' -f 1)" "$(cat /sys/fs/cgroup/memory.peak)"
