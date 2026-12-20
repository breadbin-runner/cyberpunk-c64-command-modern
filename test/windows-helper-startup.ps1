# On the macOS builder, Windows shell folders or the Registry API fail early.
# This deliberately verifies that even that early failure is caught and logged.
$ErrorActionPreference='Stop'
if ([Environment]::OSVersion.Platform -eq 'Win32NT') { throw 'This startup-failure probe is for the non-Windows builder only.' }
$root=Join-Path ([IO.Path]::GetTempPath()) ('c64-helper-startup-'+[guid]::NewGuid())
[IO.Directory]::CreateDirectory($root) | Out-Null
try {
  $log=Join-Path $root 'startup.log'
  $script=Join-Path $PSScriptRoot '../scripts/windows-install-transaction.ps1'
  $output=& (Join-Path $PSHOME 'pwsh') -NoLogo -NoProfile -File $script -Stage (Join-Path $root 'stage') -LogPath $log 2>&1 | Out-String
  if ($LASTEXITCODE -ne 1) { throw "Expected controlled startup failure, got $LASTEXITCODE" }
  if ($output -notmatch 'HELPER START' -or $output -notmatch 'FAILED / FEHLER') { throw "Missing captured startup failure: $output" }
  $bytes=[IO.File]::ReadAllBytes($log)
  if ($bytes.Length -lt 2 -or $bytes[0] -ne 255 -or $bytes[1] -ne 254) { throw 'Missing UTF-16LE log BOM' }
  $text=[IO.File]::ReadAllText($log,[Text.Encoding]::Unicode)
  if ($text -notmatch 'HELPER START' -or $text -notmatch 'FAILED / FEHLER' -or $text -notmatch 'Known folder unavailable|OpenBaseKey') { throw "Early initialization failure missing from persistent log: $text" }
  if ($output -match 'null-valued expression') { throw 'Cleanup masked the original startup failure' }
  Write-Output 'PASS: actual helper startup failure is caught, console output and UTF-16 log retain the initialization error, cleanup does not mask it.'
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
