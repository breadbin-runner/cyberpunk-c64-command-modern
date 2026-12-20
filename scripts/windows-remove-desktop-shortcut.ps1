$ErrorActionPreference='Stop'
try {
  $name='Cyberpunk C64 Command'
  $link=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) "$name.lnk"
  $target=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "Programs\$name\$name.exe"
  $current=$link
  while ($current) {
    try { $attributes=[IO.File]::GetAttributes($current) }
    catch [IO.FileNotFoundException] { if ($current -eq $link) { exit 0 }; throw }
    catch [IO.DirectoryNotFoundException] { if ($current -eq $link) { exit 0 }; throw }
    if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Redirected desktop shortcut path' }
    $current=[IO.Path]::GetDirectoryName($current)
  }
  $shell=New-Object -ComObject WScript.Shell
  # A personally replaced shortcut is no longer ours to remove.
  if ($shell.CreateShortcut($link).TargetPath -eq $target) { [IO.File]::Delete($link) }
  exit 0
} catch { Write-Output $_.Exception.Message; exit 1 }
