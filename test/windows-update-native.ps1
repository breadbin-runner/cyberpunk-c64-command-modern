# Integration test: use Windows Sandbox or a disposable Windows account only.
param(
  [Parameter(Mandatory=$true)][string]$PreviousInstallerPath,
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [Parameter(Mandatory=$true)][string]$AuditPath,
  [string]$Baseline='3.12.1',
  [switch]$FromR9,
  [switch]$FromR10,
  [switch]$DisposableEnvironment
)
$ErrorActionPreference='Stop'
if (-not $DisposableEnvironment -or [Environment]::OSVersion.Platform -ne 'Win32NT') { throw 'Requires disposable Windows Sandbox/VM and -DisposableEnvironment.' }
$installer=(Resolve-Path -LiteralPath $InstallerPath).Path
$previous=(Resolve-Path -LiteralPath $PreviousInstallerPath).Path
$audit=Get-Content -LiteralPath $AuditPath -Raw | ConvertFrom-Json
function Check($condition,$message) { if (-not $condition) { throw $message } }
Check ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLower() -eq $audit.sha256) 'Installer checksum mismatch'
$name='Cyberpunk C64 Command'
$install=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "Programs\$name"
$profile=Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'CYBERPUNK 2077 COMMAND'
$menu=Join-Path ([Environment]::GetFolderPath('Programs')) $name
$desktop=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) "$name.lnk"
$regPath='Software\Microsoft\Windows\CurrentVersion\Uninstall\CyberpunkC64Command'
$hive=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::Registry32)
foreach ($p in @($install,$profile,$menu,$desktop,"$install.update-backup")) { Check (-not (Test-Path -LiteralPath $p)) "Existing user data; test refused: $p" }
$key=$hive.OpenSubKey($regPath); if ($key) { $key.Dispose(); throw 'Existing installation registration; test refused' }
function Run($exe,$arguments) { return (Start-Process -FilePath $exe -ArgumentList $arguments -PassThru -Wait).ExitCode }
function Snapshot {
  $hashes=@{}
  foreach ($entry in $audit.payload.PSObject.Properties) { $p=Join-Path $install $entry.Name; $hashes[$entry.Name]=(Get-FileHash -LiteralPath $p).Hash }
  return $hashes
}
function Unchanged($hashes) { foreach ($n in $hashes.Keys) { Check ((Get-FileHash -LiteralPath (Join-Path $install $n)).Hash -eq $hashes[$n]) "Unexpected changed payload: $n" } }
if ($FromR9) {
  $baseline='4.0.0-beta.1'
  Check ((Get-FileHash -LiteralPath $previous).Hash.ToLowerInvariant() -eq '43b3a5c87c9fe2fca4fa8bf2924d5b4d7d2e44f132597cdffa390bc91bc45649') 'Expected r9 baseline'
  Check ($audit.installerRevision -eq 12) 'Expected revision 12'
} elseif ($FromR10) {
  $baseline='4.0.0-beta.1'
  Check ((Get-FileHash -LiteralPath $previous).Hash.ToLowerInvariant() -eq 'b0612747ad33628b4fd628057eec0763a150584a63e361613a52806575fa6c1b') 'Expected r10 baseline'
  Check ($audit.installerRevision -eq 12) 'Expected revision 12'
}
Check ((Run $previous '/S') -eq 0) 'Baseline installation failed'
$key=$hive.OpenSubKey($regPath); try { Check ($key.GetValue('DisplayVersion') -eq $baseline) 'Wrong baseline' } finally { $key.Dispose() }
[IO.Directory]::CreateDirectory($profile) | Out-Null
$profileFile=Join-Path $profile 'update-test-settings.txt';[IO.File]::WriteAllText($profileFile,'PERSONAL SETTINGS')
$personal=Join-Path $install 'resources/personal.sid';[IO.File]::WriteAllText($personal,'PERSONAL SID')
Check ((Run $installer '/S /DESKTOP=1') -eq 0) 'Upgrade or repair failed'
Check ([IO.File]::ReadAllText($profileFile) -eq 'PERSONAL SETTINGS') 'Profile changed'
Check ([IO.File]::ReadAllText($personal) -eq 'PERSONAL SID') 'Personal app-folder file changed'
if ($baseline -ne '3.12.1') {
  $helper=Join-Path $install 'resources/c64-windows-lan.exe'
  Check ((Get-FileHash -LiteralPath $helper).Hash.ToLowerInvariant() -eq $audit.nativeLan.sha256) 'Missing or wrong native LAN helper'
  & $helper
  Check ($LASTEXITCODE -eq 1) 'Native helper failed to load or accepted an empty destination'
} else {
  Check (-not (Test-Path -LiteralPath (Join-Path $install 'Neuerungen-3.12.1.txt'))) 'Unmodified obsolete release notes were not removed'
}
Check (Test-Path -LiteralPath $desktop) 'Selected desktop shortcut not created'
$shell=New-Object -ComObject WScript.Shell
Check ($shell.CreateShortcut($desktop).TargetPath -eq (Join-Path $install "$name.exe")) 'Wrong desktop target'
foreach ($entry in $audit.payload.PSObject.Properties) { Check ((Get-FileHash -LiteralPath (Join-Path $install $entry.Name) -Algorithm SHA256).Hash.ToLower() -eq $entry.Value) "Payload mismatch: $($entry.Name)" }
Check (-not (Test-Path -LiteralPath "$install.update-backup")) 'Completed update left recovery backup'
$hashes=Snapshot
# Lock a late payload file: failure must happen before ANY installed file changes.
$handle=[IO.File]::Open((Join-Path $install 'resources/app.asar'),[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None)
try { Check ((Run $installer '/S /DESKTOP=0') -ne 0) 'Locked-file update was accepted' } finally { $handle.Dispose() }
Unchanged $hashes
Check ((Run $installer '/S /DESKTOP=0') -eq 0) 'Same-version repair failed'
Check (Test-Path -LiteralPath $desktop) 'Unselected desktop option deleted existing shortcut'
# Force the installed version ahead; the new installer must refuse a downgrade.
$key=$hive.OpenSubKey($regPath,$true);$key.SetValue('DisplayVersion','99.0.0');$key.Dispose()
try { Check ((Run $installer '/S') -ne 0) 'Downgrade was accepted'; Unchanged $hashes }
finally { $key=$hive.OpenSubKey($regPath,$true);$key.SetValue('DisplayVersion',$audit.appVersion);$key.Dispose() }
# Personally replaced shortcut should survive uninstall.
$link=$shell.CreateShortcut($desktop);$link.TargetPath=Join-Path $env:WINDIR 'notepad.exe';$link.Save()
$uninstaller=Join-Path ([IO.Path]::GetTempPath()) ('c64-update-uninstall-'+[guid]::NewGuid()+'.exe')
Copy-Item -LiteralPath (Join-Path $install 'Uninstall.exe') -Destination $uninstaller
Check ((Run $uninstaller "/S _?=$install") -eq 0) 'Uninstall failed'
Check (Test-Path -LiteralPath $desktop) 'Personally replaced desktop shortcut was removed'
Check ([IO.File]::ReadAllText($profileFile) -eq 'PERSONAL SETTINGS') 'Uninstall changed profile'
Check ([IO.File]::ReadAllText($personal) -eq 'PERSONAL SID') 'Uninstall changed personal SID'
$hive.Dispose()
Write-Output 'PASS: baseline upgrade/repair, payload hashes, profile/personal-file preservation, obsolete-file cleanup, desktop creation/preservation, locked-file refusal, same-version repair, downgrade refusal, uninstall preservation.'
Write-Output 'Discard the sandbox after inspection; personal test files intentionally remain.'
