# F01 benchmark runner (Windows PowerShell).
#
# Sequential by design: running models concurrently would contaminate the
# latency and RSS measurements. Each model runs in its own process.
#
# Usage:
#   .\run_all.ps1 -Python "C:\path\to\venv\Scripts\python.exe" `
#                 -Data "C:\path\to\p3m" `
#                 -Out ".\out"
#
# `-Data` must contain manifest.json, images/ and masks/ produced by
# prepare_dataset.py.

param(
    [Parameter(Mandatory = $true)][string]$Python,
    [Parameter(Mandatory = $true)][string]$Data,
    [string]$Out = (Join-Path $PSScriptRoot "out"),
    [switch]$SkipAffinity
)

$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "benchmark.py"
$manifest = Join-Path $Data "manifest.json"

if (-not (Test-Path $manifest)) {
    throw "manifest.json not found in $Data"
}

function Invoke-Bench {
    param(
        [string]$Model,
        [int]$Limit,
        [string]$Subdir,
        [string]$Affinity = "",
        [int]$Threads = 0,
        [int]$TargetEdge = 2048
    )
    $outDir = Join-Path $Out $Subdir
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $pyArgs = @(
        $script,
        "--manifest", $manifest,
        "--model", $Model,
        "--out", $outDir,
        "--limit", "$Limit",
        "--target-edge", "$TargetEdge",
        "--repeats", "1",
        "--warmup", "1",
        "--save-masks"
    )
    if ($Affinity) { $pyArgs += @("--affinity", $Affinity) }
    if ($Threads) { $pyArgs += @("--threads", "$Threads") }
    Write-Host "=== $Model | $Subdir | limit=$Limit | affinity=$Affinity ===" -ForegroundColor Cyan
    & $Python @pyArgs
    if ($LASTEXITCODE -ne 0) { throw "benchmark failed for $Model ($Subdir)" }
}

# --- Native: all logical CPUs ------------------------------------------------
# Full sample for the two CPU-viable candidates.
Invoke-Bench -Model "u2net" -Limit 60 -Subdir "native"
Invoke-Bench -Model "isnet-general-use" -Limit 60 -Subdir "native"

# BiRefNet is much slower; a smaller deterministic subset is enough to decide.
Invoke-Bench -Model "birefnet-general-lite" -Limit 20 -Subdir "native"
Invoke-Bench -Model "birefnet-general" -Limit 12 -Subdir "native"

if (-not $SkipAffinity) {
    # --- 2 logical CPUs on different physical cores (0 and 2) ----------------
    # Proxy for a 2 vCPU cloud instance.
    Invoke-Bench -Model "u2net" -Limit 30 -Subdir "2cpu" -Affinity "0,2" -Threads 2
    Invoke-Bench -Model "isnet-general-use" -Limit 30 -Subdir "2cpu" -Affinity "0,2" -Threads 2
    Invoke-Bench -Model "birefnet-general-lite" -Limit 8 -Subdir "2cpu" -Affinity "0,2" -Threads 2

    # --- 2 SMT siblings (0 and 1) -------------------------------------------
    # Stress case: roughly one physical core, i.e. a pessimistic 2 vCPU.
    Invoke-Bench -Model "u2net" -Limit 10 -Subdir "smt" -Affinity "0,1" -Threads 2
    Invoke-Bench -Model "isnet-general-use" -Limit 10 -Subdir "smt" -Affinity "0,1" -Threads 2
}

Write-Host "Benchmark run complete. Results in $Out" -ForegroundColor Green
