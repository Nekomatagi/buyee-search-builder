; One-file installer for Buyee Search Builder (0.4.8).
; Built on GitHub (ubuntu) with: makensis -DVERSION=x.y.z -DSRC=<abs>/release/BuyeeSearch -DICON=<abs>/scripts/app.ico -DOUT=<abs>/release/BuyeeSearch-Setup-x.y.z.exe scripts/installer.nsi
; Build-time paths use forward slashes (makensis runs on Linux); install-time paths ($INSTDIR…) are Windows paths.
; Installs for this Windows user only (no admin) into %LOCALAPPDATA%\Programs\BuyeeSearch.
; The app keeps its saved searches in .storage next to the exe and updates resources.neu there,
; so that folder must stay writable (it is). Uninstall keeps .storage.

Unicode true
SetCompressor /SOLID lzma

!define APPNAME "Buyee Search Builder"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BuyeeSearch"

Name "${APPNAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\BuyeeSearch"
RequestExecutionLevel user
BrandingText "${APPNAME} ${VERSION}"

!include "MUI2.nsh"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\BuyeeSearch.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Run ${APPNAME}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*.*"
  File "/oname=app.ico" "${ICON}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\BuyeeSearch.exe" "" "$INSTDIR\app.ico"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\BuyeeSearch.exe" "" "$INSTDIR\app.ico"

  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Nekomatagi"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  Delete "$INSTDIR\BuyeeSearch.exe"
  Delete "$INSTDIR\resources.neu"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.md"
  Delete "$INSTDIR\app.ico"
  RMDir /r "$INSTDIR\licenses"
  RMDir /r "$INSTDIR\.tmp"
  Delete "$INSTDIR\Uninstall.exe"
  ; .storage (your saved words, presets and filters) is kept on purpose.
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
