; The shell contains the artwork, title, version, actions and a child page.
; All decisions about files and ownership remain in the transaction helper.
ChangeUI IDD_INST "${MODERN_UI}"
ChangeUI IDD_INSTFILES "${MODERN_UI}"
ManifestDPIAware true
XPStyle on
SetFont "Segoe UI" 9
BrandingText " "
Caption "${APP_NAME} Modern"
UninstallCaption "${APP_NAME} Modern"
ShowUninstDetails show
AutoCloseWindow true
LoadLanguageFile "${NSISDIR}\Contrib\Language files\German.nlf"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\English.nlf"

Page custom InstallOptions InstallOptionsLeave
Page instfiles "" ModernProgress
Page custom ModernDone
UninstPage custom un.ModernConfirm
UninstPage instfiles "" un.ModernProgress
UninstPage custom un.ModernDone

!macro TextPair NAME DE EN
  LangString ${NAME} ${LANG_GERMAN} "${DE}"
  LangString ${NAME} ${LANG_ENGLISH} "${EN}"
!macroend
!insertmacro TextPair ActionInstall "Installieren" "Install"
!insertmacro TextPair ActionUpdate "Aktualisieren" "Update"
!insertmacro TextPair ActionRepair "Reparieren" "Repair"
!insertmacro TextPair ActionRemove "Deinstallieren" "Uninstall"
!insertmacro TextPair ActionDone "Fertig" "Finish"
!insertmacro TextPair Intro "Die App wird für dein Windows-Konto installiert. Du findest sie anschließend im Startmenü." "The app will be installed for your Windows account. Open it from the Start menu after installation."
!insertmacro TextPair RepairTitle "Installation reparieren" "Repair installation"
!insertmacro TextPair RepairBody "Diese Version ist schon installiert. Die Reparatur ersetzt die Programmdateien." "This version is already installed. Repair replaces the program files."
!insertmacro TextPair UpdateTitle "App aktualisieren" "Update the app"
!insertmacro TextPair UpdateBody "Installiert ist Version $InstalledVersion. Ein Wechsel zu einer älteren Version ist gesperrt." "Version $InstalledVersion is installed. Downgrades are blocked."
!insertmacro TextPair Target "Zielordner" "Install folder"
!insertmacro TextPair DesktopOption "Desktop-Verknüpfung erstellen" "Create a desktop shortcut"
!insertmacro TextPair KeepDesktop "Bestehende Verknüpfungen bleiben erhalten." "Existing shortcuts will be kept."
!insertmacro TextPair CloseFirst "Beende laufende Übertragungen und schließe die App." "Finish any transfers and close the app."
!insertmacro TextPair Installing "Installation läuft" "Installing the app"
!insertmacro TextPair Repairing "Reparatur läuft" "Repairing the app"
!insertmacro TextPair Updating "Aktualisierung läuft" "Updating the app"
!insertmacro TextPair VerifyFiles "Dateien prüfen, sichern und installieren" "Verifying, backing up and installing files"
!insertmacro TextPair Ready "Installation fertig" "Installation complete"
!insertmacro TextPair Repaired "Reparatur abgeschlossen" "Repair complete"
!insertmacro TextPair Updated "App aktualisiert" "Update complete"
!insertmacro TextPair StartApp "Öffne Cyberpunk C64 Command über das Windows-Startmenü. Dort findest du auch die Handbücher." "Open Cyberpunk C64 Command from the Windows Start menu. You can also find the manuals there."
!insertmacro TextPair OfflineTip "Disk-Werkstatt" "Disk workshop"
!insertmacro TextPair OfflineText "Im Verzeichnis-Designer kannst du Disketten auch ohne verbundenen Ultimate gestalten." "You can design disk directories even without a connected Ultimate."
!insertmacro TextPair RemoveTitle "App deinstallieren?" "Uninstall the app?"
!insertmacro TextPair RemoveBody "Die Deinstallation entfernt die Programmdateien und die zugehörigen Verknüpfungen. Eigene Dateien im Programmordner bleiben erhalten." "Uninstalling removes the program files and the app’s shortcuts. Your own files in the app folder are kept."
!insertmacro TextPair Removing "Deinstallation läuft" "Uninstalling the app"
!insertmacro TextPair Removed "App deinstalliert" "Uninstall complete"
!insertmacro TextPair RemovedBody "Cyberpunk C64 Command wurde von diesem Windows-Konto entfernt." "Cyberpunk C64 Command has been removed from this Windows account."
!insertmacro TextPair NoPage "Die Setup-Seite konnte nicht geladen werden. Das Setup wird beendet." "The setup page could not be loaded. Setup will close."

Var ArtHandle
Var SystemContrast
Var Heading
Var BodyFont
Var HintFont
Var CaptionFont
Var TitleFont
Var Advance
Var InstalledVersion
Var ProgressTitle
Var DoneTitle

!macro ModernColors HWND COLOR
  ${If} $SystemContrast == 0
    SetCtlColors ${HWND} "${COLOR}" "071221"
  ${EndIf}
!macroend

!macro Label TOP HEIGHT CONTENT COLOR FONT
  ${NSD_CreateLabel} 0 ${TOP}% 100% ${HEIGHT}% "${CONTENT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} ${FONT} 0
  !insertmacro ModernColors $0 "${COLOR}"
!macroend

