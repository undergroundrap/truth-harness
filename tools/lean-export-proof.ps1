#Requires -Version 7.4
[CmdletBinding(DefaultParameterSetName = 'Check')]
param(
  [Parameter(Mandatory)][string]$Challenge,
  [Parameter(Mandatory, ParameterSetName = 'Check')][string]$Solution,
  [Parameter(Mandatory, ParameterSetName = 'Replay')][switch]$Replay,
  [Parameter(Mandatory)][ValidatePattern("^[A-Za-z_][A-Za-z0-9_']*(\.[A-Za-z_][A-Za-z0-9_']*)*$")][string]$Theorem,
  [Parameter(Mandatory)][string]$Packet,
  [string]$Image = 'truth-harness:lean-export-admission',
  [string]$Docker = 'docker'
)

$ErrorActionPreference = 'Stop'
$dockerPath = (Get-Command -CommandType Application -Name $Docker).Source
$context = & $dockerPath context show
if ($LASTEXITCODE -ne 0) { throw 'Docker context lookup failed.' }
$endpoint = & $dockerPath context inspect --format '{{.Endpoints.docker.Host}}' -- $context
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^(unix:///|npipe:////\./pipe/)') {
  throw 'Select a local Docker context before submitting proof material.'
}
$dockerContext = @('--context', $context)
$imageInfo = & $dockerPath @dockerContext image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' -- $Image
if ($LASTEXITCODE -ne 0 -or $imageInfo -cnotmatch '^linux/amd64 (sha256:[a-f0-9]{64})$') {
  throw 'Build the pinned export-admission image before running this command.'
}
$imageId = $Matches[1]
$packetPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Packet)
if (-not $Replay -and (Test-Path -LiteralPath $packetPath)) { throw 'Choose a new packet directory.' }
$scratch = [IO.Directory]::CreateTempSubdirectory('truth-harness-lean-').FullName
$sourceLimit = 1MB
$exportLimit = 16MB

function Read-BoundedFile([string]$Path, [int]$Limit) {
  $file = [IO.File]::OpenRead((Resolve-Path -LiteralPath $Path).Path)
  try {
    if ($file.Length -lt 1 -or $file.Length -gt $Limit) { throw 'Input file size is outside the supported limit.' }
    $bytes = [byte[]]::new([int]$file.Length)
    $file.ReadExactly($bytes)
    return ,$bytes
  } finally {
    $file.Dispose()
  }
}

function Mount-Input([string]$Path, [string]$Target) {
  $source = '"source=' + $Path.Replace('"', '""') + '"'
  return "type=bind,$source,target=$Target,readonly"
}

function Invoke-ProofStage([string]$Stage, [string[]]$Mounts, [string[]]$Arguments, [int]$Limit = 65536) {
  $name = 'truth-harness-lean-' + [guid]::NewGuid().ToString('n')
  $info = [Diagnostics.ProcessStartInfo]::new($dockerPath)
  $info.UseShellExecute = $false
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $dockerArgs = @('run', '--pull=never', '--rm', '--init', '--name', $name, '--log-driver', 'none',
    '--network', 'none', '--read-only', '--user', '1000:1000', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges', '--cpus', '2', '--pids-limit', '64',
    '--memory', '1g', '--memory-swap', '1g', '--tmpfs', '/tmp:rw,nosuid,nodev,size=128m')
  foreach ($argument in ($dockerContext + $dockerArgs)) { $info.ArgumentList.Add($argument) }
  foreach ($mount in $Mounts) {
    $info.ArgumentList.Add('--mount')
    $info.ArgumentList.Add($mount)
  }
  foreach ($argument in (@($imageId, $Stage) + $Arguments)) { $info.ArgumentList.Add($argument) }

  $process = [Diagnostics.Process]::Start($info)
  $time = [Diagnostics.Stopwatch]::StartNew()
  $output = [IO.MemoryStream]::new()
  $buffer = [byte[]]::new(65536)
  try {
    $null = $process.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)
    while ($true) {
      $read = $process.StandardOutput.BaseStream.ReadAsync($buffer, 0, $buffer.Length)
      if (-not $read.Wait([Math]::Max(0, 60000 - [int]$time.ElapsedMilliseconds))) {
        throw "Proof stage timed out ($Stage)."
      }
      $count = $read.Result
      if ($count -eq 0) { break }
      if ($output.Length + $count -gt $Limit) { throw "Proof stage exceeded its output limit ($Stage)." }
      $output.Write($buffer, 0, $count)
    }
    if (-not $process.WaitForExit([Math]::Max(0, 60000 - [int]$time.ElapsedMilliseconds))) {
      throw "Proof stage timed out ($Stage)."
    }
    if ($process.ExitCode -ne 0) { throw "Proof stage failed ($Stage, exit $($process.ExitCode))." }
    return ,$output.ToArray()
  } catch {
    if (-not $process.HasExited) { $process.Kill() }
    & $dockerPath @dockerContext container rm --force $name *> $null
    throw
  } finally {
    $output.Dispose()
    $process.Dispose()
  }
}

