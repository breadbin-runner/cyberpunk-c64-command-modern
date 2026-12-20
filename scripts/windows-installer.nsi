Unicode True
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"

!ifndef APP_DIR
  !error "APP_DIR is required"
!endif
!ifndef OUTPUT_FILE
  !error "OUTPUT_FILE is required"
!endif
!ifndef APP_ICON
  !error "APP_ICON is required"
!endif
!ifndef UNINSTALL_FILE_LIST
  !error "Generate UNINSTALL_FILE_LIST from APP_DIR before compiling"
!endif
!ifndef APP_VERSION
  !error "APP_VERSION is required"
!endif
!ifndef APP_FILE_VERSION
  !error "APP_FILE_VERSION is required"
!endif

!ifndef INSTALLER_REVISION
  !error "INSTALLER_REVISION is required"
!endif

!define APP_NAME "Cyberpunk C64 Command"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CyberpunkC64Command"
Var UninstallFailed
Var InstallStep
Var InstallLog
Var FailureDetail
Var DesktopCheckbox
Var DesktopChoice
Var OptionsDialog
Var MutexHandle
Var HelperOutput
Var HelperResult

; Existing junctions/symlinks must not redirect writes or deletes to user data.
; Expected attributes: 16 for a directory, 0 for a regular file; missing is OK.
!macro RequirePlainPath TARGET EXPECTED FAILURE
  System::Call 'kernel32::GetFileAttributesW(w "${TARGET}") i .r8 ?e'
  Pop $9
  ${If} $8 == -1
    ; Only FILE_NOT_FOUND/PATH_NOT_FOUND mean an absent path.
    ${If} $9 != 2
    ${AndIf} $9 != 3
      StrCpy $FailureDetail "Cannot read path: ${TARGET} (Windows error $9)"
      Goto ${FAILURE}
    ${EndIf}
  ${Else}
    IntOp $9 $8 & 0x410
    ${If} $9 != ${EXPECTED}
      StrCpy $FailureDetail "Unexpected file type or redirected path: ${TARGET} (attributes $8)"
      Goto ${FAILURE}
    ${EndIf}
  ${EndIf}
!macroend

!macro DeleteOwnedFile TARGET
  ClearErrors
  Delete "${TARGET}"
  ${If} ${Errors}
    StrCpy $UninstallFailed 1
  ${EndIf}
!macroend

!include "${UNINSTALL_FILE_LIST}"

Name "${APP_NAME} ${APP_VERSION} (Installer r${INSTALLER_REVISION})"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
AllowSkipFiles off
CRCCheck force
ShowInstDetails show
Icon "${APP_ICON}"
UninstallIcon "${APP_ICON}"
VIProductVersion "${APP_FILE_VERSION}"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "FileDescription" "${APP_NAME} installer r${INSTALLER_REVISION}"
VIAddVersionKey "LegalCopyright" "Cyberpunk C64 Command contributors"

!include "windows-modern/pages.nsh"

Function .onInit
  SetShellVarContext current
  SetRegView 32
  StrCpy $InstallLog "$TEMP\Cyberpunk-C64-Command-Setup-${APP_VERSION}.log"
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_NAME}"
  StrCmp "$LOCALAPPDATA" "" install_no_localappdata
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\CyberpunkC64CommandInstaller") p .r0 ?e'
  Pop $1
  StrCpy $MutexHandle $0
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_OK|MB_ICONSTOP "Ein anderes Setup ist aktiv. / Another setup is running." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  StrCpy $DesktopChoice 0
  IfFileExists "$DESKTOP\${APP_NAME}.lnk" 0 +2
    StrCpy $DesktopChoice 1
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/DESKTOP=" $1
  IfErrors desktop_option_done
  ${If} $1 != 0
  ${AndIf} $1 != 1
    SetErrorLevel 2
    Abort
  ${EndIf}
  StrCpy $DesktopChoice $1