!macro ModernPage TITLE ACTION
  nsDialogs::Create 1018
  Pop $OptionsDialog
  ${If} $OptionsDialog == error
    ; Never skip the consent step if Windows cannot create the page.
    MessageBox MB_OK|MB_ICONSTOP "$(NoPage)"
    SetErrorLevel 2
    Quit
  ${EndIf}
  !insertmacro ModernColors $OptionsDialog "F3F6FB"
  SendMessage $Heading ${WM_SETTEXT} 0 "STR:${TITLE}"
  SendMessage $Advance ${WM_SETTEXT} 0 "STR:${ACTION}"
!macroend

!macro Shell PREFIX CALLBACK PROGRESS COMPLETE
Function ${CALLBACK}.onGUIInit
  GetDlgItem $Advance $HWNDPARENT 1
  GetDlgItem $Heading $HWNDPARENT 1202
  GetDlgItem $1 $HWNDPARENT 1201
  CreateFont $TitleFont "Segoe UI" 18 700
  CreateFont $BodyFont "Segoe UI" 10 400
  CreateFont $HintFont "Segoe UI" 9 400
  CreateFont $CaptionFont "Segoe UI" 9 600
  SendMessage $Heading ${WM_SETFONT} $TitleFont 0
  SendMessage $1 ${WM_SETFONT} $CaptionFont 0
  SendMessage $1 ${WM_SETTEXT} 0 "STR:COMMUNITY    /    ${MODERN_VERSION}    /    WINDOWS x64"
  SendMessage $Advance ${WM_SETFONT} $CaptionFont 0

  ; NSIS uses its x86 Unicode stub even for an x64 app. HIGHCONTRASTW is 12 bytes.
  StrCpy $SystemContrast 1
  System::Call '*(i 12,i 0,p 0)p.r2'
  System::Call 'user32::SystemParametersInfoW(i 66,i 12,p r2,i 0)i.r3'
  ${If} $3 != 0
    System::Call '*$2(i,i.r3)'
    IntOp $SystemContrast $3 & 1
  ${EndIf}
  System::Free $2
  ${If} $SystemContrast == 0
    SetCtlColors $HWNDPARENT "F3F6FB" "071221"
    SetCtlColors $1 "51E5EB" "071221"
    SetCtlColors $Heading "F3F6FB" "071221"
    GetDlgItem $0 $HWNDPARENT 1203
    SetCtlColors $0 "354C65" "354C65"
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT,i 20,*i 1,i 4)i.r3'
  ${EndIf}
  GetDlgItem $0 $HWNDPARENT 1200
  InitPluginsDir
  File "/oname=$PLUGINSDIR\command-modern.bmp" "${MODERN_ART}"
  ${NSD_SetStretchedImage} $0 "$PLUGINSDIR\command-modern.bmp" $ArtHandle
FunctionEnd

Function ${CALLBACK}.onGUIEnd
  ${NSD_FreeImage} $ArtHandle
  System::Call 'gdi32::DeleteObject(p $BodyFont)'
  System::Call 'gdi32::DeleteObject(p $TitleFont)'
  System::Call 'gdi32::DeleteObject(p $HintFont)'
  System::Call 'gdi32::DeleteObject(p $CaptionFont)'
FunctionEnd

Function ${PREFIX}ModernProgress
  SendMessage $Heading ${WM_SETTEXT} 0 "STR:${PROGRESS}"
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
  FindWindow $0 "#32770" "" $HWNDPARENT
  ${If} $SystemContrast == 0
    SetCtlColors $0 "F3F6FB" "071221"
    GetDlgItem $1 $0 1006
    SetCtlColors $1 "B4C3D6" "071221"
    GetDlgItem $1 $0 1004
    System::Call 'uxtheme::SetWindowTheme(p r1,w "",w "")'
    ; Win32 COLORREF uses BGR order. Keep the actual NSIS progress range.
    SendMessage $1 0x409 0 0xEBE551
    SendMessage $1 0x2001 0 0x382312
    GetDlgItem $1 $0 1016
    SendMessage $1 0x1001 0 0x2A190B
    SendMessage $1 0x1026 0 0x2A190B
    SendMessage $1 0x1024 0 0xD6C3B4
  ${EndIf}
FunctionEnd

Function ${PREFIX}ModernDone
  !insertmacro ModernPage "${COMPLETE}" "$(ActionDone)"
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  !if "${PREFIX}" == ""
    !insertmacro Label 0 36 "$(StartApp)" "F3F6FB" $BodyFont
    !insertmacro Label 48 13 "$(OfflineTip)" "51E5EB" $CaptionFont
    !insertmacro Label 62 37 "$(OfflineText)" "B4C3D6" $BodyFont
  !else
    !insertmacro Label 0 45 "$(RemovedBody)" "F3F6FB" $BodyFont
  !endif
  nsDialogs::Show
FunctionEnd
!macroend
!insertmacro Shell "" "" "$ProgressTitle" "$DoneTitle"
!insertmacro Shell "un." "un" "$(Removing)" "$(Removed)"

Function un.ModernConfirm
  !insertmacro ModernPage "$(RemoveTitle)" "$(ActionRemove)"
  !insertmacro Label 0 38 "$(RemoveBody)" "F3F6FB" $BodyFont
  !insertmacro Label 41 12 "$(Target)" "51E5EB" $CaptionFont
  !insertmacro Label 53 13 "$INSTDIR" "B4C3D6" $HintFont
  ${NSD_AddStyle} $0 0x808C
  !insertmacro Label 73 27 "$(CloseFirst)" "B4C3D6" $BodyFont
  nsDialogs::Show
FunctionEnd
