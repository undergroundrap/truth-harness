#!/bin/sh
set -efu

case "$1" in
  export)
    # The stage mounts one submitted source. The scratch directory disappears
    # with the container, including compiled modules and any diagnostics.
    module=$2
    roots=$(lean --run /opt/truth-harness/lean-export-compare.lean roots "$3")
    dir=$(mktemp -d)
    cd "$dir"
    cp /inputs/source.lean "$module.lean"
    export LEAN_PATH="$dir"
    lean -o "$module.olean" "$module.lean" >compile.log 2>&1
    set -- $roots
    exec leanexport "$module" -- "$@"
    ;;
  compare)
    exec lean --run /opt/truth-harness/lean-export-compare.lean compare "$2"
    ;;
  lean)
    exec leanchecker --silent --from-export /inputs/solution.ndjson
    ;;
  nanoda)
    cat >/tmp/nanoda.json <<'EOF'
{"use_stdin":false,"export_file_path":"/inputs/solution.ndjson","permitted_axioms":["propext","Quot.sound","Classical.choice"],"unpermitted_axiom_hard_error":false,"num_threads":2,"nat_extension":true,"string_extension":true}
EOF
    exec nanoda_bin /tmp/nanoda.json
    ;;
  *)
    exit 2
    ;;
esac