desktop_option_done:
  ; A missing optional /DESKTOP argument is not an installation failure.
  ClearErrors
  Return
install_no_localappdata:
  SetErrorLevel 2
  Abort
FunctionEnd

Function InstallOptions
  ReadRegStr $InstalledVersion HKCU "${UNINSTALL_KEY}" "DisplayVersion"
  ${If} $InstalledVersion == ""
    StrCpy $ProgressTitle "$(Installing)"
    StrCpy $DoneTitle "$(Ready)"
    !insertmacro ModernPage "${APP_NAME}" "$(ActionInstall)"
    !insertmacro Label 0 25 "$(Intro)" "F3F6FB" $BodyFont
  ${ElseIf} $InstalledVersion == "${APP_VERSION}"
    StrCpy $ProgressTitle "$(Repairing)"
    StrCpy $DoneTitle "$(Repaired)"
    !insertmacro ModernPage "$(RepairTitle)" "$(ActionRepair)"
    !insertmacro Label 0 25 "$(RepairBody)" "F3F6FB" $BodyFont
  ${Else}
    StrCpy $ProgressTitle "$(Updating)"
    StrCpy $DoneTitle "$(Updated)"
    !insertmacro ModernPage "$(UpdateTitle)" "$(ActionUpdate)"
    !insertmacro Label 0 25 "$(UpdateBody)" "F3F6FB" $BodyFont
  ${EndIf}
  !insertmacro Label 27 11 "$(Target)" "51E5EB" $CaptionFont
  !insertmacro Label 38 12 "$INSTDIR" "B4C3D6" $HintFont
  ${NSD_AddStyle} $0 0x808C ; SS_PATHELLIPSIS | SS_NOPREFIX
  ${NSD_CreateCheckbox} 0 55% 100% 14% "$(DesktopOption)"
  Pop $DesktopCheckbox
  SendMessage $DesktopCheckbox ${WM_SETFONT} $BodyFont 0
  ${If} $SystemContrast == 0
    System::Call 'uxtheme::SetWindowTheme(p $DesktopCheckbox,w "",w "")'
    SetCtlColors $DesktopCheckbox "F3F6FB" "071221"
  ${EndIf}
  ${NSD_SetState} $DesktopCheckbox $DesktopChoice
  IfFileExists "$DESKTOP\${APP_NAME}.lnk" 0 no_shortcut_hint
    !insertmacro Label 69 11 "$(KeepDesktop)" "B4C3D6" $HintFont
no_shortcut_hint:
  !insertmacro Label 82 18 "$(CloseFirst)" "B4C3D6" $HintFont
  nsDialogs::Show
FunctionEnd


Function InstallOptionsLeave
  ${NSD_GetState} $DesktopCheckbox $DesktopChoice
FunctionEnd

Function un.onInit
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\CyberpunkC64CommandInstaller") p .r0 ?e'
  Pop $1
  StrCpy $MutexHandle $0
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_OK|MB_ICONSTOP "Another setup is running." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  SetShellVarContext current
  SetRegView 32
  StrCpy $0 "$LOCALAPPDATA\Programs\${APP_NAME}"
  GetFullPathName $1 "$INSTDIR"
  StrCmp $0 $1 0 uninstall_unrecognized
  ReadRegStr $2 HKCU "${UNINSTALL_KEY}" "InstallLocation"
  GetFullPathName $2 "$2"
  StrCmp $0 $2 0 uninstall_unrecognized
  ReadRegDWORD $2 HKCU "${UNINSTALL_KEY}" "SafeUninstall"
  StrCmp $2 1 0 uninstall_unrecognized
  IfFileExists "$INSTDIR.update-backup\journal.json" 0 +4
    MessageBox MB_OK|MB_ICONSTOP "Bitte zuerst das Setup erneut starten, um die Aktualisierung abzuschließen. / Rerun setup before uninstalling to finish recovery." /SD IDOK
    SetErrorLevel 2
    Abort
  !insertmacro RequirePlainPath "$LOCALAPPDATA" 16 uninstall_unrecognized
  !insertmacro RequirePlainPath "$LOCALAPPDATA\Programs" 16 uninstall_unrecognized
  !insertmacro ValidatePackagePaths uninstall_unrecognized
  !insertmacro RequirePlainPath "$SMPROGRAMS\${APP_NAME}" 16 uninstall_unrecognized
  Return
