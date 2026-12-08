@echo off
setlocal
cd /d "%~dp0"

set PYTHON_CMD=
where python >nul 2>nul && set PYTHON_CMD=python
if not defined PYTHON_CMD (
  where py >nul 2>nul && set PYTHON_CMD=py -3
)
if not defined PYTHON_CMD (
  echo [ERROR] Python 3 not found. Install Python 3.9+ and check "Add Python to PATH".
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo [1/4] Creating virtual environment .venv ...
  %PYTHON_CMD% -m venv .venv
  if errorlevel 1 (
    echo [ERROR] Failed to create .venv.
    pause
    exit /b 1
  )
)

.venv\Scripts\python.exe -c "import fastapi, uvicorn, httpx, feedparser, bs4, multipart" >nul 2>nul
if errorlevel 1 (
  echo [2/4] Installing base dependencies ...
  .venv\Scripts\python.exe -m pip install --upgrade pip
  .venv\Scripts\python.exe -m pip install -r requirements.txt
  if errorlevel 1 (
    echo [ERROR] Failed to install dependencies. Check your network / pip mirror.
    pause
    exit /b 1
  )
) else (
  echo [2/4] Base dependencies OK.
)

rem Local speech-to-text is optional: if it fails, the rest of the app still works.
.venv\Scripts\python.exe -c "import faster_whisper" >nul 2>nul
if errorlevel 1 (
  echo [3/4] Installing optional faster-whisper ^(large, skipped on failure^) ...
  .venv\Scripts\python.exe -m pip install -r requirements-whisper.txt
  if errorlevel 1 echo      [SKIP] faster-whisper not installed. AI transcribe will be unavailable.
) else (
  echo [3/4] faster-whisper OK.
)

echo [4/4] Picking a free port and starting local server ...
set PORT=8000
set APP_STATE=new
for /f "tokens=1,2" %%a in ('.venv\Scripts\python.exe pick_port.py 8000') do (
  set PORT=%%a
  set APP_STATE=%%b
)
if "%APP_STATE%"=="running" (
  echo      Already running on port %PORT%, opening browser ...
  start "" http://127.0.0.1:%PORT%
  goto :done
)
echo      Port %PORT% selected ^(8000 busy by another program? then 8001..8010^).
start "IELTS Recite Server" /min .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port %PORT%
.venv\Scripts\python.exe wait_ready.py %PORT%
if errorlevel 1 (
  echo [WARN] Server not ready yet. Check the minimized "IELTS Recite Server" window for errors.
) else (
  start "" http://127.0.0.1:%PORT%
)

:done
echo.
echo App:      http://127.0.0.1:%PORT%
echo Stop:     close the minimized "IELTS Recite Server" window
echo Data:     %~dp0data  ^(progress in data\recite.db, audio in data\audio^)
echo.
pause
