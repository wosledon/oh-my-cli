param(
  [string]$Version = "",
  [string]$Destination = "",
  [switch]$UpdatePath = $true,
  [switch]$NoUpdatePath = $false
)

$ErrorActionPreference = "Stop"
$Version = $Version -replace '^v', ''
$Repo = "wosledon/oh-my-cli"
$Architecture = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture
$Arch = switch ($Architecture) {
  "X64" { "x64" }
  "Arm64" { "arm64" }
  default { throw "Unsupported architecture: $Architecture" }
}

$Asset = "omc-windows-$Arch.zip"
$DownloadDir = Join-Path ([System.IO.Path]::GetTempPath()) ("oh-my-cli-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $DownloadDir | Out-Null

try {
  $Base = if ($env:OMC_RELEASE_BASE_URL) { $env:OMC_RELEASE_BASE_URL } elseif ($Version) { "https://github.com/$Repo/releases/download/v$Version" } else { "https://github.com/$Repo/releases/latest/download" }
  & curl.exe -fsSL --retry 2 --max-time 60 --noproxy 127.0.0.1,localhost -H "User-Agent: oh-my-cli-installer" "$Base/$Asset" -o (Join-Path $DownloadDir $Asset)
  if ($LASTEXITCODE -ne 0) { throw "Could not download $Asset." }
  & curl.exe -fsSL --retry 2 --max-time 60 --noproxy 127.0.0.1,localhost -H "User-Agent: oh-my-cli-installer" "$Base/SHA256SUMS" -o (Join-Path $DownloadDir "SHA256SUMS")
  if ($LASTEXITCODE -ne 0) { throw "Could not download SHA256SUMS." }

  $Expected = (Get-Content (Join-Path $DownloadDir "SHA256SUMS") | Where-Object { $_ -match "\s(?:\./)?$Asset$" } | Select-Object -First 1) -split "\s+" | Select-Object -First 1
  if (-not $Expected) { throw "Checksum for $Asset was not found." }
  $Actual = (Get-FileHash -Algorithm SHA256 (Join-Path $DownloadDir $Asset)).Hash.ToLowerInvariant()
  if ($Expected -ne $Actual) { throw "Checksum verification failed for $Asset." }
  if ($env:OH_MY_CLI_VERIFY_ATTESTATION -eq "1") {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "GitHub CLI (gh) is required for attestation verification." }
    & gh attestation verify (Join-Path $DownloadDir $Asset) --repo $Repo
    if ($LASTEXITCODE -ne 0) { throw "GitHub attestation verification failed." }
  }

  $ExtractDir = Join-Path $DownloadDir "extracted"
  Expand-Archive -Path (Join-Path $DownloadDir $Asset) -DestinationPath $ExtractDir
  $Binary = Get-ChildItem $ExtractDir -Filter "*.exe" -Recurse | Select-Object -First 1
  if (-not $Binary) { throw "An .exe file was not found in the release archive." }

  if (-not $Destination) { $Destination = Join-Path $env:LOCALAPPDATA "Programs\oh-my-cli\bin" }
  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  $Target = Join-Path $Destination "omc.exe"
  $Backup = "$Target.old"
  if (Test-Path $Target) { Copy-Item $Target $Backup -Force }
  try {
    Copy-Item $Binary.FullName $Target -Force
    if (Test-Path $Backup) { Remove-Item $Backup -Force }
  } catch {
    if (Test-Path $Backup) { Copy-Item $Backup $Target -Force }
    throw
  }

  if ($UpdatePath -and -not $NoUpdatePath) {
    $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($UserPath -notlike "*$Destination*") {
      $Prefix = if ($UserPath) { $UserPath.TrimEnd(";") + ";" } else { "" }
      [Environment]::SetEnvironmentVariable("Path", ($Prefix + $Destination), "User")
    }
  }

  Write-Host "Installed oh-my-cli to $Destination"
  Write-Host "Open a new terminal, then run: omc --help"
} finally {
  Remove-Item $DownloadDir -Recurse -Force -ErrorAction SilentlyContinue
}
