#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if [ ! -d ".venv" ]; then
  echo "First run: creating .venv and installing dependencies ..."
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

# Optional feature: local speech-to-text. Failure here must not block startup.
if ! .venv/bin/python -c "import faster_whisper" >/dev/null 2>&1; then
  echo "Optional: installing faster-whisper (skipped on failure) ..."
  .venv/bin/pip install -r requirements-whisper.txt || echo "[SKIP] faster-whisper not installed; AI transcribe disabled."
fi

# 8000 被别的程序占着就顺延到 8001..8010，和 Windows 的 start.bat 一致
read -r PORT STATE < <(.venv/bin/python pick_port.py 8000)
URL="http://127.0.0.1:${PORT}"

if [ "$STATE" = "running" ]; then
  echo "Already running: ${URL}"
  if command -v open >/dev/null 2>&1; then open "$URL" || true; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" || true; fi
  exit 0
fi

echo "Starting IELTS Recite Studio Pro at ${URL} ..."
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port "$PORT" &
SERVER_PID=$!

if .venv/bin/python wait_ready.py "$PORT"; then
  if command -v open >/dev/null 2>&1; then
    open "$URL" || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" || true
  fi
else
  echo "[WARN] server did not become ready, check the log above."
fi

echo "Server running (pid $SERVER_PID). Press Ctrl+C to stop."
wait $SERVER_PID