uninstall_unrecognized:
  MessageBox MB_OK|MB_ICONSTOP "Uninstall stopped: this is not the registered app folder, or an app path has been redirected. No files have been deleted." /SD IDOK
  SetErrorLevel 2
  Abort
FunctionEnd

Function WriteInstallLog
  Exch $R0
  Push $R1
  ClearErrors
  FileOpen $R1 "$InstallLog" a
  IfErrors log_write_done
  FileWriteUTF16LE $R1 "$R0$\r$\n"
  FileClose $R1
log_write_done:
  Pop $R1
  Pop $R0
  ; Diagnostic I/O must not leak its status into installation checks.
  ClearErrors
FunctionEnd

Section "Install"
  ; Each operation gets its own error flag. ReadRegStr/GetOptions and plugins
  ; may leave the flag set even when no installation operation has failed.
  ClearErrors
  FileOpen $0 "$InstallLog" w
  IfErrors setup_log_ready
  FileWriteUTF16LE /BOM $0 "SETUP ${APP_VERSION} / Installer r${INSTALLER_REVISION}$\r$\n"
  FileClose $0
setup_log_ready:
  StrCpy $InstallStep "INITIALIZE_TEMP"
  StrCpy $FailureDetail "Temporärer Setup-Ordner konnte nicht erstellt werden. / Cannot initialize temporary setup folder."
  Push $InstallStep
  Call WriteInstallLog
  ClearErrors
  InitPluginsDir
  IfErrors install_failed

  StrCpy $InstallStep "EXTRACT_PAYLOAD"
  StrCpy $FailureDetail "Programmdateien konnten nicht entpackt werden. / Cannot extract application files."
  Push $InstallStep
  Call WriteInstallLog
  ClearErrors
  SetOutPath "$PLUGINSDIR\payload"
  IfErrors install_failed
  ClearErrors
  File /r "${APP_DIR}\*.*"
  IfErrors install_failed
  ClearErrors
  File /oname=.c64-install.json "${INSTALL_MANIFEST}"
  File /oname=legacy-3.12.1.json "${LEGACY_MANIFEST}"
  IfErrors install_failed

  StrCpy $InstallStep "CREATE_UNINSTALLER"
  StrCpy $FailureDetail "Deinstallationsprogramm konnte nicht erstellt werden. / Cannot create uninstaller."
  Push $InstallStep
  Call WriteInstallLog
  ClearErrors
  WriteUninstaller "$PLUGINSDIR\payload\Uninstall.exe"
  IfErrors install_failed

  StrCpy $InstallStep "EXTRACT_HELPER"
  StrCpy $FailureDetail "Installationsskript konnte nicht entpackt werden. / Cannot extract installation helper."
  Push $InstallStep
  Call WriteInstallLog
  ClearErrors
  SetOutPath "$PLUGINSDIR"
  IfErrors install_failed
  ClearErrors
  File /oname=install-transaction.ps1 "${TRANSACTION_SCRIPT}"
  IfErrors install_failed

  StrCpy $InstallStep "INSTALL_OR_RESTORE"
  Push $InstallStep
  Call WriteInstallLog
  DetailPrint "$(VerifyFiles)"
  ; Capture stderr too, including parse/start errors before the helper's try.
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-transaction.ps1" -Stage "$PLUGINSDIR\payload" -DesktopShortcut $DesktopChoice -LogPath "$InstallLog"'
  Pop $HelperResult
  Pop $HelperOutput
  DetailPrint "$HelperOutput"
  Push "HELPER EXIT: $HelperResult$\r$\n$HelperOutput"
  Call WriteInstallLog
  StrCmp $HelperResult "0" install_done
  StrCpy $FailureDetail "$HelperOutput"
  ${If} $HelperResult == "error"
    StrCpy $FailureDetail "Windows PowerShell konnte nicht gestartet werden. / Cannot start Windows PowerShell."
  ${ElseIf} $HelperResult == "timeout"
    StrCpy $FailureDetail "Zeitüberschreitung beim Installationsskript. / Installation helper timed out."
  ${ElseIf} $FailureDetail == ""
    StrCpy $FailureDetail "Installationsskript beendet mit Code $HelperResult. / Helper exited with code $HelperResult."
  ${EndIf}
