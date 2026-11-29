#Requires -Version 7.4
param([string]$Docker = 'docker', [string]$Image = 'truth-harness:lean-export-admission')

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$fixtures = Join-Path $root 'docs/examples/lean-export-proof'
$runner = Join-Path $PSScriptRoot 'lean-export-proof.ps1'
$testParent = Join-Path $root '.truth-harness'
$work = Join-Path $testParent ('lean-export-test-' + [guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $work | Out-Null
$challenge = Join-Path $fixtures 'Challenge.lean'
$solution = Join-Path $fixtures 'Solution.lean'
$solutionText = [IO.File]::ReadAllText($solution)
$theorem = 'preserves_adjacent_lift'
$common = @{ Docker = $Docker; Image = $Image; Challenge = $challenge; Theorem = $theorem }

function Fixture([string]$Name, [string]$Text) {
  $file = Join-Path $work "$Name.lean"
  [IO.File]::WriteAllText($file, $Text)
  return $file
}

function Require-Rejection([string]$Name, [string]$Message, [scriptblock]$Run) {
  try {
    $null = & $Run
  } catch {
    if (-not $_.Exception.Message.StartsWith($Message)) { throw }
    Write-Output "PASS $Name"
    return
  }
  throw "Proof control unexpectedly accepted ($Name)."
}

$packet = Join-Path $work 'accepted'
$accepted = & $runner @common -Solution $solution -Packet $packet
$replayed = & $runner @common -Replay -Packet $packet
$receipt = $accepted | ConvertFrom-Json
if ($receipt.trust -cne 'proved' -or ($receipt.kernels -join ',') -cne 'lean,nanoda' -or $replayed -cne $accepted) {
  throw 'The two checked verdicts differ or fail the requested proof policy.'
}
Write-Output 'PASS cyclic step and identical offline replay'

$wrong = Fixture 'wrong' ($solutionText.Replace(': left + dl < right + dr :=', ': left + dl ≤ right + dr :='))
Require-Rejection 'changed statement' 'Proof stage failed (compare,' {
  & $runner @common -Solution $wrong -Packet (Join-Path $work 'wrong')
}
$shadow = Fixture 'shadow' ($solutionText.Replace('0 ≤ step ∧ step ≤ 1', 'False').Replace('  omega', '  exact False.elim moveLeft'))
Require-Rejection 'changed helper' 'Proof stage failed (compare,' {
  & $runner @common -Solution $shadow -Packet (Join-Path $work 'shadow')
}
$unfinished = Fixture 'unfinished' ($solutionText.Replace('theorem preserves_adjacent_lift',
    "private theorem gap : False := by sorry`n`ntheorem preserves_adjacent_lift").Replace(
    "  unfold UnitStep at moveLeft moveRight`n  omega", '  exact gap.elim'))
Require-Rejection 'unfinished dependency' 'Proof stage failed (compare,' {
  & $runner @common -Solution $unfinished -Packet (Join-Path $work 'unfinished')
}

$nativeChallenge = Fixture 'native-challenge' 'theorem native_control : (2 : Nat) + 2 = 4 := by sorry'
$native = Fixture 'native' 'theorem native_control : (2 : Nat) + 2 = 4 := by native_decide'
Require-Rejection 'generated native axiom' 'Proof stage failed (compare,' {
  & $runner -Docker $Docker -Image $Image -Challenge $nativeChallenge -Theorem native_control -Solution $native -Packet (Join-Path $work 'native')
}

$canary = Fixture 'isolation' ($solutionText + @'

#eval (do
  if ← System.FilePath.pathExists "/inputs/challenge.ndjson" then
    throw <| IO.userError "unexpected challenge export mount"
  let blocked ← try
    IO.FS.writeFile "/opt/truth-harness/write-canary" "synthetic"
    pure false
  catch _ => pure true
  unless blocked do throw <| IO.userError "image was writable"
  let interfaces ← ("/sys/class/net" : System.FilePath).readDir
  unless interfaces.map (·.fileName) == #["lo"] do
    throw <| IO.userError "unexpected network interface"
  let network ← IO.Process.output { cmd := "curl", args := #["--noproxy", "*", "--max-time", "2", "http://192.0.2.1/"] }
  if network.exitCode == 0 then throw <| IO.userError "unexpected network connection"
  : IO Unit)
'@)
$isolated = & $runner @common -Solution $canary -Packet (Join-Path $work 'isolation')
if (($isolated | ConvertFrom-Json).status -cne 'accepted') { throw 'Isolation canaries failed.' }
Write-Output 'PASS synthetic filesystem and network canaries'

$export = Join-Path $packet 'solution.ndjson'
[IO.File]::AppendAllText($export, "corrupted export`n")
Require-Rejection 'changed artifact' 'The checked export bytes differ' {
  & $runner @common -Replay -Packet $packet
}
$receipt.solution_export_sha256 = (Get-FileHash -LiteralPath $export).Hash.ToLowerInvariant()
$receipt | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $packet 'receipt.json') -Encoding utf8NoBOM
Require-Rejection 'malformed export with matching digest' 'Proof stage failed (compare,' {
  & $runner @common -Replay -Packet $packet
}

$ring = Join-Path $root 'docs/examples/lean-ring-order'
$ringSolution = Join-Path $ring 'Solution.lean'
$ringSource = [IO.File]::ReadAllText($ringSolution)
if (-not $ringSource.StartsWith($solutionText.TrimEnd(), [StringComparison]::Ordinal)) {
  throw 'The ring proof no longer carries the reviewed adjacent-lift source.'
}
$ringPacket = Join-Path $work 'ring-order'
$ringArgs = @{ Docker = $Docker; Image = $Image; Challenge = (Join-Path $ring 'Challenge.lean')
  Theorem = 'requires_ring_deviation'; Packet = $ringPacket }
$ringChecked = & $runner @ringArgs -Solution $ringSolution
$ringReplayed = & $runner @ringArgs -Replay
if (($ringChecked | ConvertFrom-Json).trust -cne 'proved' -or $ringChecked -cne $ringReplayed) {
  throw 'The ring-order theorem failed acceptance or identical replay.'
}
Write-Output 'PASS ring-order proof and identical offline replay'

$cut = Fixture 'ring-proof-cut' ($ringSource.Replace("  unfold UnitStep at moveLeft moveRight`n  omega", '  sorry'))
$ringArgs.Packet = Join-Path $work 'ring-proof-cut'
Require-Rejection 'missing adjacent-lift dependency' 'Proof stage failed (compare,' {
  & $runner @ringArgs -Solution $cut
}

$ringArgs.Theorem = 'ring_schedule_cost_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-cost'
$costChecked = & $runner @ringArgs -Solution $ringSolution
$costReplayed = & $runner @ringArgs -Replay
if (($costChecked | ConvertFrom-Json).trust -cne 'proved' -or $costChecked -cne $costReplayed) {
  throw 'The ring cost theorem failed acceptance or identical replay.'
}
Write-Output 'PASS ring cost lower bound and identical offline replay'

$cutCostSource = [regex]::Replace($ringSource,
  '(?ms)^(theorem requires_ring_deviation\b.*? := by\n).*?(?=^private theorem summed_floor\b)',
  '${1}  sorry' + "`n`n")
if ($cutCostSource -ceq $ringSource) { throw 'The ring deviation proof was left intact in the control.' }
$cutCost = Fixture 'ring-cost-cut' $cutCostSource
$ringArgs.Packet = Join-Path $work 'ring-cost-cut'
Require-Rejection 'missing ring deviation dependency' 'Proof stage failed (compare,' {
  & $runner @ringArgs -Solution $cutCost
}

$ringArgs.Theorem = 'relabeled_ring_endpoint_change'
$ringArgs.Packet = Join-Path $work 'ring-endpoint-order'
$endpointChecked = & $runner @ringArgs -Solution $ringSolution
$endpointReplayed = & $runner @ringArgs -Replay
if (($endpointChecked | ConvertFrom-Json).trust -cne 'proved' -or $endpointChecked -cne $endpointReplayed) {
  throw 'The ring endpoint theorem failed acceptance or identical replay.'
}
Write-Output 'PASS sorted ring endpoints and identical offline replay'

$ringArgs.Theorem = 'ring_graph_cost_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-graph-cost'
$graphChecked = & $runner @ringArgs -Solution $ringSolution
$graphReplayed = & $runner @ringArgs -Replay
if (($graphChecked | ConvertFrom-Json).trust -cne 'proved' -or $graphChecked -cne $graphReplayed) {
  throw 'The typed ring graph theorem failed acceptance or identical replay.'
}
Write-Output 'PASS typed ring graph cost bound and identical offline replay'

$ringArgs.Theorem = 'ring_triple_cost_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-triple-cost'
$tripleChecked = & $runner @ringArgs -Solution $ringSolution
$tripleReplayed = & $runner @ringArgs -Replay
if (($tripleChecked | ConvertFrom-Json).trust -cne 'proved' -or $tripleChecked -cne $tripleReplayed) {
  throw 'The ring triple cost theorem failed acceptance or identical replay.'
}
Write-Output 'PASS four-route triple bound and identical offline replay'

$ringArgs.Theorem = 'ring_paid_arc_passes_reachability'
$ringArgs.Packet = Join-Path $work 'ring-reachable-arc'
$reachChecked = & $runner @ringArgs -Solution $ringSolution
$reachReplayed = & $runner @ringArgs -Replay
if (($reachChecked | ConvertFrom-Json).trust -cne 'proved' -or $reachChecked -cne $reachReplayed) {
  throw 'The paid-arc reachability theorem failed acceptance or identical replay.'
}
Write-Output 'PASS paid arc survives both reachability passes and identical offline replay'

foreach ($theorem in @('changed_projected_triple_has_deviation', 'triple_agreement_iff_anchored')) {
  $ringArgs.Theorem = $theorem
  $ringArgs.Packet = Join-Path $work $theorem
  $weightedChecked = & $runner @ringArgs -Solution $ringSolution
  $weightedReplayed = & $runner @ringArgs -Replay
  if (($weightedChecked | ConvertFrom-Json).trust -cne 'proved' -or $weightedChecked -cne $weightedReplayed) {
    throw "Weighted cyclic-order theorem failed acceptance or replay ($theorem)."
  }
  Write-Output "PASS $theorem and identical offline replay"
}

$ringArgs.Theorem = 'ring_route_category_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-route-category'
$routeChecked = & $runner @ringArgs -Solution $ringSolution
$routeReplayed = & $runner @ringArgs -Replay
if (($routeChecked | ConvertFrom-Json).trust -cne 'proved' -or $routeChecked -cne $routeReplayed) {
  throw 'The whole-route category theorem failed acceptance or identical replay.'
}
Write-Output 'PASS whole-route category bound and identical offline replay'

$ringArgs.Theorem = 'ring_vertex_price_discount_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-vertex-prices'
$priceChecked = & $runner @ringArgs -Solution $ringSolution
$priceReplayed = & $runner @ringArgs -Replay
if (($priceChecked | ConvertFrom-Json).trust -cne 'proved' -or $priceChecked -cne $priceReplayed) {
  throw 'The vertex price theorem failed acceptance or identical replay.'
}
Write-Output 'PASS vertex price discount bound and identical offline replay'

$ringArgs.Theorem = 'ring_price_mixture_ceiling'
$ringArgs.Packet = Join-Path $work 'ring-price-mixture'
$mixtureChecked = & $runner @ringArgs -Solution $ringSolution
$mixtureReplayed = & $runner @ringArgs -Replay
if (($mixtureChecked | ConvertFrom-Json).trust -cne 'proved' -or $mixtureChecked -cne $mixtureReplayed) {
  throw 'The vertex price mixture theorem failed acceptance or identical replay.'
}
Write-Output 'PASS vertex price mixture ceiling and identical offline replay'

$ringArgs.Theorem = 'ring_vertex_split_tree_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-vertex-split-tree'
$splitChecked = & $runner @ringArgs -Solution $ringSolution
$splitReplayed = & $runner @ringArgs -Replay
if (($splitChecked | ConvertFrom-Json).trust -cne 'proved' -or $splitChecked -cne $splitReplayed) {
  throw 'The vertex split tree theorem failed acceptance or identical replay.'
}
Write-Output 'PASS vertex split tree bound and identical offline replay'

$ringArgs.Theorem = 'ring_forced_separator_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-forced-separator'
$separatorChecked = & $runner @ringArgs -Solution $ringSolution
$separatorReplayed = & $runner @ringArgs -Replay
if (($separatorChecked | ConvertFrom-Json).trust -cne 'proved' -or $separatorChecked -cne $separatorReplayed) {
  throw 'The forced separator theorem failed acceptance or identical replay.'
}
Write-Output 'PASS forced separator bound and identical offline replay'

$ringArgs.Theorem = 'ring_interface_table_lower_bound'
$ringArgs.Packet = Join-Path $work 'ring-interface-table'
$tableChecked = & $runner @ringArgs -Solution $ringSolution
$tableReplayed = & $runner @ringArgs -Replay
if (($tableChecked | ConvertFrom-Json).trust -cne 'proved' -or $tableChecked -cne $tableReplayed) {
  throw 'The interface table theorem failed acceptance or identical replay.'
}
Write-Output 'PASS interface table bound and identical offline replay'

$dag = Join-Path $root 'docs/examples/lean-disjoint-dag-spectrum'
$dagArgs = @{ Docker = $Docker; Image = $Image; Challenge = (Join-Path $dag 'Challenge.lean') }
$dagSolution = Join-Path $dag 'Solution.lean'
foreach ($theorem in @('dag_first_collision_classification', 'dag_collision_coefficient_partition', 'dag_first_collision_glue', 'dag_cost_count_convolution',
    'dag_potential_telescopes', 'dag_cost_cap_convolution', 'dag_rejected_deletion_stays_rejected')) {
  $dagArgs.Theorem = $theorem
  $dagArgs.Packet = Join-Path $work $theorem
  $dagChecked = & $runner @dagArgs -Solution $dagSolution
  $dagReplayed = & $runner @dagArgs -Replay
  if (($dagChecked | ConvertFrom-Json).trust -cne 'proved' -or $dagChecked -cne $dagReplayed) {
    throw "The DAG spectrum theorem failed acceptance or identical replay ($theorem)."
  }
  Write-Output "PASS $theorem and identical offline replay"
}

$canonical = Join-Path $root 'evidence/disjoint-dag-kernel-input'
$canonicalChallenge = Join-Path $canonical 'Challenge.lean'
$canonicalSolution = Join-Path $canonical 'Solution.lean'
$canonicalArgs = @{ Docker = $Docker; Image = $Image; Challenge = $canonicalChallenge; Theorem = 'dag_wire_optimum'
  Packet = (Join-Path $work 'canonical-dag-optimum') }
$canonicalChecked = & $runner @canonicalArgs -Solution $canonicalSolution
$canonicalReplayed = & $runner @canonicalArgs -Replay
if (($canonicalChecked | ConvertFrom-Json).trust -cne 'proved' -or $canonicalChecked -cne $canonicalReplayed) {
  throw 'The canonical DAG optimum failed acceptance or identical replay.'
}
Write-Output 'PASS canonical DAG optimum and identical offline replay'

$canonicalText = [IO.File]::ReadAllText($canonicalChallenge)
$changedCanonical = $canonicalText.Replace('9007199254741093', '9007199254741094')
if ($changedCanonical -ceq $canonicalText) { throw 'The canonical graph control is missing.' }
$canonicalArgs.Challenge = Fixture 'canonical-dag-changed-input' $changedCanonical
$canonicalArgs.Packet = Join-Path $work 'canonical-dag-changed-input'
Require-Rejection 'changed canonical graph bytes' 'Proof stage failed (compare,' {
  & $runner @canonicalArgs -Solution $canonicalSolution
}

$weighted = Join-Path $root 'docs/examples/lean-weighted-automata-equivalence'
$weightedArgs = @{ Docker = $Docker; Image = $Image; Challenge = (Join-Path $weighted 'Challenge.lean')
  Theorem = 'rational_weighted_automata_equivalent'; Packet = (Join-Path $work 'weighted-automata-span') }
$weightedChecked = & $runner @weightedArgs -Solution (Join-Path $weighted 'Solution.lean')
$weightedReplayed = & $runner @weightedArgs -Replay
if (($weightedChecked | ConvertFrom-Json).trust -cne 'proved' -or $weightedChecked -cne $weightedReplayed) {
  throw 'The weighted automata equivalence theorem failed acceptance or identical replay.'
}
Write-Output 'PASS weighted automata equivalence and identical offline replay'

$cost = Join-Path $root 'evidence/weighted-automata-minimum-cost'
$costChallenge = Fixture 'weighted-cost-challenge' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Challenge.lean')) + [IO.File]::ReadAllText((Join-Path $cost 'Challenge.lean.inc')))
$costSolution = Fixture 'weighted-cost-solution' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Solution.lean')) + [IO.File]::ReadAllText((Join-Path $cost 'Solution.lean.inc')))
$weightedArgs.Challenge = $costChallenge
$weightedArgs.Theorem = 'rational_weighted_automata_minimum_cost'
$weightedArgs.Packet = Join-Path $work 'weighted-cost-minimum'
$costChecked = & $runner @weightedArgs -Solution $costSolution
$costReplayed = & $runner @weightedArgs -Replay
if (($costChecked | ConvertFrom-Json).trust -cne 'proved' -or $costChecked -cne $costReplayed) {
  throw 'The cost-tagged minimality theorem failed acceptance or identical replay.'
}
Write-Output 'PASS rational weighted automata minimum cost and identical offline replay'

$hankel = Join-Path $root 'evidence/weighted-automata-minimization'
$hankelChallenge = Fixture 'weighted-hankel-challenge' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Challenge.lean')) + [IO.File]::ReadAllText((Join-Path $hankel 'Challenge.lean.inc')))
$hankelSolution = Fixture 'weighted-hankel-solution' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Solution.lean')) + [IO.File]::ReadAllText((Join-Path $hankel 'Solution.lean.inc')))
$weightedArgs.Challenge = $hankelChallenge
$weightedArgs.Theorem = 'rational_automata_hankel_lower_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-hankel-lower'
$hankelChecked = & $runner @weightedArgs -Solution $hankelSolution
$hankelReplayed = & $runner @weightedArgs -Replay
if (($hankelChecked | ConvertFrom-Json).trust -cne 'proved' -or $hankelChecked -cne $hankelReplayed) {
  throw 'The Hankel dimension theorem failed acceptance or identical replay.'
}
Write-Output 'PASS rational automata Hankel rank bound and identical offline replay'

$nonnegative = Join-Path $root 'evidence/weighted-automata-nonnegative'
$nonnegativeChallenge = Fixture 'weighted-nonnegative-challenge' (
  [IO.File]::ReadAllText($hankelChallenge) + [IO.File]::ReadAllText((Join-Path $nonnegative 'Challenge.lean.inc')))
$nonnegativeSolution = Fixture 'weighted-nonnegative-solution' (
  [IO.File]::ReadAllText($hankelSolution) + [IO.File]::ReadAllText((Join-Path $nonnegative 'Solution.lean.inc')))
$weightedArgs.Challenge = $nonnegativeChallenge
$weightedArgs.Theorem = 'rational_automata_nonnegative_state_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-nonnegative-lower'
$nonnegativeChecked = & $runner @weightedArgs -Solution $nonnegativeSolution
$nonnegativeReplayed = & $runner @weightedArgs -Replay
if (($nonnegativeChecked | ConvertFrom-Json).trust -cne 'proved' -or $nonnegativeChecked -cne $nonnegativeReplayed) {
  throw 'The nonnegative realization theorem failed acceptance or identical replay.'
}
Write-Output 'PASS rational nonnegative state bound and identical offline replay'

$trace = Join-Path $root 'evidence/weighted-automata-trace'
$traceChallenge = Fixture 'weighted-trace-challenge' (
  [IO.File]::ReadAllText($nonnegativeChallenge) + [IO.File]::ReadAllText((Join-Path $trace 'Challenge.lean.inc')))
$traceSolution = Fixture 'weighted-trace-solution' (
  [IO.File]::ReadAllText($nonnegativeSolution) + [IO.File]::ReadAllText((Join-Path $trace 'Solution.lean.inc')))
$weightedArgs.Challenge = $traceChallenge
$weightedArgs.Theorem = 'rational_automata_trace_state_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-trace-lower'
$traceChecked = & $runner @weightedArgs -Solution $traceSolution
$traceReplayed = & $runner @weightedArgs -Replay
if (($traceChecked | ConvertFrom-Json).trust -cne 'proved' -or $traceChecked -cne $traceReplayed) {
  throw 'The rational trace theorem failed acceptance or identical replay.'
}
Write-Output 'PASS rational trace state bound and identical offline replay'

$wire = Join-Path $root 'evidence/weighted-automata-wire'
$wireArgs = @{ Docker = $Docker; Image = $Image; Challenge = (Join-Path $wire 'Challenge.lean')
  Theorem = 'weighted_wire_minimum_cost'; Packet = (Join-Path $work 'weighted-wire-original') }
$wireChecked = & $runner @wireArgs -Solution (Join-Path $wire 'Solution.lean')
$wireReplayed = & $runner @wireArgs -Replay
if (($wireChecked | ConvertFrom-Json).trust -cne 'proved' -or $wireChecked -cne $wireReplayed) {
  throw 'The canonical automata cost theorem failed acceptance or identical replay.'
}
Write-Output 'PASS canonical automata input theorem and identical offline replay'
$wireArgs.Challenge = Join-Path $wire 'changed-Challenge.lean'
$wireArgs.Packet = Join-Path $work 'weighted-wire-transplant'
Require-Rejection 'changed canonical automata bytes' 'Proof stage failed (compare,' {
  & $runner @wireArgs -Solution (Join-Path $wire 'Solution.lean')
}

$shift = Join-Path $root 'evidence/weighted-automata-shift'
$shiftChallenge = Fixture 'weighted-shift-challenge' (
  [IO.File]::ReadAllText($traceChallenge) + [IO.File]::ReadAllText((Join-Path $shift 'Challenge.lean.inc')))
$shiftSolution = Fixture 'weighted-shift-solution' (
  [IO.File]::ReadAllText($traceSolution) + [IO.File]::ReadAllText((Join-Path $shift 'Solution.lean.inc')))
$weightedArgs.Challenge = $shiftChallenge
$weightedArgs.Theorem = 'rational_automata_shifted_trace_nonnegative'
$weightedArgs.Packet = Join-Path $work 'weighted-shifted-trace'
$shiftChecked = & $runner @weightedArgs -Solution $shiftSolution
$shiftReplayed = & $runner @weightedArgs -Replay
if (($shiftChecked | ConvertFrom-Json).trust -cne 'proved' -or $shiftChecked -cne $shiftReplayed) {
  throw 'The shifted trace theorem failed acceptance or identical replay.'
}
Write-Output 'PASS shifted transition trace and identical offline replay'

$cauchy = Join-Path $root 'evidence/weighted-automata-cauchy'
$cauchyChallenge = Fixture 'weighted-expression-cauchy-challenge' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Challenge.lean')) + [IO.File]::ReadAllText((Join-Path $cauchy 'Challenge.lean.inc')))
$cauchySolution = Fixture 'weighted-expression-cauchy-solution' (
  [IO.File]::ReadAllText((Join-Path $weighted 'Solution.lean')) + [IO.File]::ReadAllText((Join-Path $cauchy 'Solution.lean.inc')))
$weightedArgs.Challenge = $cauchyChallenge
$weightedArgs.Theorem = 'rational_automata_expression_operators'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-cauchy'
$cauchyChecked = & $runner @weightedArgs -Solution $cauchySolution
$cauchyReplayed = & $runner @weightedArgs -Replay
if (($cauchyChecked | ConvertFrom-Json).trust -cne 'proved' -or $cauchyChecked -cne $cauchyReplayed) {
  throw 'The expression Cauchy theorem failed acceptance or identical replay.'
}
Write-Output 'PASS weighted expression sum and Cauchy product and identical offline replay'

$star = Join-Path $root 'evidence/weighted-automata-star'
$starChallenge = Fixture 'weighted-expression-star-challenge' (
  [IO.File]::ReadAllText($cauchyChallenge) + [IO.File]::ReadAllText((Join-Path $star 'Challenge.lean.inc')))
$starSolution = Fixture 'weighted-expression-star-solution' (
  [IO.File]::ReadAllText($cauchySolution) + [IO.File]::ReadAllText((Join-Path $star 'Solution.lean.inc')))
$weightedArgs.Challenge = $starChallenge
$weightedArgs.Theorem = 'rational_automata_proper_star'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-star'
$starChecked = & $runner @weightedArgs -Solution $starSolution
$starReplayed = & $runner @weightedArgs -Replay
if (($starChecked | ConvertFrom-Json).trust -cne 'proved' -or $starChecked -cne $starReplayed) {
  throw 'The proper star theorem failed acceptance or identical replay.'
}
Write-Output 'PASS proper rational star and identical offline replay'

$compiler = Join-Path $root 'evidence/weighted-automata-compiler'
$compilerChallenge = Fixture 'weighted-expression-compiler-challenge' (
  [IO.File]::ReadAllText($starChallenge) + [IO.File]::ReadAllText((Join-Path $compiler 'Challenge.lean.inc')))
$compilerSolution = Fixture 'weighted-expression-compiler-solution' (
  [IO.File]::ReadAllText($starSolution) + [IO.File]::ReadAllText((Join-Path $compiler 'Solution.lean.inc')))
$weightedArgs.Challenge = $compilerChallenge
$weightedArgs.Theorem = 'rational_word_compiler_sound'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-compiler'
$compilerChecked = & $runner @weightedArgs -Solution $compilerSolution
$compilerReplayed = & $runner @weightedArgs -Replay
if (($compilerChecked | ConvertFrom-Json).trust -cne 'proved' -or $compilerChecked -cne $compilerReplayed) {
  throw 'The typed expression compiler failed acceptance or identical replay.'
}
$weightedArgs.Challenge = Join-Path $compiler 'Challenge.lean'
$weightedArgs.Theorem = 'weighted_wire_expression_equivalent'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-wire'
$compilerWireChecked = & $runner @weightedArgs -Solution (Join-Path $compiler 'Solution.lean')
$compilerWireReplay = & $runner @weightedArgs -Replay
if (($compilerWireChecked | ConvertFrom-Json).trust -cne 'proved' -or $compilerWireChecked -cne $compilerWireReplay) {
  throw 'The canonical expression proof failed acceptance or identical replay.'
}
$weightedArgs.Challenge = Join-Path $compiler 'changed-Challenge.lean'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-transplant'
try {
  & $runner @weightedArgs -Solution (Join-Path $compiler 'Solution.lean') | Out-Null
  throw 'The canonical expression proof was incorrectly accepted for edited input.'
} catch {
  if ($_.Exception.Message -notmatch 'stage failed \(compare, exit 1\)') { throw }
}
Write-Output 'PASS typed expression compiler, canonical equivalence, and edited-input rejection'

$boundedTrace = Join-Path $root 'evidence/weighted-automata-bounded-trace'
$boundedTraceChallenge = Fixture 'weighted-bounded-trace-challenge' (
  [IO.File]::ReadAllText($nonnegativeChallenge) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'Challenge.lean.inc')))
