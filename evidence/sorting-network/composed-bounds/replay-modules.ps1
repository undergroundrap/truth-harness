#Requires -Version 7.4
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Sources,
  [Parameter(Mandatory)][string]$Output,
  [string]$Docker = 'docker',
  [string]$LeanImage = 'truth-harness:lean-export-admission',
  [ValidateSet('composition', 'kernel-reduction')][string]$ControlKind = 'composition',
  [switch]$ComponentsOnly,
  [switch]$MeasureCombined
)

$ErrorActionPreference = 'Stop'
if ($ComponentsOnly -and $MeasureCombined) { throw 'Choose component replay or combined measurement.' }
$sourcePath = (Resolve-Path -LiteralPath $Sources).Path
$outPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if (Test-Path -LiteralPath $outPath) { throw 'Choose a new proof replay output path.' }
$compiled = (New-Item -ItemType Directory -Path (Join-Path $outPath 'compiled')).FullName
$logs = (New-Item -ItemType Directory -Path (Join-Path $outPath 'logs')).FullName
$stageScript = Join-Path $PSScriptRoot 'proof-stage.sh'
$manifest = Get-Content -Raw -LiteralPath (Join-Path $sourcePath 'modules.json') | ConvertFrom-Json
$goal = $manifest.goal
if ($null -eq $goal) { $goal = [pscustomobject]@{module='solution';reference='challenge';theorem='subset_bound'} }
if ($goal.module -cne 'solution' -or $goal.reference -cne 'challenge' -or
    $goal.theorem -cnotmatch '^[A-Za-z][A-Za-z0-9_.]*$') { throw 'Invalid joined theorem reference.' }
