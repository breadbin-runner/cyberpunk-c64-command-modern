@echo off
setlocal
cd /d "%~dp0"
echo Cyberpunk C64 Command Modern - Windows x64 Test-Build
where node >nul 2>&1 || (echo Node.js x64 fehlt. & exit /b 1)
where npm >nul 2>&1 || (echo npm fehlt. & exit /b 1)
node -e "if(process.platform!=='win32'||process.arch!=='x64')process.exit(1)" || (echo Windows x64 und Node.js x64 werden benoetigt. & exit /b 1)
set "FFMPEG_DIR=%~1"
if not defined FFMPEG_DIR set "FFMPEG_DIR=..\FFmpeg"
if not exist "release\ffmpeg-windows\ffmpeg.exe" (
  node scripts\prepare-ffmpeg.cjs "%FFMPEG_DIR%" || exit /b 1
)
call npm ci || exit /b 1
call npm run native:windows || exit /b 1
call npm run check || exit /b 1
call npm test || exit /b 1
call npm run package:windows || exit /b 1
node -e "console.log('Anwendungsordner unter release/v'+require('./package.json').version)"
if not defined MAKENSIS (
  where makensis >nul 2>&1 || (echo Fuer den Installer NSIS einrichten und npm run installer:windows ausfuehren. & exit /b 0)
)
call npm run installer:windows || exit /b 1
call npm run verify:windows || exit /b 1
exit /b 0