$boundedTraceSolution = Fixture 'weighted-bounded-trace-solution' (
  [IO.File]::ReadAllText($nonnegativeSolution) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'Solution.lean.inc')))
$weightedArgs.Challenge = $boundedTraceChallenge
$weightedArgs.Theorem = 'rational_nonnegative_matrix_entry_sandwich'
$weightedArgs.Packet = Join-Path $work 'weighted-bounded-trace'
$boundedTraceChecked = & $runner @weightedArgs -Solution $boundedTraceSolution
$boundedTraceReplay = & $runner @weightedArgs -Replay
if (($boundedTraceChecked | ConvertFrom-Json).trust -cne 'proved' -or $boundedTraceChecked -cne $boundedTraceReplay) {
  throw 'The nonnegative entry sandwich failed acceptance or identical replay.'
}
Write-Output 'PASS bounded shift matrix entry sandwich and identical offline replay'

$projectionChallenge = Fixture 'weighted-observation-projection-challenge' (
  [IO.File]::ReadAllText($shiftChallenge) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'ProjectionChallenge.lean.inc')))
$projectionSolution = Fixture 'weighted-observation-projection-solution' (
  [IO.File]::ReadAllText($shiftSolution) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'ProjectionSolution.lean.inc')))
$weightedArgs.Challenge = $projectionChallenge
$weightedArgs.Theorem = 'rational_reachable_observation_projection'
$weightedArgs.Packet = Join-Path $work 'weighted-observation-projection'
$projectionChecked = & $runner @weightedArgs -Solution $projectionSolution
$projectionReplay = & $runner @weightedArgs -Replay
if (($projectionChecked | ConvertFrom-Json).trust -cne 'proved' -or $projectionChecked -cne $projectionReplay) {
  throw 'The observation projection failed acceptance or identical replay.'
}
Write-Output 'PASS reachable observation projection and identical offline replay'

