# Windows PowerShell 5.1, included with Windows 10/11. No elevation or downloads.
param(
  [Parameter(Mandatory=$true)][string]$Stage,
  [ValidateSet('0','1')][string]$DesktopShortcut = '0',
  [string]$LogPath = ''
)
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
$appName = 'Cyberpunk C64 Command'
$install = $null
$backup = $null
$menu = $null
$desktop = $null
$regPath = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\CyberpunkC64Command'
$manifestName = '.c64-install.json'
$hive = $null
$registryNames = @('DisplayName','DisplayVersion','Publisher','InstallLocation','DisplayIcon','UninstallString','SafeUninstall','NoModify','NoRepair','DesktopShortcut')
$menuNames = @("$appName.lnk",'Handbuch Deutsch.lnk','Manual English.lnk','Deinstallieren.lnk')
$journal = $null
$log = if ($LogPath) { $LogPath } else { Join-Path ([IO.Path]::GetTempPath()) 'Cyberpunk-C64-Command-Update.log' }
function Log([string]$message) {
  Write-Output $message
  try { Add-Content -LiteralPath $log -Value ("{0:o} {1}" -f [DateTime]::Now,$message) -Encoding Unicode } catch {}
}
function PlainPath([string]$target, [bool]$directory) {
  # Check all ancestors, including Programs and redirected parents.
  $item = $target
  while ($item) {
    $attributes = $null
    try { $attributes = [IO.File]::GetAttributes($item) }
    catch [IO.FileNotFoundException] {} catch [IO.DirectoryNotFoundException] {}
    if ($null -ne $attributes) {
      if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Redirected path: $item" }
      $expectedDirectory = ($item -ne $target) -or $directory
      if ((($attributes -band [IO.FileAttributes]::Directory) -ne 0) -ne $expectedDirectory) { throw "Unexpected file type: $item" }
    }
    $parent = [IO.Path]::GetDirectoryName($item)
    if ($parent -eq $item) { break }; $item = $parent
  }
}
function RelativePath([string]$name) {
  if (-not $name -or $name.Length -gt 220 -or $name.Contains('\') -or $name.StartsWith('/')) { throw 'Invalid manifest path' }
  foreach ($part in $name.Split('/')) {
    if (-not $part -or $part -match '[<>:"\\|?*\x00-\x1f]' -or $part -match '[. ]$' -or $part -match '^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)') { throw "Invalid manifest path: $name" }
  }
  return $name.Replace('/',[IO.Path]::DirectorySeparatorChar)
}
function Hash([string]$file) {
  # No Get-FileHash: it is missing here when the setup was launched from PowerShell 7.
  $sha = [Security.Cryptography.SHA256]::Create(); $stream = [IO.File]::OpenRead($file)
  try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
  finally { $stream.Dispose(); $sha.Dispose() }
}
function ReadManifest([string]$file) {
  PlainPath $file $false
  if ((Get-Item -LiteralPath $file).Length -gt 1048576) { throw 'Manifest too large' }
  $m = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
  if ($m.version -notmatch '^\d+\.\d+\.\d+(-beta\.\d+)?$') { throw 'Invalid manifest version' }
  $seen = @{}
  foreach ($p in $m.files.PSObject.Properties) {
    $null = RelativePath $p.Name
    if ($seen.ContainsKey($p.Name) -or $p.Value -notmatch '^[a-f0-9]{64}$' -or $p.Name -eq $manifestName -or $p.Name -eq 'Uninstall.exe') { throw 'Invalid manifest entry' }
    $seen[$p.Name] = $true
  }
  if (-not $seen.ContainsKey("$appName.exe") -or -not $seen.ContainsKey('resources/app.asar')) { throw 'Incomplete manifest' }
  return $m
}
function CompareVersion([string]$a, [string]$b) {
  $pattern = '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.(0|[1-9]\d*))?$'
  if ($a -notmatch $pattern) { throw "Cannot verify installed version: $a" }
  $x = @([long]$Matches[1],[long]$Matches[2],[long]$Matches[3]); $xb = $Matches[4]
  if ($b -notmatch $pattern) { throw "Cannot verify new version: $b" }
  $y = @([long]$Matches[1],[long]$Matches[2],[long]$Matches[3]); $yb = $Matches[4]
  for ($i=0; $i -lt 3; $i++) { if ($x[$i] -gt $y[$i]) { return 1 }; if ($x[$i] -lt $y[$i]) { return -1 } }
  if (-not $xb -and -not $yb) { return 0 }; if (-not $xb) { return 1 }; if (-not $yb) { return -1 }
  return ([long]$xb).CompareTo([long]$yb)
}
function Target($entry) {
  switch ($entry.scope) {
    'app' { return Join-Path $install (RelativePath $entry.name) }
    'menu' { if ($menuNames -notcontains $entry.name) { throw 'Invalid menu entry' }; return Join-Path $menu $entry.name }
    'desktop' { if ($entry.name -ne "$appName.lnk") { throw 'Invalid desktop entry' }; return Join-Path $desktop $entry.name }
    default { throw 'Invalid backup scope' }
  }
}
function SaveJournal {
  $temp = Join-Path $backup 'journal.tmp'
  $file = Join-Path $backup 'journal.json'
  PlainPath $temp $false; PlainPath $file $false
  $bytes = [Text.Encoding]::UTF8.GetBytes(($journal | ConvertTo-Json -Depth 10))
  $stream = [IO.File]::Open($temp,[IO.FileMode]::Create,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
  if ([IO.File]::Exists($file)) { [IO.File]::Replace($temp,$file,[System.Management.Automation.Language.NullString]::Value) } else { [IO.File]::Move($temp,$file) }
}
function CheckJournal($j) {
  if ($j.format -ne 1 -or $j.install -ne $install -or @('preparing','applying','committed') -notcontains $j.state) { throw 'Unrecognized recovery journal' }
  if ($j.entries.Count -gt 20000) { throw 'Invalid recovery journal size' }
  $seen = @{}
  for ($i=0; $i -lt $j.entries.Count; $i++) {
    $entry = $j.entries[$i]; $target = Target $entry; PlainPath $target $false
    if ($seen.ContainsKey($target) -or $entry.existed -isnot [bool]) { throw 'Invalid recovery entry' }; $seen[$target]=$true
    $copy = Join-Path $backup "$i.bak"; PlainPath $copy $false
    if ($j.state -eq 'applying' -and $entry.existed -and ((-not [IO.File]::Exists($copy)) -or (Hash $copy) -ne $entry.hash)) { throw "Missing or damaged backup: $copy" }
  }
  foreach ($r in $j.registry) { if ($registryNames -notcontains $r.name -or @('String','DWord') -notcontains $r.kind) { throw 'Invalid registry backup' } }
}
function CleanBackup {
  # Never recurse or follow paths recorded outside the fixed backup directory.
  for ($i=0; $i -lt $journal.entries.Count; $i++) {
    $p = Join-Path $backup "$i.bak"; PlainPath $p $false; if ([IO.File]::Exists($p)) { [IO.File]::Delete($p) }
  }
  $tmp = Join-Path $backup 'journal.tmp'; PlainPath $tmp $false; if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
  # Refuse cleanup of unexpected contents; keep journal for a safe retry.
  $extra = @(Get-ChildItem -LiteralPath $backup -Force | Where-Object { $_.Name -ne 'journal.json' })
  if ($extra.Count) { throw 'Unexpected files in recovery directory; retained for inspection' }
  [IO.File]::Delete((Join-Path $backup 'journal.json')); [IO.Directory]::Delete($backup)
}
function RestoreRegistry {
  if (-not $journal.hadRegistry) { $hive.DeleteSubKey($regPath,$false); return }
  $key = $hive.CreateSubKey($regPath)
  try {
    foreach ($name in $registryNames) { $key.DeleteValue($name,$false) }
    foreach ($r in $journal.registry) {
      $value = $r.value; if ($r.kind -eq 'DWord') { $value = [int]$value }
      $key.SetValue($r.name,$value,[Enum]::Parse([Microsoft.Win32.RegistryValueKind],$r.kind))
    }
  } finally { $key.Dispose() }
}
function Recover {
  CheckJournal $journal
  if ($journal.state -eq 'applying') {
    Log 'Restoring the previous installation / Vorherige Installation wird wiederhergestellt.'
    for ($i=$journal.entries.Count-1; $i -ge 0; $i--) {
      $entry = $journal.entries[$i]; $target = Target $entry; PlainPath $target $false
      if ($entry.existed) {
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
        [IO.File]::Copy((Join-Path $backup "$i.bak"),$target,$true)
        if ((Hash $target) -ne $entry.hash) { throw "Recovery verification failed: $target" }
      } elseif ([IO.File]::Exists($target)) { [IO.File]::Delete($target) }
    }
    RestoreRegistry
    $journal.state = 'preparing'; SaveJournal
  }
  CleanBackup
}
function AssertAppClosed {
  if (@(Get-Process -Name $appName -ErrorAction SilentlyContinue).Count) {
    throw 'App is running. Finish transfers and close Cyberpunk C64 Command, then retry. / App laeuft. Uebertragungen beenden, App schliessen und erneut versuchen.'
  }
}
try {
  Log 'HELPER START / Installationsskript gestartet'
  $localData = [Environment]::GetFolderPath('LocalApplicationData')
  $programs = [Environment]::GetFolderPath('Programs')
  $desktop = [Environment]::GetFolderPath('DesktopDirectory')
  if (-not $localData) { throw 'Known folder unavailable: LocalApplicationData / Windows-Programmordner nicht ermittelbar.' }
  if (-not $programs) { throw 'Known folder unavailable: Programs / Windows-Startmenueordner nicht ermittelbar.' }
  if ($DesktopShortcut -eq '1' -and -not $desktop) { throw 'Known folder unavailable: DesktopDirectory / Windows-Desktopordner nicht ermittelbar.' }
  $install = Join-Path $localData "Programs\$appName"
  $backup = "$install.update-backup"
  $menu = Join-Path $programs $appName
  $hive = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryView]::Registry32)
  PlainPath $install $true; PlainPath $backup $true; PlainPath $Stage $true
  AssertAppClosed
  if ([IO.Directory]::Exists($backup)) {
    $file = Join-Path $backup 'journal.json'; PlainPath $file $false
    if (-not [IO.File]::Exists($file)) {
      if (@(Get-ChildItem -LiteralPath $backup -Force).Count) { throw "Unrecognized backup folder: $backup" }
      [IO.Directory]::Delete($backup)
    } else {
      if ((Get-Item -LiteralPath $file).Length -gt 4194304) { throw 'Recovery journal too large' }
      $journal = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
      Recover; $journal = $null
    }
  }
  $manifest = ReadManifest (Join-Path $Stage $manifestName)
  $key = $hive.OpenSubKey($regPath)
  $hadRegistry = $null -ne $key; $savedRegistry = @(); $oldVersion = ''; $registered = $false
  if ($key) {
    try {
      if ($key.GetValue('InstallLocation','') -ne $install) { throw 'Registered installation is in another folder' }
      $oldVersion = [string]$key.GetValue('DisplayVersion','')
      if ((CompareVersion $oldVersion $manifest.version) -gt 0) { throw "Downgrade blocked / Aeltere Version gesperrt: $oldVersion -> $($manifest.version)" }
      $registered = $key.GetValue('SafeUninstall',0) -eq 1 -or ([IO.File]::Exists((Join-Path $install "$appName.exe")) -and [IO.File]::Exists((Join-Path $install 'resources/app.asar')) -and [IO.File]::Exists((Join-Path $install 'Uninstall.exe')))
      foreach ($name in $registryNames) {
        if ($key.GetValueNames() -contains $name) { $savedRegistry += @{name=$name;value=$key.GetValue($name);kind=$key.GetValueKind($name).ToString()} }
      }
    } finally { $key.Dispose() }
  }
  if (-not $registered -and [IO.Directory]::Exists($install) -and @(Get-ChildItem -LiteralPath $install -Force).Count) { throw 'Unrecognized nonempty app folder' }
  $operation = 'NEW INSTALL / NEUINSTALLATION'
  if ($registered) { if ($oldVersion -eq $manifest.version) { $operation='REPAIR / REPARATUR' } else { $operation='UPDATE / AKTUALISIERUNG' } }
  Log "$operation : $oldVersion -> $($manifest.version)"
  $newFiles = @{}; $sources = @{}
  foreach ($p in $manifest.files.PSObject.Properties) {
    $relative = RelativePath $p.Name; $source = Join-Path $Stage $relative
    PlainPath $source $false
    if ((Hash $source) -ne $p.Value) { throw "Damaged installer payload: $($p.Name)" }
    $newFiles[$p.Name] = $true; $sources[$p.Name] = $source
  }
  foreach ($name in @('Uninstall.exe',$manifestName)) { $sources[$name] = Join-Path $Stage $name; PlainPath $sources[$name] $false }
  $old = $null
  if ($registered -and [IO.File]::Exists((Join-Path $install $manifestName))) { $old = ReadManifest (Join-Path $install $manifestName) }
  elseif ($registered -and $oldVersion -eq '3.12.1') { $old = ReadManifest (Join-Path $Stage 'legacy-3.12.1.json') }
  $obsolete = @()
  if ($old) {
    if ($old.version -ne $oldVersion) { throw 'Installed version and ownership manifest disagree' }
    foreach ($p in $old.files.PSObject.Properties) {
      if (-not $newFiles.ContainsKey($p.Name)) {
        $target = Join-Path $install (RelativePath $p.Name); PlainPath $target $false
        # Preserve personally modified files that once belonged to the app.
        if ([IO.File]::Exists($target) -and (Hash $target) -eq $p.Value) { $obsolete += $p.Name }
      }
    }
  }
  # With a known ownership inventory, refuse new package filenames that
  # collide with unrelated existing files instead of overwriting personal data.
  if ($old) {
    $owned = @{}; foreach ($p in $old.files.PSObject.Properties) { $owned[$p.Name]=$true }
    foreach ($name in $newFiles.Keys) {
      $target = Join-Path $install (RelativePath $name)
      if ([IO.File]::Exists($target) -and -not $owned.ContainsKey($name)) { throw "New app file collides with a personal file: $name" }
    }
  }
  PlainPath $menu $true
  $shell = New-Object -ComObject WScript.Shell
  $links = @{
    "$appName.lnk" = "$appName.exe"
    'Handbuch Deutsch.lnk' = 'Anleitung-Cyberpunk-C64-Command-DE.pdf'
    'Manual English.lnk' = 'Manual-Cyberpunk-C64-Command-EN.pdf'
    'Deinstallieren.lnk' = 'Uninstall.exe'
  }
  if ($DesktopShortcut -eq '1') {
    $shortcut = Join-Path $desktop "$appName.lnk"; PlainPath $shortcut $false
    if ([IO.File]::Exists($shortcut) -and $shell.CreateShortcut($shortcut).TargetPath -ne (Join-Path $install "$appName.exe")) {
      throw 'An unrelated desktop shortcut uses this name. Uncheck the desktop option. / Fremde Desktop-Verknuepfung: Desktop-Option abwaehlen.'
    }
  }
  $entries = @()
  foreach ($name in @($sources.Keys | Sort-Object) + $obsolete) { $entries += @{scope='app';name=$name;existed=$false;hash=''} }
  foreach ($name in $menuNames) { $entries += @{scope='menu';name=$name;existed=$false;hash=''} }
  if ($DesktopShortcut -eq '1') { PlainPath $desktop $true; $entries += @{scope='desktop';name="$appName.lnk";existed=$false;hash=''} }
  foreach ($entry in $entries) {
    $target = Target $entry; PlainPath $target $false
    if ([IO.File]::Exists($target)) {
      # Test ALL destination files before changing ANY app file.
      $handle = [IO.File]::Open($target,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None); $handle.Dispose()
      $entry.existed = $true; $entry.hash = Hash $target
    }
  }
  $journal = @{format=1;install=$install;state='preparing';entries=$entries;hadRegistry=$hadRegistry;registry=$savedRegistry}
  [IO.Directory]::CreateDirectory($backup) | Out-Null; SaveJournal
  for ($i=0; $i -lt $entries.Count; $i++) {
    if ($entries[$i].existed) {
      $copy = Join-Path $backup "$i.bak"; PlainPath $copy $false
      [IO.File]::Copy((Target $entries[$i]),$copy,$false)
      if ((Hash $copy) -ne $entries[$i].hash) { throw 'Backup verification failed' }
    }
  }
  AssertAppClosed
  $journal.state='applying'; SaveJournal
  foreach ($name in $sources.Keys) {
    $target = Join-Path $install (RelativePath $name); PlainPath $target $false
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    [IO.File]::Copy($sources[$name],$target,$true)
    if ((Hash $target) -ne (Hash $sources[$name])) { throw "Installed file verification failed: $name" }
  }
  foreach ($name in $obsolete) { $target=Join-Path $install (RelativePath $name); PlainPath $target $false; [IO.File]::Delete($target) }
  [IO.Directory]::CreateDirectory($menu) | Out-Null
  foreach ($entry in $entries | Where-Object { $_.scope -ne 'app' }) {
    $target = Target $entry; PlainPath $target $false
    $link = $shell.CreateShortcut($target)
    $link.TargetPath = Join-Path $install $links[$entry.name]; $link.WorkingDirectory = $install
    $link.IconLocation = "$(Join-Path $install "$appName.exe"),0"; $link.Save()
  }
  $key = $hive.CreateSubKey($regPath)
  try {
    $values = @{DisplayName="$appName $($manifest.version)";DisplayVersion=$manifest.version;Publisher=$appName;InstallLocation=$install;DisplayIcon=(Join-Path $install "$appName.exe");UninstallString=('"'+(Join-Path $install 'Uninstall.exe')+'"')}
    foreach ($name in $values.Keys) { $key.SetValue($name,$values[$name],[Microsoft.Win32.RegistryValueKind]::String) }
    foreach ($name in @('SafeUninstall','NoModify','NoRepair')) { $key.SetValue($name,1,[Microsoft.Win32.RegistryValueKind]::DWord) }
    if ($DesktopShortcut -eq '1') { $key.SetValue('DesktopShortcut',1,[Microsoft.Win32.RegistryValueKind]::DWord) }
  } finally { $key.Dispose() }
  $journal.state='committed'; SaveJournal
  # A cleanup failure is not an installation failure. Next run retries cleanup.
  try { CleanBackup } catch { Log "Installed successfully; backup cleanup pending: $($_.Exception.Message)" }
  Log 'COMPLETE / ABGESCHLOSSEN'; exit 0
} catch {
  $failure = $_
  Log "FAILED / FEHLER: $($failure.Exception.Message)"
  Log ([string]$failure.InvocationInfo.PositionMessage)
  if ($journal -and $journal.state -ne 'committed') {
    try { Recover; Log 'Previous files restored / Vorherige Dateien wiederhergestellt.' }
    catch { Log "RECOVERY REQUIRED. Keep $backup and rerun setup after closing the app. / Sicherung behalten und Setup erneut starten. $($_.Exception.Message)" }
  }
  exit 1
} finally { if ($null -ne $hive) { $hive.Dispose() } }
