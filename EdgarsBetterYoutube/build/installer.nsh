!macro customInstall
  ReadRegStr $0 HKCU "Software\EdgarsBetterYoutube" "DesktopShortcut"
  ${If} ${Silent}
    ; stilles Update: fruehere Entscheidung beibehalten
    ${If} $0 == "1"
      SetOutPath "$INSTDIR"
      CreateShortCut "$DESKTOP\EdgarsBetterYoutube.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
    ${EndIf}
  ${ElseIf} ${Cmd} `MessageBox MB_YESNO|MB_ICONQUESTION "Moechtest du eine Desktop-Verknuepfung erstellen?" IDYES`
    WriteRegStr HKCU "Software\EdgarsBetterYoutube" "DesktopShortcut" "1"
    SetOutPath "$INSTDIR"
    CreateShortCut "$DESKTOP\EdgarsBetterYoutube.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  ${Else}
    WriteRegStr HKCU "Software\EdgarsBetterYoutube" "DesktopShortcut" "0"
  ${EndIf}
!macroend

!macro customUnInstall
  Delete "$DESKTOP\EdgarsBetterYoutube.lnk"
  IfSilent +2
  RMDir /r "$INSTDIR\Tabs"
!macroend
