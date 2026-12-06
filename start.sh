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

echo "Starting IELTS Recite Studio Pro at http://127.0.0.1:8000 ..."
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
SERVER_PID=$!

if .venv/bin/python wait_ready.py; then
  if command -v open >/dev/null 2>&1; then
    open http://127.0.0.1:8000 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open http://127.0.0.1:8000 || true
  fi
else
  echo "[WARN] server did not become ready, check the log above."
fi

echo "Server running (pid $SERVER_PID). Press Ctrl+C to stop."
wait $SERVER_PID