$inverse = Join-Path $root 'evidence/weighted-automata-inverse'
$inverseChallenge = Fixture 'weighted-expression-inverse-challenge' (
  [IO.File]::ReadAllText($compilerChallenge) + [IO.File]::ReadAllText((Join-Path $inverse 'Challenge.lean.inc')))
$inverseSolution = Fixture 'weighted-expression-inverse-solution' (
  [IO.File]::ReadAllText($compilerSolution) + [IO.File]::ReadAllText((Join-Path $inverse 'Solution.lean.inc')))
$weightedArgs.Challenge = $inverseChallenge
$weightedArgs.Theorem = 'rational_automata_right_inverse'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-inverse'
$inverseChecked = & $runner @weightedArgs -Solution $inverseSolution
$inverseReplay = & $runner @weightedArgs -Replay
if (($inverseChecked | ConvertFrom-Json).trust -cne 'proved' -or $inverseChecked -cne $inverseReplay) {
  throw 'The formal rational right inverse failed acceptance or identical replay.'
}
Write-Output 'PASS rational automata right inverse and identical offline replay'

$leftInverseChallenge = Fixture 'weighted-expression-left-inverse-challenge' (
  [IO.File]::ReadAllText($inverseChallenge) + [IO.File]::ReadAllText((Join-Path $inverse 'LeftChallenge.lean.inc')))
