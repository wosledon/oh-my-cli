param(
  [string]$Destination = "",
  [switch]$UpdatePath = $false
)

$ErrorActionPreference = "Stop"
if (-not $Destination) { $Destination = Join-Path $env:LOCALAPPDATA "Programs\oh-my-cli\bin" }
$Target = Join-Path $Destination "omc.exe"
if (Test-Path $Target) {
  Remove-Item $Target -Force
  Write-Host "Removed $Target"
} else {
  Write-Host "oh-my-cli is not installed at $Target"
}

if ($UpdatePath) {
  $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
  if ($UserPath) {
    $Entries = $UserPath.Split(';') | Where-Object { $_ -and $_ -ne $Destination }
    [Environment]::SetEnvironmentVariable("Path", ($Entries -join ';'), "User")
    Write-Host "Removed $Destination from the user PATH."
  }
}
