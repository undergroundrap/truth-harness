#!/bin/sh
set -eu
reference=/repo/docs/examples/lean-weighted-closure
cd "$reference"
sha256sum -c SHA256SUMS

version=$(lean --version)
printf '%s\n' "$version"
case "$version" in
  *'version 4.36.0, x86_64-unknown-linux-gnu, commit 611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9,'*) ;;
  *) echo 'Lean version mismatch' >&2; exit 1 ;;
esac

audit_axioms() {
  node --input-type=module - "$@" <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const [log, ...expected] = process.argv.slice(2);
const allowed = new Set(["propext", "Classical.choice", "Quot.sound"]);
const lines = readFileSync(log, "utf8").trim().split("\n");
const actual = [];
for (const line of lines) {
  const entry = /^'([^']+)' (?:does not depend on any axioms|depends on axioms: \[([^\]]*)\])$/.exec(line);
  assert(entry, line);
  assert((entry[2] ? entry[2].split(", ") : []).every(a => allowed.has(a)), line);
  actual.push(entry[1]);
}
assert.deepEqual(actual.sort(), expected.sort());
console.log("AXIOM_ALLOWLIST_PASS", log, actual.length);
JS
}

cd /tmp
export LEAN_PATH=/tmp
cp "$reference/Weighted.lean" "$reference/Finite.lean" "$reference/Toy.lean" .
lean -DwarningAsError=true -o Weighted.olean Weighted.lean
lean -DwarningAsError=true -o Finite.olean Finite.lean
lean -DwarningAsError=true Toy.lean > toy.log || { cat toy.log; exit 1; }
cat toy.log
audit_axioms toy.log WeightedClosure.label_at_prefix WeightedClosure.excludes \
  ThreeState.budgetTwoExcludes ThreeState.dearArrivalUsesCheaperLabel \
  ThreeState.budgetThreeMissing ThreeState.omittedRequiredEdge \
  ThreeState.budgetThreeWithGoalCovered ThreeState.budgetThreeWithGoalUnsafe ThreeState.actualGoalAtThree
echo 'THREE_STATE_PASS budget=2:covered-safe, budget=3:missing-successor-or-goal'

{ printf 'import Lean\n'; cat "$reference/../lean-sorting-closure/ReadLayer.lean"; } > ReadLayer.lean
cp "$reference/ChoiceOneByte.lean" .
lean -DwarningAsError=true -o ReadLayer.olean ReadLayer.lean
lean -DwarningAsError=true ChoiceOneByte.lean > choice.log || { cat choice.log; exit 1; }
cat choice.log
audit_axioms choice.log ChoiceOneByte.encodingCheck ChoiceOneByte.targetTruthTable \
  ChoiceOneByte.seedBytes ChoiceOneByte.successorBytes ChoiceOneByte.covered \
  ChoiceOneByte.nonaccepting ChoiceOneByte.excludesWithinOneByte
echo 'CHOICE_ONE_BYTE_LEAN_PASS budget=1, layer-bytes=80, basis=92/96/97'

cat > ExtraAxiom.lean <<'EOF'
axiom unexpected : False
theorem extraAxiomControl : 1 = 0 := False.elim unexpected
#print axioms extraAxiomControl
EOF
lean -DwarningAsError=true ExtraAxiom.lean > extra.log || { cat extra.log; exit 1; }
grep -Fx "'extraAxiomControl' depends on axioms: [unexpected]" extra.log
if audit_axioms extra.log extraAxiomControl > rejected.log 2>&1; then
  echo 'Axiom allowlist unexpectedly accepted extra axiom' >&2
  exit 1
fi
grep -F "AssertionError [ERR_ASSERTION]: 'extraAxiomControl' depends on axioms: [unexpected]" rejected.log
echo 'EXTRA_AXIOM_REJECTED'
