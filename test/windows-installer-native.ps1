# Run only in Windows Sandbox or a disposable Windows VM/account.
# No pre-existing installation, app folder, or Start menu folder is allowed.
param(
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [Parameter(Mandatory=$true)][string]$AuditPath,
  [switch]$DisposableEnvironment
)
$ErrorActionPreference = 'Stop'
if (-not $DisposableEnvironment -or [Environment]::OSVersion.Platform -ne 'Win32NT') {
  throw 'Use -DisposableEnvironment only in Windows Sandbox or a disposable Windows VM/account.'
}
$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$audit = Get-Content -LiteralPath $AuditPath -Raw | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLower() -ne $audit.sha256) {
  throw 'Installer does not match the audited build.'
}
$appName = 'Cyberpunk C64 Command'
$installDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "Programs\$appName"
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) $appName
$regPath = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\CyberpunkC64Command'
$hive = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryView]::Registry32)
function HasRegistration {
  $key = $hive.OpenSubKey($regPath)
  if ($null -eq $key) { return $false }
  $key.Dispose()
  return $true
}
function Check([bool]$condition, [string]$message) {
  if (-not $condition) { throw $message }
}
Check (-not (Test-Path -LiteralPath $installDir)) 'Existing app folder: test refused.'
Check (-not (Test-Path -LiteralPath $menuDir)) 'Existing Start menu folder: test refused.'
Check (-not (HasRegistration)) 'Existing registration: test refused.'
function Run([string]$exe, [string]$arguments) {
  $process = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru -Wait
  return $process.ExitCode
}

$probe = Join-Path ([IO.Path]::GetTempPath()) ('c64-installer-test-' + [guid]::NewGuid())
[IO.Directory]::CreateDirectory($probe) | Out-Null
$external = Join-Path $probe 'personal files'
[IO.Directory]::CreateDirectory($external) | Out-Null
[IO.File]::WriteAllText((Join-Path $external 'LICENSE'), 'EXTERNAL PERSONAL FILE')
$externalHash = (Get-FileHash -LiteralPath (Join-Path $external 'LICENSE')).Hash