$leftInverseSolution = Fixture 'weighted-expression-left-inverse-solution' (
  [IO.File]::ReadAllText($inverseSolution) + [IO.File]::ReadAllText((Join-Path $inverse 'LeftSolution.lean.inc')))
$weightedArgs.Challenge = $leftInverseChallenge
$weightedArgs.Theorem = 'rational_automata_left_inverse'
$weightedArgs.Packet = Join-Path $work 'weighted-expression-left-inverse'
$leftInverseChecked = & $runner @weightedArgs -Solution $leftInverseSolution
$leftInverseReplay = & $runner @weightedArgs -Replay
if (($leftInverseChecked | ConvertFrom-Json).trust -cne 'proved' -or $leftInverseChecked -cne $leftInverseReplay) {
  throw 'The formal rational left inverse failed acceptance or identical replay.'
}
Write-Output 'PASS rational automata left inverse and identical offline replay'

$horizon = Join-Path $root 'evidence/weighted-automata-horizon'
$horizonChallenge = Fixture 'weighted-finite-horizon-challenge' (
  [IO.File]::ReadAllText($hankelChallenge) + [IO.File]::ReadAllText((Join-Path $horizon 'Challenge.lean.inc')))
$horizonSolution = Fixture 'weighted-finite-horizon-solution' (
  [IO.File]::ReadAllText($hankelSolution) + [IO.File]::ReadAllText((Join-Path $horizon 'Solution.lean.inc')))
