[CmdletBinding()]
param(
    [string] $Docker,
    [string] $LeanImage = 'sha256:9bfd63f955129abaf2e7b9ec7e93e5574b00555ef3a46379853c6bee424c45af'
)

$ErrorActionPreference = 'Stop'
if (-not $Docker) {
    $dockerCommand = Get-Command docker -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($dockerCommand) {
        $Docker = $dockerCommand.Source
    } elseif ($IsWindows) {
        $Docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
    } else {
        throw 'Docker CLI not found. Pass -Docker with its path.'
    }
}
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$reference = '/repo/docs/examples/lean-weighted-closure'

$common = @(
    'run', '--pull=never', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges', '--pids-limit', '64',
    '--mount', "type=bind,source=$repo,target=/repo,readonly"
)
& $Docker @common --memory 2g --cpus 2 --tmpfs '/tmp:rw,nosuid,nodev,size=128m' `
    --env 'PATH=/opt/lean/bin:/usr/local/bin:/usr/bin:/bin' --env 'LEAN_NUM_THREADS=1' `
    --entrypoint timeout $LeanImage 120 /bin/sh "$reference/replay-lean.sh"
if ($LASTEXITCODE -ne 0) { throw "Lean replay exited $LASTEXITCODE." }

& $Docker @common --memory 256m --cpus 1 --tmpfs '/tmp:rw,nosuid,nodev,size=16m' `
    'python@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3' `
    python -I -B "$reference/choice-fixture.py"
if ($LASTEXITCODE -ne 0) { throw "One-byte executable replay exited $LASTEXITCODE." }