function Export-ProofSource([string]$Path, [string]$Module) {
  $bytes = Read-BoundedFile $Path $sourceLimit
  $inputPath = Join-Path $scratch "$Module.lean"
  $exportPath = Join-Path $scratch "$Module.ndjson"
  [IO.File]::WriteAllBytes($inputPath, $bytes)
  $export = Invoke-ProofStage export @((Mount-Input $inputPath '/inputs/source.lean')) @($Module, $Theorem) $exportLimit
  [IO.File]::WriteAllBytes($exportPath, $export)
  return (Get-FileHash -LiteralPath $inputPath).Hash.ToLowerInvariant()
}

try {
  $challengeHash = Export-ProofSource $Challenge 'challenge'
  $challengeExport = Join-Path $scratch 'challenge.ndjson'
  $solutionExport = Join-Path $scratch 'solution.ndjson'
  if ($Replay) {
    $previousBytes = Read-BoundedFile (Join-Path $packetPath 'receipt.json') 65536
    $previous = [Text.Encoding]::UTF8.GetString($previousBytes) | ConvertFrom-Json -AsHashtable
    if ($previous.schema_version -cne 'truth-harness.lean-export-proof.v0' -or
        $previous.status -cne 'accepted' -or $previous.theorem -cne $Theorem -or
        $previous.challenge_sha256 -cne $challengeHash -or $previous.image -cne $imageId) {
      throw 'The trusted challenge, theorem, or pinned image differs from the receipt.'
    }
    $bytes = Read-BoundedFile (Join-Path $packetPath 'solution.ndjson') $exportLimit
    [IO.File]::WriteAllBytes($solutionExport, $bytes)
    $sourceHash = $previous.submitted_source_sha256
  } else {
    $sourceHash = Export-ProofSource $Solution 'solution'
  }

  $challengeDigest = (Get-FileHash -LiteralPath $challengeExport).Hash.ToLowerInvariant()
  $solutionDigest = (Get-FileHash -LiteralPath $solutionExport).Hash.ToLowerInvariant()
  if ($Replay -and ($previous.challenge_export_sha256 -cne $challengeDigest -or
      $previous.solution_export_sha256 -cne $solutionDigest -or $sourceHash -cnotmatch '^[a-f0-9]{64}$')) {
    throw 'The checked export bytes differ from the receipt.'
  }
  $referenceInput = Mount-Input $challengeExport '/inputs/challenge.ndjson'
  $proofInput = Mount-Input $solutionExport '/inputs/solution.ndjson'
  $null = Invoke-ProofStage compare @($referenceInput, $proofInput) @($Theorem)
  $null = Invoke-ProofStage lean @($proofInput) @()
  $null = Invoke-ProofStage nanoda @($proofInput) @()

  $receipt = [ordered]@{
    schema_version = 'truth-harness.lean-export-proof.v0'
    status = 'accepted'
    trust = 'proved'
    proof_checker_backed = $true
    scope = 'trusted-formal-statement-and-accepted-export'
    theorem = $Theorem
    image = $imageId
    challenge_sha256 = $challengeHash
    submitted_source_sha256 = $sourceHash
    challenge_export_sha256 = $challengeDigest
    solution_export_sha256 = $solutionDigest
    kernels = @('lean', 'nanoda')
    permitted_axioms = @('propext', 'Quot.sound', 'Classical.choice')
  } | ConvertTo-Json
  if (-not $Replay) {
    New-Item -Type Directory -Path $packetPath | Out-Null
    $savedExport = Join-Path $packetPath 'solution.ndjson'
    $savedReceipt = Join-Path $packetPath 'receipt.json'
    try {
      [IO.File]::Copy($solutionExport, $savedExport)
      [IO.File]::WriteAllText($savedReceipt, $receipt + "`n")
    } catch {
      [IO.File]::Delete($savedReceipt)
      [IO.File]::Delete($savedExport)
      [IO.Directory]::Delete($packetPath)
      throw
    }
  }
  $receipt
} finally {
  foreach ($name in @('challenge.lean', 'solution.lean', 'challenge.ndjson', 'solution.ndjson')) {
    [IO.File]::Delete((Join-Path $scratch $name))
  }
  [IO.Directory]::Delete($scratch)
}