$weightedArgs.Challenge = $horizonChallenge
$weightedArgs.Theorem = 'rational_shortest_nonzero_word_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-finite-horizon'
$horizonChecked = & $runner @weightedArgs -Solution $horizonSolution
$horizonReplayed = & $runner @weightedArgs -Replay
if (($horizonChecked | ConvertFrom-Json).trust -cne 'proved' -or $horizonChecked -cne $horizonReplayed) {
  throw 'The finite witness horizon failed acceptance or identical replay.'
}
Write-Output 'PASS rational finite witness horizon and identical offline replay'

$weightedArgs.Theorem = 'rational_lex_cheapest_nonzero_word_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-cheapest-witness-horizon'
$horizonCheapChecked = & $runner @weightedArgs -Solution $horizonSolution
$horizonCheapReplay = & $runner @weightedArgs -Replay
if (($horizonCheapChecked | ConvertFrom-Json).trust -cne 'proved' -or $horizonCheapChecked -cne $horizonCheapReplay) {
  throw 'The cheapest witness horizon failed acceptance or identical replay.'
}
Write-Output 'PASS rational lexicographic cheapest witness horizon and identical offline replay'

$labeledGraph = Join-Path $root 'evidence/weighted-automata-labeled-dag'
foreach ($graphProof in @(
  @{Name = 'labeled-path'; Theorem = 'rational_labeled_path_automata'; Prefix = ''},
  @{Name = 'reversed-word'; Theorem = 'rational_automata_reverse_words'; Prefix = 'Reverse'}
)) {
  $graphChallenge = Fixture "$($graphProof.Name)-challenge" (
    [IO.File]::ReadAllText($hankelChallenge) + [IO.File]::ReadAllText((Join-Path $labeledGraph "$($graphProof.Prefix)Challenge.lean.inc")))
  $graphSolution = Fixture "$($graphProof.Name)-solution" (
    [IO.File]::ReadAllText($hankelSolution) + [IO.File]::ReadAllText((Join-Path $labeledGraph "$($graphProof.Prefix)Solution.lean.inc")))
  $weightedArgs.Challenge = $graphChallenge
  $weightedArgs.Theorem = $graphProof.Theorem
  $weightedArgs.Packet = Join-Path $work $graphProof.Name
  $graphChecked = & $runner @weightedArgs -Solution $graphSolution
  $graphReplay = & $runner @weightedArgs -Replay
  if (($graphChecked | ConvertFrom-Json).trust -cne 'proved' -or $graphChecked -cne $graphReplay) {
    throw "The $($graphProof.Name) theorem failed acceptance or identical replay."
  }
  Write-Output "PASS $($graphProof.Name) and identical offline replay"
}

