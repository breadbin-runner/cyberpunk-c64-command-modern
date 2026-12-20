# File-system portion of the real installer. No registry, COM or Windows shell.
# Arguments must point to separate directories produced by 7-Zip extraction.
param([Parameter(Mandatory=$true)][string]$Previous,[Parameter(Mandatory=$true)][string]$Current)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2
# PowerShell on Unix hides dotfiles. Windows treats the ownership manifest as an ordinary file.
if ([Environment]::OSVersion.Platform -ne 'Win32NT'){
  $PSDefaultParameterValues['Get-Item:Force']=$true
  $PSDefaultParameterValues['Get-Content:Force']=$true
}
$helper=Join-Path $PSScriptRoot '../scripts/windows-install-transaction.ps1'
$script=[IO.File]::ReadAllText($helper)
$expected=(Get-FileHash -LiteralPath $helper).Hash
foreach($dir in @($Previous,$Current)){
  $inside=Join-Path $dir '$PLUGINSDIR/install-transaction.ps1'
  if((Get-FileHash -LiteralPath $inside).Hash -ne $expected){throw 'Different installer transaction code'}
}
# Only load the trusted source in this checkout, never code from a package.
$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($helper,[ref]$null,[ref]$errors)
if($errors){throw $errors[0]}
foreach ($fn in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)) {
  Invoke-Expression $fn.Extent.Text
}
function Section([string]$first,[string]$after){
  $start=$script.IndexOf($first,[StringComparison]::Ordinal)
  $end=$script.IndexOf($after,$start,[StringComparison]::Ordinal)
  if($start -lt 0 -or $end -le $start){throw 'Helper section unavailable'}
  return [ScriptBlock]::Create($script.Substring($start,$end-$start))
}
$inspect=Section '  $operation = ' '  PlainPath $menu $true'
$apply=Section '  $entries = @()' '  [IO.Directory]::CreateDirectory($menu)'
function AssertAppClosed {} # No OS processes are launched in this test.
$appName='Cyberpunk C64 Command'
$manifestName='.c64-install.json'
$menuNames=@()
$DesktopShortcut='0'
$base=[IO.Path]::GetTempPath()
if($base.StartsWith('/var/')){$base='/private'+$base}
$root=Join-Path $base ('c64-files-'+[guid]::NewGuid())
[IO.Directory]::CreateDirectory($root) | Out-Null
$log=Join-Path $root 'run.log'
function ApplyFiles([string]$dir,[string]$label,[bool]$lan){
  $Stage=Join-Path $dir '$PLUGINSDIR/payload'
  $backup="$install.update-backup"
  $hadRegistry=$registered=Test-Path -LiteralPath (Join-Path $install $manifestName)
  $savedRegistry=@()
  $oldVersion=if($registered){(ReadManifest (Join-Path $install $manifestName)).version}else{''}
  $manifest=ReadManifest (Join-Path $Stage $manifestName)
  if($registered -and (CompareVersion $oldVersion $manifest.version) -ne 0){throw 'Expected same beta version'}
  . $inspect
  . $apply
  $journal.state='committed'
  SaveJournal
  CleanBackup
  if(Test-Path -LiteralPath $backup){throw 'Stale backup'}
  $inventory=ReadManifest (Join-Path $install $manifestName)
  foreach ($p in $inventory.files.PSObject.Properties) {
    if((Hash (Join-Path $install (RelativePath $p.Name))) -ne $p.Value){throw 'Installed hash mismatch'}
  }
  if((Test-Path -LiteralPath (Join-Path $install 'resources/c64-windows-lan.exe')) -ne $lan){throw 'Wrong helper state'}
  Write-Output "PASS $label $($newFiles.Count) payload hashes"
}
try{
  $install=Join-Path $root 'fresh/app'
  [IO.Directory]::CreateDirectory((Join-Path $root 'fresh')) | Out-Null
  ApplyFiles $Current 'clean r12' $true
  $install=Join-Path $root 'update/app'
  [IO.Directory]::CreateDirectory((Join-Path $root 'update')) | Out-Null
  $wasLan=Test-Path -LiteralPath (Join-Path $Previous '$PLUGINSDIR/payload/resources/c64-windows-lan.exe')
  ApplyFiles $Previous 'baseline' $wasLan
  $profile=Join-Path $root 'update/roaming'
  [IO.Directory]::CreateDirectory($profile) | Out-Null
  $fixtures=@{}
  foreach($name in @('modern-ultimate-identities.json','modern-radio-restore.json','language.json')){
    $fixtures[(Join-Path $profile $name)]='{"test":"'+[guid]::NewGuid()+'"}'
  }
  $fixtures[(Join-Path $install 'resources/personal.txt')]='private test fixture'
  foreach($path in $fixtures.Keys){[IO.File]::WriteAllText($path,$fixtures[$path])}
  ApplyFiles $Current 'upgrade to r12' $true
  foreach($path in $fixtures.Keys){if([IO.File]::ReadAllText($path) -ne $fixtures[$path]){throw 'Changed fixture'}}
  ApplyFiles $Previous 'rollback from r12' $wasLan
  foreach($path in $fixtures.Keys){if([IO.File]::ReadAllText($path) -ne $fixtures[$path]){throw 'Changed rollback fixture'}}
  Write-Output 'PASS preserved settings, paired-device, radio and user-file fixtures'
}finally{
  [IO.Directory]::Delete($root,$true)
}
