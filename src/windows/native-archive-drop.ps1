$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$interop = @'
using System;
using System.IO;
using System.Runtime.InteropServices;

namespace C64DropProbe {
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem { }

    // Method order follows the native IFileOperation vtable. Only three
    // methods are called; preceding placeholders preserve their slots.
    [ComImport, Guid("947AAB5F-0A5C-4C13-B4D6-4BF7836FC9F8"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IFileOperation {
        void Advise();
        void Unadvise();
        void SetOperationFlags(uint flags);
        void SetProgressMessage();
        void SetProgressDialog();
        void SetProperties();
        void SetOwnerWindow();
        void ApplyPropertiesToItem();
        void ApplyPropertiesToItems();
        void RenameItem();
        void RenameItems();
        void MoveItem();
        void MoveItems();
        void CopyItem();
        void CopyItems([MarshalAs(UnmanagedType.IUnknown)] object items, IShellItem destination);
        void DeleteItem();
        void DeleteItems();
        void NewItem();
        void PerformOperations();
        void GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);
    }

    public static class ShellCopy {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        private static extern void SHCreateItemFromParsingName(
            [MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr bindContext,
            ref Guid iid, out IShellItem item);

        public static string CopyDrop(object dropData) {
            string folder = Path.Combine(Path.GetTempPath(), "C64-7zip-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            IShellItem destination = null;
            IFileOperation operation = null;
            try {
                Guid shellItemIid = new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE");
                SHCreateItemFromParsingName(folder, IntPtr.Zero, ref shellItemIid, out destination);
                Type operationType = Type.GetTypeFromCLSID(new Guid("3AD05575-8857-4850-9277-11B85BDB8E09"));
                operation = (IFileOperation)Activator.CreateInstance(operationType);
                operation.SetOperationFlags(0x0614); // FOF_NO_UI
                operation.CopyItems(dropData, destination);
                operation.PerformOperations();
                bool aborted;
                operation.GetAnyOperationsAborted(out aborted);
                if (aborted) throw new IOException("The Windows Shell aborted the copy.");
                return folder;
            } catch {
                try { Directory.Delete(folder, true); } catch { }
                throw;
            } finally {
                if (operation != null) Marshal.ReleaseComObject(operation);
                if (destination != null) Marshal.ReleaseComObject(destination);
            }
        }
    }
}
'@

Add-Type -TypeDefinition $interop -Language CSharp
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[System.Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Cyberpunk C64 Command - 7-Zip Drop: D64 HIER ablegen'
$form.Width = 470
$form.Height = 220
$form.StartPosition = 'CenterScreen'
$form.TopMost = $true
$form.AllowDrop = $true

$label = New-Object System.Windows.Forms.Label
$label.Text = 'D64, D71 oder D81 direkt aus dem 7-Zip-Fenster HIER ablegen. Den Upload-Status anschließend im Dateimanager prüfen.'
$label.Location = [System.Drawing.Point]::new(20, 25)
$label.Size = [System.Drawing.Size]::new(420, 105)
$label.Font = [System.Drawing.Font]::new('Segoe UI', 12)
$label.AllowDrop = $true
$form.Controls.Add($label)

function Send-Result($result) {
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject $result -Depth 5 -Compress))
    [Console]::Out.Flush()
}
$dragEnter = { param($sender, $e) $e.Effect = [System.Windows.Forms.DragDropEffects]::Copy }
$dragDrop = {
    param($sender, $e)
    $folder = $null
    $label.Text = 'Windows Shell is reading the disk image...'
    $form.Refresh()
    try {
        # The IDataObject is valid only inside DragDrop. Shell copy must finish here.
        $folder = [C64DropProbe.ShellCopy]::CopyDrop($e.Data)
        $files = @(Get-ChildItem -LiteralPath $folder -File -Recurse)
        if ($files.Count -lt 1 -or $files.Count -gt 4) { throw [System.IO.InvalidDataException]::new('Select one to four disk images.') }
        $payload = @()
        foreach ($file in $files) {
            if ($file.Extension -notmatch '^\.(d64|d71|d81)$' -or $file.Length -gt 1200000 -or $file.Length -eq 0) {
                throw [System.IO.InvalidDataException]::new('Select D64, D71 or D81 files smaller than 1.2 MB.')
            }
            $stream = [System.IO.File]::Open($file.FullName, 'Open', 'Read', 'ReadWrite,Delete')
            try {
                $bytes = New-Object byte[] ([int]$stream.Length)
                $read = 0
                while ($read -lt $bytes.Length) {
                    $part = $stream.Read($bytes, $read, $bytes.Length - $read)
                    if ($part -eq 0) { throw [System.IO.EndOfStreamException]::new() }
                    $read += $part
                }
                $payload += @{ name = $file.Name; data = [Convert]::ToBase64String($bytes) }
            } finally { $stream.Dispose() }
        }
        Send-Result @{ type = 'files'; files = @($payload) }
        $label.Text = "$($files.Count) Disk-Datei(en) kopiert und an Cyberpunk gesendet. Upload-Status im Dateimanager prüfen."
    } catch {
        Send-Result @{ type = 'error'; message = 'Windows could not copy this archive selection. Try one D64, D71 or D81 disk at a time.' }
        $label.Text = 'Kopieren fehlgeschlagen. Bitte eine einzelne D64 ausprobieren.'
    } finally {
        if ($folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue }
    }
}
foreach ($target in @($form, $label)) {
    $target.Add_DragEnter($dragEnter)
    $target.Add_DragDrop($dragDrop)
}
[void]$form.ShowDialog()
