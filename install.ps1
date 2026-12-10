param(
  [string]$Version = "",
  [string]$Destination = "",
  [switch]$UpdatePath = $true
)

$ErrorActionPreference = "Stop"
$Repo = "wosledon/oh-my-cli"
$Arch = switch ([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture) {
  "X64" { "x64" }
  "Arm64" { "arm64" }
  default { throw "Unsupported architecture: $([Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture)" }
}

if (-not $Version) {
  $Release = Invoke-RestMethod -Headers @{ "User-Agent" = "oh-my-cli-installer" } "https://api.github.com/repos/$Repo/releases/latest"
  $Version = $Release.tag_name.TrimStart("v")
}

$Asset = "omc-windows-$Arch.zip"
$DownloadDir = Join-Path ([System.IO.Path]::GetTempPath()) ("oh-my-cli-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $DownloadDir | Out-Null

try {
  $Base = "https://github.com/$Repo/releases/download/v$Version"
  Invoke-WebRequest -Headers @{ "User-Agent" = "oh-my-cli-installer" } "$Base/$Asset" -OutFile (Join-Path $DownloadDir $Asset)
  Invoke-WebRequest -Headers @{ "User-Agent" = "oh-my-cli-installer" } "$Base/SHA256SUMS" -OutFile (Join-Path $DownloadDir "SHA256SUMS")

  $Expected = (Get-Content (Join-Path $DownloadDir "SHA256SUMS") | Where-Object { $_ -match "\s$Asset$" } | Select-Object -First 1) -split "\s+" | Select-Object -First 1
  if (-not $Expected) { throw "Checksum for $Asset was not found." }
  $Actual = (Get-FileHash -Algorithm SHA256 (Join-Path $DownloadDir $Asset)).Hash.ToLowerInvariant()
  if ($Expected -ne $Actual) { throw "Checksum verification failed for $Asset." }

  $ExtractDir = Join-Path $DownloadDir "extracted"
  Expand-Archive -Path (Join-Path $DownloadDir $Asset) -DestinationPath $ExtractDir
  $Binary = Get-ChildItem $ExtractDir -Filter "*.exe" -Recurse | Select-Object -First 1
  if (-not $Binary) { throw "An .exe file was not found in the release archive." }

  if (-not $Destination) { $Destination = Join-Path $env:LOCALAPPDATA "Programs\oh-my-cli\bin" }
  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  Copy-Item $Binary.FullName (Join-Path $Destination "omc.exe") -Force

  if ($UpdatePath) {
    $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($UserPath -notlike "*$Destination*") {
      [Environment]::SetEnvironmentVariable("Path", ($UserPath.TrimEnd(";") + ";" + $Destination), "User")
    }
  }

  Write-Host "Installed oh-my-cli to $Destination"
  Write-Host "Open a new terminal, then run: omc --help"
} finally {
  Remove-Item $DownloadDir -Recurse -Force -ErrorAction SilentlyContinue
}
