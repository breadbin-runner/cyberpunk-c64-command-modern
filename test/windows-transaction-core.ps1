# Executes the real helper functions against disposable files. Works on macOS
# PowerShell too; Windows registry/COM integration is covered by the native test.
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2
$scriptPath=Join-Path $PSScriptRoot '../scripts/windows-install-transaction.ps1'
$tokens=$null; $parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($scriptPath,[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) { throw ($parseErrors | Out-String) }
foreach ($fn in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)) {
  Invoke-Expression $fn.Extent.Text
}
function Check($condition,$message) { if (-not $condition) { throw $message } }
function Reject($action,$message) { $rejected=$false;try { & $action } catch {$rejected=$true}; Check $rejected $message }
$base=[IO.Path]::GetTempPath(); if ($base.StartsWith('/var/')) { $base='/private'+$base }
$root=Join-Path $base ('c64-transaction-'+[guid]::NewGuid())
[IO.Directory]::CreateDirectory($root) | Out-Null
$install=Join-Path $root 'app';$backup="$install.update-backup";$menu=Join-Path $root 'menu';$desktop=Join-Path $root 'desktop'
$appName='Cyberpunk C64 Command';$manifestName='.c64-install.json';$menuNames=@("$appName.lnk");$registryNames=@('DisplayVersion');$log=Join-Path $root 'test.log'
$script:registryRestored=$false
function RestoreRegistry { $script:registryRestored=$true }
try {
  foreach ($pair in @(@('3.12.10','3.12.9'),@('3.12.2','3.12.2-beta.10'),@('3.12.2-beta.10','3.12.2-beta.2'),@('3.13.0-beta.1','3.12.2'))) {
    Check ((CompareVersion $pair[0] $pair[1]) -eq 1) 'Version precedence failed'
    Check ((CompareVersion $pair[1] $pair[0]) -eq -1) 'Reverse version precedence failed'
  }
  Check ((CompareVersion '3.12.2-beta.0' '3.12.2-beta.0') -eq 0) 'Equal beta version failed'
  foreach ($bad in @('../outside','resources/../../notes','/absolute','a//b','a\b','CON.txt','a.','foo:bar','x/*','')) {
    Reject { RelativePath $bad } "Unsafe path accepted: $bad"
  }
  [IO.Directory]::CreateDirectory($install) | Out-Null
  $original=Join-Path $install 'original.bin';$added=Join-Path $install 'new.bin';$personal=Join-Path $install 'personal.sid'
  [IO.File]::WriteAllText($original,'original');[IO.File]::WriteAllText($personal,'personal')
  [IO.Directory]::CreateDirectory($backup) | Out-Null
  $journal=@{format=1;install=$install;state='preparing';hadRegistry=$false;registry=@();entries=@(
    @{scope='app';name='original.bin';existed=$true;hash=(Hash $original)},
    @{scope='app';name='new.bin';existed=$false;hash=''}
  )}
  SaveJournal
  [IO.File]::Copy($original,(Join-Path $backup '0.bak'))
  $journal.state='applying';SaveJournal
  # Simulate interruption after an overwrite and addition, then load the
  # actual persisted journal as the next setup invocation does.
  [IO.File]::WriteAllText($original,'interrupted new version');[IO.File]::WriteAllText($added,'new')
  $journal=Get-Content -LiteralPath (Join-Path $backup 'journal.json') -Raw | ConvertFrom-Json
  Recover
  Check ([IO.File]::ReadAllText($original) -eq 'original') 'Original file not recovered'
  Check (-not [IO.File]::Exists($added)) 'New file not rolled back'
  Check ([IO.File]::ReadAllText($personal) -eq 'personal') 'Personal data changed'
  Check $script:registryRestored 'Registry recovery was not called'
  Check (-not [IO.Directory]::Exists($backup)) 'Backup not cleaned'
  # Incomplete preparation must never modify the installed files.
  [IO.Directory]::CreateDirectory($backup) | Out-Null
  $journal.state='preparing';SaveJournal;Recover
  Check ([IO.File]::ReadAllText($original) -eq 'original') 'Preparation touched installed files'
  # Corrupt backups must stop before deleting or overwriting destinations.
  [IO.Directory]::CreateDirectory($backup) | Out-Null
  [IO.File]::WriteAllText((Join-Path $backup '0.bak'),'damaged')
  $journal.state='applying';SaveJournal
  Reject { Recover } 'Damaged recovery backup accepted'
  Check ([IO.File]::ReadAllText($original) -eq 'original') 'Damaged recovery changed files'
  # Parent redirects must be rejected, including a dangling redirect.
  $link=Join-Path $root 'redirect'
  New-Item -ItemType SymbolicLink -Path $link -Target $install | Out-Null
  Reject { PlainPath (Join-Path $link 'original.bin') $false } 'Redirected parent accepted'
  $dangling=Join-Path $root 'dangling'
  New-Item -ItemType SymbolicLink -Path $dangling -Target (Join-Path $root 'missing') | Out-Null
  Reject { PlainPath $dangling $false } 'Dangling redirect accepted'
  Write-Output 'PASS: real version comparison, path validation, durable journal, interrupted overwrite/addition rollback, personal-file preservation, preparation abort, corrupt-backup rejection, parent/dangling symlink rejection.'
} finally {
  # Test-owned directory only, created uniquely above.
  Remove-Item -LiteralPath $root -Recurse -Force
}