$growthTrace = Join-Path $root 'evidence/weighted-automata-growth-trace'
$growthChallenge = Fixture 'weighted-output-growth-challenge' (
  [IO.File]::ReadAllText($nonnegativeChallenge) + [IO.File]::ReadAllText((Join-Path $growthTrace 'Challenge.lean.inc')))
$growthSolution = Fixture 'weighted-output-growth-solution' (
  [IO.File]::ReadAllText($nonnegativeSolution) + [IO.File]::ReadAllText((Join-Path $growthTrace 'Solution.lean.inc')))
$weightedArgs.Challenge = $growthChallenge
$weightedArgs.Theorem = 'rational_weighted_growth_output_bound'
$weightedArgs.Packet = Join-Path $work 'weighted-output-growth'
$growthChecked = & $runner @weightedArgs -Solution $growthSolution
$growthReplay = & $runner @weightedArgs -Replay
if (($growthChecked | ConvertFrom-Json).trust -cne 'proved' -or $growthChecked -cne $growthReplay) {
  throw 'The weighted output growth theorem failed acceptance or identical replay.'
}
Write-Output 'PASS weighted output growth and identical offline replay'
$usefulGrowthChallenge = Fixture 'weighted-useful-growth-challenge' (
  [IO.File]::ReadAllText($shiftChallenge) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'Challenge.lean.inc')) +
  [IO.File]::ReadAllText((Join-Path $growthTrace 'Challenge.lean.inc')) + [IO.File]::ReadAllText((Join-Path $growthTrace 'UsefulChallenge.lean.inc')))
