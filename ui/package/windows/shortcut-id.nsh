!include Win\COM.nsh
!include Win\Propkey.nsh

Function SetShortcutId
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $7 1
  System::Call 'ole32::CoCreateInstance(g "${CLSID_ShellLink}", p 0, i ${CLSCTX_INPROC_SERVER}, g "${IID_IPersistFile}", *p .r1) i .r2'
  ${If} $2 = 0
    System::Call '$1->5(w r0, i ${STGM_READWRITE}) i .r2'
    ${If} $2 = 0
      System::Call '$1->0(g "${IID_IPropertyStore}", *p .r3) i .r2'
      ${If} $2 = 0
        System::Call 'shlwapi::SHStrDupW(w "${AUMID}", *p .r6) i .r2'
        ${If} $2 = 0
          System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID}) p .r4'
          System::Call '*${SYSSTRUCT_PROPVARIANT} p .r5'
          System::Call '*$5(&i2 ${VT_LPWSTR}, &i6, p r6)'
          System::Call '$3->6(p r4, p r5) i .r2'
          ${If} $2 = 0
            System::Call '$3->7() i .r2'
          ${EndIf}
          ${If} $2 = 0
            System::Call '$1->6(w r0, i 1) i .r2'
            ${If} $2 = 0
              StrCpy $7 0
            ${EndIf}
          ${EndIf}
          System::Free $4
          System::Free $5
          System::Call 'ole32::CoTaskMemFree(p r6)'
        ${EndIf}
        System::Call '$3->2()'
      ${EndIf}
    ${EndIf}
    System::Call '$1->2()'
  ${EndIf}
  ${If} $7 <> 0
    DetailPrint "Windows did not take ${NAME}'s notification id on $0: the shortcut works, and its notifications may not show."
  ${EndIf}
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

