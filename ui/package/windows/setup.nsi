Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include MUI2.nsh
!include x64.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include WinMessages.nsh

!define NAME "P99"
!define AUMID "com.pitomd.p99"
!define PUBLISHER "PITO MD"
!define WEBSITE "https://pitomd.com"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
!define SCHEME "Software\Classes\p99"
!define ENVKEY "Environment"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${UNINSTALL}" "InstallLocation"
BrandingText "${NAME} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIFileVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "MIT License"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!define MUI_ICON "${SRC}\p99.ico"
!define MUI_UNICON "${SRC}\p99.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "This installs the P99 app, the p99 command and the P99 skill for your agents, for you alone. It needs no administrator.$\r$\n$\r$\nIt goes to $INSTDIR."
!define MUI_FINISHPAGE_RUN "$INSTDIR\p99-app.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Var Open
Var Waited

!macro WaitForApp UN
  Function ${UN}WaitForApp
    StrCpy $Waited 0
    again:
      ${IfNot} ${FileExists} "$INSTDIR\p99-app.exe"
        Return
      ${EndIf}
      ClearErrors
      FileOpen $0 "$INSTDIR\p99-app.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        Return
      ${EndIf}
      ${If} $Waited < 60
        IntOp $Waited $Waited + 1
        Sleep 500
        Goto again
      ${EndIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "P99 is open. Close it, then press Retry." /SD IDCANCEL IDRETRY again
      SetErrorLevel 3
      Quit
  FunctionEnd
!macroend
!insertmacro WaitForApp ""
!insertmacro WaitForApp "un."

!macro PutAsideCommand
  Delete "$INSTDIR\p99.exe.old"
  ClearErrors
  Delete "$INSTDIR\p99.exe"
  ${If} ${Errors}
    ClearErrors
    Rename "$INSTDIR\p99.exe" "$INSTDIR\p99.exe.old"
    Delete /REBOOTOK "$INSTDIR\p99.exe.old"
  ${EndIf}
  ClearErrors
!macroend

!macro PathScan UN
  Function ${UN}PathScan
    Exch $1
    Exch
    Exch $0
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6
    Push $7
    Push $8
    StrCpy $2 $1 1 -1
    ${If} $2 == '\'
      StrCpy $1 $1 -1
    ${EndIf}
    StrCpy $2 0
    StrCpy $3 ""
    StrCpy $4 ""
    StrCpy $5 0
    StrCpy $7 0
    scan:
      StrCpy $6 $0 1 $2
      IntOp $2 $2 + 1
      ${If} $6 != ""
      ${AndIf} $6 != ";"
        StrCpy $4 "$4$6"
        Goto scan
      ${EndIf}
      StrCpy $8 $4 1 -1
      ${If} $8 == '\'
        StrCpy $8 $4 -1
      ${Else}
        StrCpy $8 $4
      ${EndIf}
      ${If} $8 == $1
        StrCpy $5 1
      ${ElseIf} $7 == 0
        StrCpy $3 $4
        StrCpy $7 1
      ${Else}
        StrCpy $3 "$3;$4"
      ${EndIf}
      StrCpy $4 ""
      ${If} $6 != ""
        Goto scan
      ${EndIf}
    StrCpy $0 $3
    StrCpy $1 $5
    Pop $8
    Pop $7
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Exch $0
    Exch
    Exch $1
  FunctionEnd
!macroend
!insertmacro PathScan ""
!insertmacro PathScan "un."

!macro BroadcastEnvironment
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

Function PathIsThere
  Push $0
  Push $1
  Push $2
  StrCpy $0 0
  StrCpy $2 0
  enum:
    ClearErrors
    EnumRegValue $1 HKCU "${ENVKEY}" $0
    ${If} ${Errors}
    ${OrIf} $1 == ""
      Goto found
    ${EndIf}
    ${If} $1 == "Path"
      StrCpy $2 1
      Goto found
    ${EndIf}
    IntOp $0 $0 + 1
    Goto enum
  found:
  StrCpy $0 $2
  Pop $2
  Pop $1
  Exch $0
FunctionEnd

Function AddToPath
  StrCpy $4 0
  ClearErrors
  ReadRegStr $0 HKCU "${ENVKEY}" "Path"
  ${If} ${Errors}
    Call PathIsThere
    Pop $4
    StrCpy $0 ""
  ${EndIf}
  StrLen $1 $0
  StrLen $2 $INSTDIR
  IntOp $1 $1 + $2
  ${If} $4 == 1
  ${OrIf} $1 > 1000
    DetailPrint "Your PATH is too long for this setup to extend: add $INSTDIR to it by hand to use p99 in a terminal."
    MessageBox MB_ICONINFORMATION|MB_OK "Your PATH is too long for this setup to extend.$\r$\n$\r$\nAdd $INSTDIR to it by hand to use p99 in a terminal." /SD IDOK
    Return
  ${EndIf}
  Push $0
  Push $INSTDIR
  Call PathScan
  Pop $2
  Pop $3
  ${If} $2 == 0
    StrCpy $2 $0 1 -1
    ${If} $0 == ""
    ${OrIf} $2 == ";"
      StrCpy $3 "$0$INSTDIR"
    ${Else}
      StrCpy $3 "$0;$INSTDIR"
    ${EndIf}
    WriteRegExpandStr HKCU "${ENVKEY}" "Path" "$3"
    !insertmacro BroadcastEnvironment
  ${EndIf}
FunctionEnd

Function un.RemoveFromPath
  ClearErrors
  ReadRegStr $0 HKCU "${ENVKEY}" "Path"
  ${If} ${Errors}
    Return
  ${EndIf}
  Push $0
  Push $INSTDIR
  Call un.PathScan
  Pop $1
  Pop $2
  ${If} $1 == 1
    WriteRegExpandStr HKCU "${ENVKEY}" "Path" "$2"
    !insertmacro BroadcastEnvironment
  ${EndIf}
FunctionEnd

!include "shortcut-id.nsh"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "${NAME} needs 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext current
  StrCpy $Open 0
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/OPEN" $1
  ${IfNot} ${Errors}
    StrCpy $Open 1
  ${EndIf}
  ClearErrors
FunctionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Section "${NAME}"
  Call WaitForApp
  ${If} ${FileExists} "$INSTDIR\p99-app.exe"
    RMDir /r "$INSTDIR\plugins"
    RMDir /r "$INSTDIR\qml"
    RMDir /r "$INSTDIR\licenses"
  ${EndIf}
  !insertmacro PutAsideCommand
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*"
  ${If} ${Errors}
    DetailPrint "Some files in $INSTDIR could not be written, so P99 ${VERSION} is not whole: run this setup again."
    SetErrorLevel 4
    Abort
  ${EndIf}
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\p99-app.exe" "" "$INSTDIR\p99.ico" 0
  Push "$SMPROGRAMS\${NAME}.lnk"
  Call SetShortcutId
  WriteRegStr HKCU "${SCHEME}" "" "URL:P99"
  WriteRegStr HKCU "${SCHEME}" "URL Protocol" ""
  WriteRegStr HKCU "${SCHEME}\DefaultIcon" "" "$INSTDIR\p99.ico,0"
  WriteRegStr HKCU "${SCHEME}\shell\open\command" "" '"$INSTDIR\p99-app.exe" "%1"'
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\p99.ico"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegStr HKCU "${UNINSTALL}" "URLInfoAbout" "${WEBSITE}"
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTALL}" "EstimatedSize" "$0"
  Call AddToPath
  nsExec::ExecToLog '"$INSTDIR\p99.exe" skill install'
  Pop $0
  ${If} $0 != 0
    DetailPrint "p99 skill install did not finish; run it again later."
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${If} $Open == 1
    Exec '"$INSTDIR\p99-app.exe"'
  ${EndIf}
SectionEnd

Section "Uninstall"
  Call un.WaitForApp
  nsExec::ExecToLog '"$INSTDIR\p99.exe" sync service uninstall'
  Pop $0
  nsExec::ExecToLog '"$INSTDIR\p99.exe" skill uninstall'
  Pop $0
  !insertmacro PutAsideCommand
  !include "${LISTS}\uninstall.nsh"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  ReadRegStr $0 HKCU "${SCHEME}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\p99-app.exe" "%1"'
    DeleteRegKey HKCU "${SCHEME}"
  ${EndIf}
  DeleteRegKey HKCU "${UNINSTALL}"
  Call un.RemoveFromPath
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
