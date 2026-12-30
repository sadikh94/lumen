Unicode true
RequestExecutionLevel user
Name "Lumen ${VERSION}"
OutFile "..\dist\windows\Lumen-Windows-x64-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Lumen"
Icon "lumen.ico"
SetCompressor zlib
Page directory
Page instfiles

Section
  IfFileExists "$INSTDIR\*.*" 0 empty
    IfFileExists "$INSTDIR\Lumen.exe" empty
    MessageBox MB_ICONSTOP "Choose an empty folder or an existing Lumen folder." /SD IDOK
    Abort
  empty:
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${APPDIR}\*.*"
  IfSilent done
  Exec '"$INSTDIR\Lumen.exe"'
  done:
SectionEnd