install_failed:
  Push "FAILED: $InstallStep$\r$\n$FailureDetail"
  Call WriteInstallLog
  MessageBox MB_OK|MB_ICONSTOP "Installation nicht abgeschlossen. / Installation did not complete.$\r$\n$\r$\nSchritt / Step: $InstallStep$\r$\n$FailureDetail$\r$\n$\r$\nDetails: $InstallLog$\r$\n$\r$\nVorhandene Sicherung behalten. Wiederherstellung wird beim nächsten Setup-Start erneut versucht. / Keep any existing backup; recovery is retried on the next setup run." /SD IDOK
  SetErrorLevel 1
  Abort
install_done:
  Push "SETUP COMPLETE ${APP_VERSION}"
  Call WriteInstallLog
  SetErrorLevel 0
SectionEnd

Section "Uninstall"
  !insertmacro ValidatePackagePaths uninstall_failed
  SetOutPath "$TEMP"
  StrCpy $UninstallFailed 0
  !insertmacro UninstallPackage
  StrCmp $UninstallFailed 0 0 uninstall_failed
  !insertmacro DeleteOwnedFile "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  !insertmacro DeleteOwnedFile "$SMPROGRAMS\${APP_NAME}\Handbuch Deutsch.lnk"
  !insertmacro DeleteOwnedFile "$SMPROGRAMS\${APP_NAME}\Manual English.lnk"
  !insertmacro DeleteOwnedFile "$SMPROGRAMS\${APP_NAME}\Deinstallieren.lnk"
  StrCmp $UninstallFailed 0 0 uninstall_failed
  ReadRegDWORD $0 HKCU "${UNINSTALL_KEY}" "DesktopShortcut"
  ${If} $0 == 1
    !insertmacro RequirePlainPath "$DESKTOP\${APP_NAME}.lnk" 0 uninstall_failed
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=remove-desktop-shortcut.ps1 "${DESKTOP_REMOVE_SCRIPT}"
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\remove-desktop-shortcut.ps1"'
    Pop $0
    StrCmp $0 "0" +2
      Goto uninstall_failed
    SetOutPath "$TEMP"
  ${EndIf}
  StrCmp $UninstallFailed 0 0 uninstall_failed
  !insertmacro DeleteOwnedFile "$INSTDIR\.c64-install.json"
  StrCmp $UninstallFailed 0 0 uninstall_failed
  !insertmacro DeleteOwnedFile "$INSTDIR\Uninstall.exe"
  StrCmp $UninstallFailed 0 0 uninstall_failed
  ; Remaining user files deliberately keep their directories in place.
  RMDir "$SMPROGRAMS\${APP_NAME}"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  SetErrorLevel 0
  Goto uninstall_done
uninstall_failed:
  MessageBox MB_OK|MB_ICONSTOP "Some app files could not be removed. Close Cyberpunk C64 Command and retry the uninstall. The uninstaller and its registration have been kept. Personal files are not removed." /SD IDOK
  SetErrorLevel 1
  Abort
uninstall_done:
SectionEnd
