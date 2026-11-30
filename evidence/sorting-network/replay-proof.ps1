#Requires -Version 7.4
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('units', 'nine', 'ten', 'fourteen', 'invalid', 'wrong-formula',
    'state-four-lower', 'state-nine-21', 'state-fourteen-47', 'state-omit-state',
    'packed-nine', 'packed-ten', 'packed-fourteen', 'packed-sixteen', 'packed-broken',
    'sat-three', 'sat-wrong-formula', 'ranked-46', 'ranked-44', 'ranked-raised',
    'normal-three-final', 'normal-four-batch', 'normal-self-hint',
    'sets-five-lower', 'sets-five-upper', 'sets-five-raised',
    'subset-forty-two', 'subset-five', 'subset-bad-ref',
    'symmetry-first', 'symmetry-four', 'symmetry-false-five')][string]$Case,
  [Parameter(Mandatory)][string]$Directory,
  [switch]$Replay,
  [string]$Docker = 'docker',
  [string]$AppImage = 'truth-harness:sorting',
  [string]$ProofImage = 'truth-harness:lean-export-admission'
)

$ErrorActionPreference = 'Stop'
$docker = (Get-Command -CommandType Application -Name $Docker).Source
$admit = Join-Path $PSScriptRoot '../../tools/lean-export-proof.ps1'
$dir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Directory)
$packet = Join-Path $dir 'packet'
$challenge = Join-Path $dir 'Challenge.lean'
$solution = Join-Path $dir 'Solution.lean'
$negative = $Case -in 'invalid', 'wrong-formula', 'state-omit-state', 'packed-broken', 'sat-wrong-formula', 'ranked-raised', 'normal-self-hint', 'sets-five-raised', 'subset-bad-ref', 'symmetry-false-five'
if ($Replay -and $negative) { throw 'Choose a positive packet to replay.' }
if (-not $Replay -and (Test-Path -LiteralPath $dir)) { throw 'Choose a new working directory.' }
$limits = @('--pull=never', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
  '--security-opt', 'no-new-privileges', '--memory', '1g', '--memory-swap', '1g', '--cpus', '2', '--pids-limit', '64')

$sourceScript = '/workspace/evidence/sorting-network/replay.mjs'
$caseArgument = $Case
if ($Case.StartsWith('state-')) {
  $sourceScript = '/workspace/evidence/sorting-network/state-certificates/replay.mjs'
  $caseArgument = $Case.Substring(6)
} elseif ($Case.StartsWith('packed-')) {
  $sourceScript = '/workspace/evidence/sorting-network/packed-constructions/replay.mjs'
  $caseArgument = $Case.Substring(7)
} elseif ($Case.StartsWith('sat-')) {
  $sourceScript = '/workspace/evidence/sorting-network/raw-sat/replay.mjs'
  $caseArgument = $Case.Substring(4)
} elseif ($Case.StartsWith('ranked-')) {
  $sourceScript = '/workspace/evidence/sorting-network/ranked-suffixes/replay.mjs'
  $caseArgument = $Case.Substring(7)
} elseif ($Case.StartsWith('normal-')) {
  $sourceScript = '/workspace/evidence/sorting-network/normalized-sat/replay.mjs'
  $caseArgument = $Case.Substring(7)
} elseif ($Case.StartsWith('sets-')) {
  $sourceScript = '/workspace/evidence/sorting-network/output-sets/replay.mjs'
  $caseArgument = $Case.Substring(5)
} elseif ($Case.StartsWith('subset-')) {
  $sourceScript = '/workspace/evidence/sorting-network/subset-bounds/replay.mjs'
  $caseArgument = $Case.Substring(7)
} elseif ($Case.StartsWith('symmetry-')) {
  $sourceScript = '/workspace/evidence/sorting-network/prefix-symmetry/replay.mjs'
  $caseArgument = $Case.Substring(9)
}
$raw = & $docker run @limits --entrypoint node $AppImage $sourceScript --sources $caseArgument
if ($LASTEXITCODE -ne 0) { throw 'Offline source generation failed.' }
$sources = $raw | ConvertFrom-Json

if ($Replay) {
  $expected = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($sources.challenge)))
  if ((Get-FileHash -LiteralPath $challenge).Hash -ne $expected) { throw 'The regenerated trusted statement differs.' }
  & $admit -Docker $docker -Image $ProofImage -Replay -Challenge $challenge -Theorem $sources.theorem -Packet $packet
  return
}

New-Item -ItemType Directory -Path $dir | Out-Null
[IO.File]::WriteAllText($challenge, $sources.challenge)
[IO.File]::WriteAllText($solution, $sources.solution)
if ($negative) {
  $mount = 'type=bind,"source=' + $solution.Replace('"', '""') + '",target=/inputs/Solution.lean,readonly'
  $diagnostic = & $docker run @limits --mount $mount --entrypoint lean $ProofImage /inputs/Solution.lean 2>&1
  if ($LASTEXITCODE -ne 1 -or ($diagnostic -join "`n") -notmatch 'decide.+proved that the proposition') {
    throw "Expected kernel reduction to refute acceptance.`n$diagnostic"
  }
  try {
    & $admit -Docker $docker -Image $ProofImage -Challenge $challenge -Solution $solution -Theorem $sources.theorem -Packet $packet
  } catch {
    if ($_.Exception.Message -ne 'Proof stage failed (export, exit 1).' -or (Test-Path -LiteralPath $packet)) { throw }
    [ordered]@{ case = $Case; status = 'rejected'; failure = 'kernel-reduction'; packetProduced = $false } | ConvertTo-Json
    return
  }
  throw 'The negative certificate was accepted.'
}

& $admit -Docker $docker -Image $ProofImage -Challenge $challenge -Solution $solution -Theorem $sources.theorem -Packet $packet
