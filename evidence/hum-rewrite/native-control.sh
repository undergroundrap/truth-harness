#!/bin/bash
set -euo pipefail

hum=$1
out=$2
mode=${3-}
test -z "$mode" || test "$mode" = --capture
printf '{\n  "native": [\n'
separator=''
for input in -9223372036854775808 -1 0 1 9223372036854775807; do
  case "$input" in
    -*) expected=negative ;;
    0) expected=zero ;;
    *) expected=positive ;;
  esac
  if test "$mode" = --capture; then
    export TH_HUM_SIGN_CODE="$out/$input.bin"
  fi
  "$hum" run --native --allow stdout.write programs/integer_sign.hum --args "$input" \
    > "$out/$input.out" 2> "$out/$input.err"
  printf '%s' "$expected" | cmp - "$out/$input.out"
  test ! -s "$out/$input.err"
  if test "$mode" = --capture; then
    test -s "$TH_HUM_SIGN_CODE"
    cmp "$out/-9223372036854775808.bin" "$TH_HUM_SIGN_CODE"
  fi
  printf '%s    {"input":"%s","stdout":"%s","exit":0}' "$separator" "$input" "$expected"
  separator=$',\n'
done
if test "$mode" = --capture; then
  export TH_HUM_SIGN_CODE="$out/denied.bin"
fi
denied=0
"$hum" run --native programs/integer_sign.hum --args -1 \
  > "$out/denied.out" 2> "$out/denied.err" || denied=$?
test "$denied" = 1
test ! -s "$out/denied.out"
if test "$mode" = --capture; then
  test ! -e "$TH_HUM_SIGN_CODE"
fi
grep -Fxq 'OutputError.default_empty_grant_set_v0: stdout.write operator consent denied' "$out/denied.err"
printf '\n  ],\n  "withoutConsent":{"input":"-1","stdout":"","exit":1,"error":"stdout.write operator consent denied"}\n}\n'
