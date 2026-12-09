@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo Excalidraw Mind Map - build and package
echo ============================================
set "RELEASE_VERSION="
set /p "RELEASE_VERSION=Enter release version (for example 1.10.1): "
if not defined RELEASE_VERSION (
  echo ERROR: Version cannot be empty.
  pause
  exit /b 1
)

powershell.exe -NoLogo -NoProfile -Command "if ($env:RELEASE_VERSION -notmatch '^[0-9A-Za-z][0-9A-Za-z._-]*$') { exit 1 }"
if errorlevel 1 (
  echo ERROR: Use only letters, numbers, dots, hyphens, and underscores in the version.
  pause
  exit /b 1
)

echo.
echo Building plugin...
call npm.cmd run build
if errorlevel 1 (
  echo ERROR: Build failed. Check that Node.js is installed and try again.
  pause
  exit /b 1
)

set "PLUGIN_DIR=%~dp0"
echo.
echo Creating ZIP...
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference = 'Stop'; $root = $env:PLUGIN_DIR; $files = @((Join-Path $root 'main.js'), (Join-Path $root 'manifest.json'), (Join-Path $root 'styles.css')); foreach ($file in $files) { if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw ('Missing required file: ' + $file) } }; $zip = Join-Path $root ('excalidraw-mindmap-v' + $env:RELEASE_VERSION + '.zip'); Compress-Archive -LiteralPath $files -DestinationPath $zip -Force; Write-Host ('Created: ' + $zip)"
if errorlevel 1 (
  echo ERROR: Could not create the ZIP archive.
  pause
  exit /b 1
)

echo.
echo Done. The ZIP contains main.js, manifest.json, and styles.css.
echo Note: The entered version is used in the ZIP filename only.
pause
exit /b 0
