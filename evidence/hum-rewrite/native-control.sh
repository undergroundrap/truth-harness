#!/bin/bash
set -euo pipefail

hum=$1
out=$2
printf '{\n  "native": [\n'
separator=''
for input in -9223372036854775808 -1 0 1 9223372036854775807; do
  case "$input" in
    -*) expected=negative ;;
    0) expected=zero ;;
    *) expected=positive ;;
  esac
  "$hum" run --native --allow stdout.write programs/integer_sign.hum --args "$input" \
    > "$out/$input.out" 2> "$out/$input.err"
  printf '%s' "$expected" | cmp - "$out/$input.out"
  test ! -s "$out/$input.err"
  printf '%s    {"input":"%s","stdout":"%s","exit":0}' "$separator" "$input" "$expected"
  separator=$',\n'
done
denied=0
"$hum" run --native programs/integer_sign.hum --args -1 \
  > "$out/denied.out" 2> "$out/denied.err" || denied=$?
test "$denied" = 1
test ! -s "$out/denied.out"
grep -Fxq 'OutputError.default_empty_grant_set_v0: stdout.write operator consent denied' "$out/denied.err"
printf '\n  ],\n  "withoutConsent":{"input":"-1","stdout":"","exit":1,"error":"stdout.write operator consent denied"}\n}\n'
