@echo off
rem ===========================================================================
rem  Build the offline component pack (wheels\) so the portable app can install
rem  Whisper without any network. Run this once on a machine with internet.
rem
rem  Result: wheels\  (~88MB, 24 wheels)
rem  Share it by dropping the whole wheels folder next to IELTSRecite.exe:
rem  the install button then switches to "offline install" automatically.
rem ===========================================================================
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] .venv not found. Run start.bat once first.
  pause
  exit /b 1
)

if not exist "wheels" mkdir wheels

echo [1/2] Downloading wheels for Windows / CPython 3.12 ...
.venv\Scripts\python.exe -m pip download --only-binary=:all: ^
  --platform win_amd64 --python-version 3.12 --implementation cp ^
  --dest wheels "faster-whisper>=1.0.3,<2" "av>=11,<19"
if errorlevel 1 (
  echo [ERROR] Download failed. Check your network / proxy.
  pause
  exit /b 1
)

echo [2/2] Done.
dir /b wheels\*.whl | find /c /v "" > "%TEMP%\_wcount.txt"
set /p N=<"%TEMP%\_wcount.txt"
del "%TEMP%\_wcount.txt"
echo.
echo %N% wheels saved to %~dp0wheels
echo Copy the whole wheels folder next to IELTSRecite.exe to enable offline install.
echo.
pause
