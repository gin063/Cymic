param(
  [switch]$BuildApp
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$TauriConf = Get-Content (Join-Path $Root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$Version = $TauriConf.version
$AppExe = Join-Path $Root "src-tauri\target\release\cymic.exe"

if ($BuildApp -or -not (Test-Path $AppExe)) {
  Write-Host "[1/3] Building Cymic release binary (v$Version)..." -ForegroundColor Cyan
  Push-Location $Root
  try {
    npm run tauri build -- --no-bundle
    if ($LASTEXITCODE -ne 0) { throw "tauri build failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $AppExe)) {
  throw "Release binary not found at $AppExe"
}

Write-Host "[2/3] Building Cymic Obsidian Installer (v$Version)..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "installer")
try {
  cargo build --release
  if ($LASTEXITCODE -ne 0) { throw "installer cargo build failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

Write-Host "[3/3] Staging release artifacts..." -ForegroundColor Cyan
$OutDir = Join-Path $Root "release"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$SetupSrc = Join-Path $Root "installer\target\release\cymic-setup.exe"
$SetupDst = Join-Path $OutDir "Cymic_${Version}_x64-setup.exe"
$PortableDst = Join-Path $OutDir "Cymic_${Version}_x64_portable.exe"

Copy-Item -Force $SetupSrc $SetupDst
Copy-Item -Force $AppExe $PortableDst

Get-Item $SetupDst, $PortableDst | ForEach-Object {
  $mb = [math]::Round($_.Length / 1MB, 2)
  $hash = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.Substring(0, 16)
  Write-Host ("  OK  {0,-32} {1,6} MB  sha256:{2}..." -f $_.Name, $mb, $hash) -ForegroundColor Green
}
