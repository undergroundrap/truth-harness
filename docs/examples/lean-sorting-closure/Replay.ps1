[CmdletBinding()]
param(
    [switch] $Controls,
    [string] $Docker,
    [string] $LeanImage = 'sha256:9bfd63f955129abaf2e7b9ec7e93e5574b00555ef3a46379853c6bee424c45af'
)

$ErrorActionPreference = 'Stop'
if (-not $Docker) {
    $fromPath = Get-Command docker -CommandType Application -ErrorAction SilentlyContinue
    if ($fromPath) {
        $Docker = $fromPath.Source
    } elseif ($IsWindows) {
        $Docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
    } else {
        throw 'Docker CLI not found. Pass -Docker with its path.'
    }
}

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$example = '/repo/docs/examples/lean-sorting-closure'
$common = @(
    'run', '--pull=never', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges', '--pids-limit', '64',
    '--mount', "type=bind,source=$repo,target=/repo,readonly"
)
$modes = @('four')
if ($Controls) {
    $modes += 'omitted', 'wrong-budget', 'extra-axiom'
}
foreach ($mode in $modes) {
    & $Docker @common --memory 2g --cpus 2 --tmpfs '/tmp:rw,nosuid,nodev,size=256m' `
        --env 'PATH=/opt/lean/bin:/usr/local/bin:/usr/bin:/bin' --env 'LEAN_NUM_THREADS=1' `
        --entrypoint timeout $LeanImage 180 node "$example/replay.mjs" $mode
    if ($LASTEXITCODE -ne 0) {
        throw "Offline Lean replay $mode exited $LASTEXITCODE."
    }
}

& $Docker @common --memory 256m --cpus 1 `
    'python@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3' `
    python -B /repo/tools/bounded-minimum/closure_sorting.py `
    --scope "$example/evidence/scope.json" `
    --scope-sha256 cca92010af8431768d1a14ccb76a83cf61d8ab56759f2347a7e8d2057448e1e2 `
    --certificate "$example/evidence/certificate.json"
if ($LASTEXITCODE -ne 0) {
    throw "Offline executable witness replay exited $LASTEXITCODE."
}