$usefulGrowthSolution = Fixture 'weighted-useful-growth-solution' (
  [IO.File]::ReadAllText($shiftSolution) + [IO.File]::ReadAllText((Join-Path $boundedTrace 'Solution.lean.inc')) +
  [IO.File]::ReadAllText((Join-Path $growthTrace 'Solution.lean.inc')) + [IO.File]::ReadAllText((Join-Path $growthTrace 'UsefulSolution.lean.inc')))
$weightedArgs.Challenge = $usefulGrowthChallenge
$weightedArgs.Theorem = 'rational_growth_bounds_useful_transition'
$weightedArgs.Packet = Join-Path $work 'weighted-useful-growth'
$usefulGrowthChecked = & $runner @weightedArgs -Solution $usefulGrowthSolution
$usefulGrowthReplay = & $runner @weightedArgs -Replay
if (($usefulGrowthChecked | ConvertFrom-Json).trust -cne 'proved' -or $usefulGrowthChecked -cne $usefulGrowthReplay) {
  throw 'The useful-transition growth theorem failed acceptance or identical replay.'
}
Write-Output 'PASS useful transition growth and identical offline replay'

$threePair = Join-Path $root 'evidence/three-pair-marginals'
$threeArgs = @{
  Docker = $Docker
  Image = $Image
  Challenge = Join-Path $threePair 'Challenge.lean'
  Theorem = 'three_binary_pair_compatibility'
  Packet = Join-Path $work 'three-pair-parity'
}
$threeChecked = & $runner @threeArgs -Solution (Join-Path $threePair 'Solution.lean')
$threeReplay = & $runner @threeArgs -Replay
if (($threeChecked | ConvertFrom-Json).trust -cne 'proved' -or $threeChecked -cne $threeReplay) {
  throw 'The three-pair compatibility theorem failed acceptance or identical replay.'
}
Write-Output 'PASS three-pair compatibility and identical offline replay'