$compiledNames = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
$dockerPath = (Get-Command -CommandType Application -Name $Docker).Source
$context = & $dockerPath context show
if ($LASTEXITCODE -ne 0) { throw 'Docker context lookup failed.' }
$endpoint = & $dockerPath context inspect --format '{{.Endpoints.docker.Host}}' -- $context
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^(unix:///|npipe:////\./pipe/)') { throw 'Select a local Linux Docker context.' }
$image = & $dockerPath --context $context image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' -- $LeanImage
$expectedImage = 'linux/amd64 sha256:fbf67476f726c42d36c8007ba242e69824bbd393fc3fdf9bdef82850119cd32a'
if ($LASTEXITCODE -ne 0 -or $image -cne $expectedImage) { throw 'Build the pinned Linux export-admission image first.' }
$imageId = $image.Split(' ')[1]
$flags = @('--context', $context, 'run', '--pull=never', '--rm', '--init', '--network', 'none', '--read-only',
  '--user', '1000:1000', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--cpus', '2', '--pids-limit', '64',
  '--memory', '1g', '--memory-swap', '1g', '--tmpfs', '/tmp:rw,nosuid,nodev,size=128m')

function Hash-File([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Mount-ProofInput([string]$Path, [string]$Target, [switch]$Writable) {
  $escaped = $Path.Replace('"', '""')
  $mode = if ($Writable) { '' } else { ',readonly' }
  return @('--mount', "type=bind,`"source=$escaped`",target=$Target$mode")
}

function Invoke-Stage([string]$Label, [string[]]$Mounts, [string[]]$Arguments) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $stageMount = Mount-ProofInput $stageScript '/stage.sh'
  $text = & $dockerPath @flags @Mounts @stageMount --entrypoint /bin/sh $imageId /stage.sh @Arguments 2>&1
  $code = $LASTEXITCODE
  $body = ($text | ForEach-Object ToString) -join "`n"
  [IO.File]::WriteAllText((Join-Path $logs "$Label.log"), "$body`n")
  $peak = [regex]::Match($body, '(?m)^cgroup_peak_bytes (\d+)$')
  if (-not $peak.Success) { throw "Missing resource measurement for $Label." }
  return [ordered]@{
    exit = $code
    milliseconds = $watch.ElapsedMilliseconds
    peakBytes = [long]$peak.Groups[1].Value
  }
}

function Require-Pass($Result, [string]$Label) {
  if ($Result.exit -ne 0 -or $Result.milliseconds -gt 60000 -or $Result.peakBytes -gt 1GB) {
    throw "$Label did not pass its replay gate. See $logs."
  }
}

$mountSource = Mount-ProofInput $sourcePath '/inputs'
$mountCompiled = Mount-ProofInput $compiled '/compiled' -Writable
$mountCompiledReadOnly = Mount-ProofInput $compiled '/compiled'
$compilerMounts = @($mountSource + $mountCompiled + @('--env', 'LEAN_PATH=/compiled', '--workdir', '/inputs'))
$sourceBytes = 0
$binding = [Text.StringBuilder]::new()
foreach ($module in $manifest.modules) {
  if ($module.name -cnotmatch '^[A-Za-z][A-Za-z0-9]*$') { throw 'Invalid Lean module name.' }
  $path = Join-Path $sourcePath "$($module.name).lean"
  $size = (Get-Item -LiteralPath $path).Length
  if ($size -ne $module.sourceBytes -or (Hash-File $path) -cne $module.sha256) { throw "Source mismatch for $($module.name)." }
  foreach ($dependency in $module.imports) {
    if (-not $compiledNames.Contains($dependency)) { throw "Module $($module.name) is out of dependency order." }
  }
  $null = $binding.Append("$($module.name) $($module.sha256)`n")
  if ($module.name -cnotlike 'Reference*' -and $module.name -cne 'challenge') { $sourceBytes += $size }
  if ($sourceBytes -gt 1MB) { throw 'Partitioned source exceeds the original 1 MiB limit.' }
  if (-not $compiledNames.Add($module.name)) { throw "Duplicate Lean module $($module.name)." }
}
if ($sourceBytes -ne $manifest.proofBytes) { throw 'Partitioned source byte count differs from the manifest.' }
$badPath = Join-Path $sourcePath 'BridgeBad.lean'
if ((Hash-File $badPath) -cne $manifest.badCompositionSha256) { throw 'Invalid control source binding.' }
$null = $binding.Append("BridgeBad $($manifest.badCompositionSha256)`n")
$digest = [Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($binding.ToString()))
$sourceSha256 = [Convert]::ToHexString($digest).ToLowerInvariant()
if ($sourceSha256 -cne $manifest.sourceSha256) { throw 'Module source binding differs from the manifest.' }

$compiles = [ordered]@{}
foreach ($module in $manifest.modules) {
  $name = $module.name
  $stageResult = Invoke-Stage "compile-$name" $compilerMounts @('compile', $name)
  Require-Pass $stageResult "compilation of $name"
  $compiles[$name] = $stageResult
}

$bad = Invoke-Stage 'compile-BridgeBad' $compilerMounts @('compile', 'BridgeBad')
$controlPattern = if ($ControlKind -eq 'composition') { 'unsolved goals' } else { 'decide.+proposition' }
if ($bad.exit -ne 1 -or $bad.milliseconds -gt 60000 -or
    -not (Select-String -Quiet -LiteralPath (Join-Path $logs 'compile-BridgeBad.log') -Pattern $controlPattern) -or
    (Test-Path -LiteralPath (Join-Path $compiled 'BridgeBad.olean'))) {
  throw 'The corrupted proof control did not fail in Lean as expected.'
}

function Replay-Component($Component, [switch]$Complete) {
  $name = $Component.module
  if (-not $compiledNames.Contains($name) -or -not $compiledNames.Contains($Component.reference) -or
      $Component.theorem -cnotmatch '^[A-Za-z][A-Za-z0-9_.]*$') { throw 'Invalid component references.' }
  $artifact = (New-Item -ItemType Directory -Path (Join-Path $outPath $name)).FullName
  $mountArtifact = Mount-ProofInput $artifact '/output' -Writable
  $exportMounts = @($mountCompiledReadOnly + $mountArtifact + @('--env', 'LEAN_PATH=/compiled', '--workdir', '/compiled'))
  $export = Invoke-Stage "export-$name" $exportMounts @('export', $name, $Component.reference, $Component.theorem)
  Require-Pass $export "export of $name"
  $referencePath = Join-Path $artifact 'challenge.ndjson'
  $solutionPath = Join-Path $artifact 'solution.ndjson'
  $reference = Mount-ProofInput $referencePath '/inputs/challenge.ndjson'
  $submission = Mount-ProofInput $solutionPath '/inputs/solution.ndjson'
  $compare = Invoke-Stage "compare-$name" @($reference + $submission) @('compare', $Component.theorem)
  Require-Pass $compare "statement and axiom comparison for $name"
  $checked = [ordered]@{ export = $export; compare = $compare }
  if (-not $Complete -or $MeasureCombined) {
    foreach ($checker in 'lean', 'nanoda') {
      $step = Invoke-Stage "$checker-$name" $submission @($checker, $Component.theorem)
      if (-not $Complete -or $step.exit -ne 124) { Require-Pass $step "$checker replay of $name" }
      $checked[$checker] = $step
    }
  }
  return [ordered]@{
    name = $name
    theorem = $Component.theorem
    statementSha256 = Hash-File $referencePath
    solutionSha256 = Hash-File $solutionPath
    exportBytes = (Get-Item -LiteralPath $solutionPath).Length
    checks = $checked
  }
}

$components = foreach ($component in $manifest.components) { Replay-Component $component }
$combined = if ($ComponentsOnly) {
  [ordered]@{ status = 'compiled'; theorem = $goal.theorem; export = 'skipped'; compile = $compiles['solution'] }
} else {
  Replay-Component $goal -Complete
}
$record = [ordered]@{
  status = 'components-replayed'
  target = $manifest.target
  image = $imageId
  sourceBytes = $sourceBytes
  sourceSha256 = $sourceSha256
  referencedTransitions = $manifest.references
  componentCount = $components.Count
  compiles = $compiles
  components = @($components)
  combined = $combined
}
if ($ControlKind -eq 'composition') { $record.invalidComposition = $bad } else { $record.invalidControl = $bad }
$receipt = $record | ConvertTo-Json -Depth 12
[IO.File]::WriteAllText((Join-Path $outPath 'receipt.json'), "$receipt`n")
$receipt
