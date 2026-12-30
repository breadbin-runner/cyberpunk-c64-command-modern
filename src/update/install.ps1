# Keeps the C64 loading screen up while the setup replaces the closed app, then starts the app again.
# Windows PowerShell 5.1. The setup restores the previous files by itself if anything goes wrong.
$ErrorActionPreference='Stop'
$job=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'install.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$name=[IO.Path]::GetFileNameWithoutExtension($job.exe)
function Note([string]$text) { try { Add-Content -LiteralPath (Join-Path $PSScriptRoot 'install.log') -Value ('{0:T} {1}' -f [DateTime]::Now,$text) } catch {} }
Note 'waiting for the app to close'
$script:phase='wait'; $script:ticks=0; $script:process=$null; $form=$null
function Step {
  $script:ticks++
  switch ($script:phase) {
    'wait' {
      if (-not (Get-Process -Name $name -ErrorAction SilentlyContinue)) {
        Note 'setup started'
        try { $script:process=Start-Process -FilePath $job.setup -ArgumentList '/S' -PassThru } catch { Note $_ }
        $script:phase='install'
      } elseif ($script:ticks -gt 400) { $script:phase='done' } # The app never closed. Nothing has changed.
    }
    'install' {
      if (-not $script:process -or $script:process.HasExited) {
        if ($script:process) { Note "setup finished with code $($script:process.ExitCode)" }
        $script:process=Start-Process -FilePath $job.exe -PassThru
        $script:phase='start'; $script:ticks=0
      }
    }
    'start' {
      $script:process.Refresh()
      if ($script:process.HasExited -or $script:process.MainWindowHandle -ne 0 -or $script:ticks -gt 90) { $script:phase='done' }
    }
  }
}
try {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $image=[Drawing.Image]::FromStream([IO.MemoryStream]::new([IO.File]::ReadAllBytes($job.picture)))
  # Electron counts in scaled pixels. PowerShell may see real ones.
  $zoom=[Windows.Forms.Screen]::PrimaryScreen.Bounds.Width/$job.screenWidth
  $form=New-Object Windows.Forms.Form
  $form.Text='Cyberpunk C64 Command'; $form.Icon=[Drawing.Icon]::ExtractAssociatedIcon($job.exe); $form.FormBorderStyle='None'; $form.StartPosition='Manual'; $form.AutoScaleMode='None'
  $form.Bounds=New-Object Drawing.Rectangle ([int]($job.x*$zoom)),([int]($job.y*$zoom)),([int]($job.width*$zoom)),([int]($job.height*$zoom))
  [Windows.Forms.Control].GetProperty('DoubleBuffered',[Reflection.BindingFlags]'NonPublic,Instance').SetValue($form,$true,$null)
  $brushes=@('000000','ffffff','813338','75cec8','8e3c97','56ac4d','2e2c9b','edf171','8e5029','553800','c46c71','4a4a4a','7b7b7b','a9ff9f','706deb','b2b2b2') |
    ForEach-Object { New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml("#$_")) }
  $random=New-Object Random
  $form.add_Paint({
    param($from,$event)
    $g=$event.Graphics; $g.ScaleTransform($form.ClientSize.Width/$job.width,$form.ClientSize.Height/$job.height)
    $g.DrawImage($image,0,0,$job.width,$job.height)
    if ($job.still) { return }
    $g.SetClip((New-Object Drawing.Rectangle 0,0,704,488)); $g.ExcludeClip((New-Object Drawing.Rectangle 32,44,640,400))
    for ($top=0; $top -lt 488; $top+=$size) {
      $size=$random.Next(4,22); $g.FillRectangle($brushes[$random.Next($brushes.Count)],0,$top,704,$size)
    }
  })
  $timer=New-Object Windows.Forms.Timer; $timer.Interval=340 # At most three changes a second, easy on sensitive eyes.
  $timer.add_Tick({
    try { Step } catch { Note $_; $script:phase='done' }
    if ($script:phase -eq 'done') { $timer.Stop(); $form.Close() } else { $form.Invalidate() }
  })
  $timer.Start()
  Note 'loading screen is up'
  [void]$form.ShowDialog()
} catch { Note $_ }
# Without a window, or if someone closed it, the work still gets finished.
while ($script:phase -ne 'done') { Step; Start-Sleep -Milliseconds 340 }
