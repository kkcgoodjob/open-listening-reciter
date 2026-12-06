@echo off
rem ===========================================================================
rem  Build a portable desktop app (PyInstaller one-dir).
rem  Output: dist\IELTSRecite\   -> zip that folder and send it to anyone.
rem  The build ships pip inside the exe, so end users can install the local
rem  Whisper component from the in-app Settings panel (one click, no Python).
rem ===========================================================================
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] .venv not found. Run start.bat once first.
  pause
  exit /b 1
)

echo [1/3] Installing PyInstaller ...
.venv\Scripts\python.exe -m pip install --upgrade pyinstaller
if errorlevel 1 (
  echo [ERROR] Failed to install PyInstaller.
  pause
  exit /b 1
)

echo [2/3] Building portable app ...
.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --windowed ^
  --name IELTSRecite ^
  --add-data "static;static" ^
  --add-data "backend;backend" ^
  --collect-submodules pip ^
  --collect-data pip ^
  --hidden-import uvicorn.logging ^
  --hidden-import uvicorn.loops.auto ^
  --hidden-import uvicorn.loops.asyncio ^
  --hidden-import uvicorn.protocols.http.auto ^
  --hidden-import uvicorn.protocols.http.h11_impl ^
  --hidden-import uvicorn.protocols.websockets.auto ^
  --hidden-import uvicorn.lifespan.on ^
  --exclude-module faster_whisper ^
  --exclude-module ctranslate2 ^
  --exclude-module av ^
  --exclude-module matplotlib ^
  --exclude-module tkinter ^
  desktop_launcher.py
if errorlevel 1 (
  echo [ERROR] Build failed. See the log above.
  pause
  exit /b 1
)

echo [3/3] Done.
echo.
echo Portable app: %~dp0dist\IELTSRecite\IELTSRecite.exe
echo Share it by zipping the whole dist\IELTSRecite folder.
echo Data (progress, audio) is created next to the exe on first run.
echo.
pause