# Regression: install BEFORE creating any target folder, then uninstall.
# Earlier test ordering pre-created the app directory and could hide r2's
# GetFullPathName failure on a completely new profile.
Check ((Run $installer '/S') -eq 0) 'First installation into a missing app folder failed.'
Check (HasRegistration) 'Fresh installation did not register.'
foreach ($entry in $audit.payload.PSObject.Properties) {
  $target = Join-Path $installDir ($entry.Name.Replace('/', '\'))
  Check ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -eq $entry.Value) "First-install payload mismatch: $($entry.Name)"
}
$freshUninstaller = Join-Path $probe 'fresh-uninstall.exe'
Copy-Item -LiteralPath (Join-Path $installDir 'Uninstall.exe') -Destination $freshUninstaller
Check ((Run $freshUninstaller "/S _?=$installDir") -eq 0) 'First uninstall failed.'
Check (-not (Test-Path -LiteralPath $installDir)) 'First uninstall left the empty app directory.'
Check (-not (HasRegistration)) 'First uninstall left the registration.'

# A populated, unrecognized destination must be rejected before any writes.
[IO.Directory]::CreateDirectory($installDir) | Out-Null
$collision = Join-Path $installDir 'LICENSE'
[IO.File]::WriteAllText($collision, 'PRE-EXISTING USER FILE')
Check ((Run $installer '/S') -ne 0) 'Installer accepted an unowned nonempty directory.'
Check ([IO.File]::ReadAllText($collision) -eq 'PRE-EXISTING USER FILE') 'Pre-existing file changed.'
Check (-not (HasRegistration)) 'Rejected installation changed registration.'
Check (@(Get-ChildItem -LiteralPath $installDir -Force).Count -eq 1) 'Rejected installation wrote files.'
[IO.File]::Delete($collision)
[IO.Directory]::Delete($installDir)

# An old custom location must not be silently orphaned or uninstalled.
$legacyKey = $hive.CreateSubKey($regPath)
$legacyKey.SetValue('InstallLocation', $external)
$legacyKey.Dispose()
Check ((Run $installer '/S') -ne 0) 'Installer ignored a legacy custom installation.'
Check (-not (Test-Path -LiteralPath $installDir)) 'Legacy rejection created the new app folder.'
Check ((Get-FileHash -LiteralPath (Join-Path $external 'LICENSE')).Hash -eq $externalHash) 'Legacy location changed.'
$hive.DeleteSubKeyTree($regPath) # This key was created by this test after checking it was absent.

# /D= must not redirect installation to the personal-files fixture.
Check ((Run $installer "/S /D=$external") -eq 0) 'Clean installation failed.'
Check (HasRegistration) 'Missing registration.'
Check ((Get-FileHash -LiteralPath (Join-Path $external 'LICENSE')).Hash -eq $externalHash) '/D target was changed.'
Check (@(Get-ChildItem -LiteralPath $external -Force).Count -eq 1) '/D target received app files.'
foreach ($entry in $audit.payload.PSObject.Properties) {
  $target = Join-Path $installDir ($entry.Name.Replace('/', '\'))
  Check ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -eq $entry.Value) "Installed payload mismatch: $($entry.Name)"
}

# Place personal files in every app folder; they must survive both attempts.
$userFiles = @('personal-test.d64', 'resources\personal-test.sid', 'locales\personal-test.txt')
$userHashes = @{}
foreach ($relative in $userFiles) {
  $target = Join-Path $installDir $relative
  [IO.File]::WriteAllText($target, "PERSONAL TEST FILE: $relative")
  $userHashes[$relative] = (Get-FileHash -LiteralPath $target).Hash
}
# Emulate an older installer in the standard location and verify safe repair.
$legacyKey = $hive.OpenSubKey($regPath, $true)
$legacyKey.DeleteValue('SafeUninstall')
$legacyKey.Dispose()
Check ((Run $installer '/S') -eq 0) 'Repair of a legacy standard-location installation failed.'
foreach ($relative in $userFiles) {
  Check ((Get-FileHash -LiteralPath (Join-Path $installDir $relative)).Hash -eq $userHashes[$relative]) "Repair changed personal file: $relative"
}
$uninstallCopy = Join-Path $probe 'uninstall-test.exe'
Copy-Item -LiteralPath (Join-Path $installDir 'Uninstall.exe') -Destination $uninstallCopy
# _?= prevents a second process so the test can wait for the actual uninstaller.
Check ((Run $uninstallCopy "/S _?=$external") -ne 0) 'Uninstaller accepted a foreign destination.'
Check ((Get-FileHash -LiteralPath (Join-Path $external 'LICENSE')).Hash -eq $externalHash) 'Foreign file changed.'

# A directory junction must stop deletion before any payload is removed.
$resources = Join-Path $installDir 'resources'
$savedResources = Join-Path $installDir 'resources-test-saved'
[IO.Directory]::Move($resources, $savedResources)
New-Item -ItemType Junction -Path $resources -Target $external | Out-Null
Check ((Run $uninstallCopy "/S _?=$installDir") -ne 0) 'Uninstaller followed a directory junction.'
Check (Test-Path -LiteralPath (Join-Path $installDir "$appName.exe")) 'Junction rejection removed payload.'
Check ((Get-FileHash -LiteralPath (Join-Path $external 'LICENSE')).Hash -eq $externalHash) 'Junction target changed.'
[IO.Directory]::Delete($resources) # Nonrecursive: removes the junction itself.
[IO.Directory]::Move($savedResources, $resources)

# A locked app file must leave a working uninstaller registration for retry.
$lockedPath = Join-Path $resources 'app.asar'
$handle = [IO.File]::Open($lockedPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::None)
try {
  Check ((Run $uninstallCopy "/S _?=$installDir") -ne 0) 'Uninstall reported success with a locked app file.'
  Check (HasRegistration) 'Failed uninstall removed registration.'
  Check (Test-Path -LiteralPath (Join-Path $installDir 'Uninstall.exe')) 'Failed uninstall removed its retry path.'
} finally {
  $handle.Dispose()
}
Check ((Run $uninstallCopy "/S _?=$installDir") -eq 0) 'Retry after unlocking failed.'
Check (-not (HasRegistration)) 'Successful uninstall left registration.'
foreach ($entry in $audit.payload.PSObject.Properties) {
  Check (-not (Test-Path -LiteralPath (Join-Path $installDir ($entry.Name.Replace('/', '\'))))) "App file left behind: $($entry.Name)"
}
foreach ($relative in $userFiles) {
  Check ((Get-FileHash -LiteralPath (Join-Path $installDir $relative)).Hash -eq $userHashes[$relative]) "Personal file changed: $relative"
}
Check (-not (Test-Path -LiteralPath (Join-Path $installDir 'Uninstall.exe'))) 'Uninstaller left behind.'
Check (-not (Test-Path -LiteralPath $menuDir)) 'Start menu entries left behind.'
$hive.Dispose()
Write-Output "PASS: collision rejection, fixed /D destination, payload hashes, foreign uninstall destination, junction protection, locked-file retry and personal-file preservation."
Write-Output "Personal test files deliberately remain at $installDir and $external for inspection. Discard the sandbox afterwards."
