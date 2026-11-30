#!/bin/sh
set -euf
status=0

case "$1" in
  compile)
    timeout -k 5s 60s lean -j 2 -o "/compiled/$2.olean" "$2.lean" || status=$?
    ;;
  export)
    timeout -k 5s 60s /bin/sh -ec '
      roots=$(lean --run /opt/truth-harness/lean-export-compare.lean roots "$3")
      export_module() {
        name=$1
        file=$2
        shift 2
        leanexport "$name" -- "$@" > "/output/$file.ndjson"
        test -s "/output/$file.ndjson"
        test "$(wc -c < "/output/$file.ndjson")" -le 16777216
      }
      export_module "$2" challenge $roots
      export_module "$1" solution $roots
    ' export "$2" "$3" "$4" || status=$?
    ;;
  compare|lean|nanoda)
    timeout -k 5s 60s /opt/truth-harness/lean-export-admission.sh "$1" "$2" || status=$?
    ;;
  *) exit 2 ;;
esac
printf 'cgroup_peak_bytes '
cat /sys/fs/cgroup/memory.peak
exit "$status"
