#!/usr/bin/env bash
# Embedded Voice Studio Launcher for One-Shot Video Studio v4.0 (All-in-One)
# Runs FastAPI Voice Studio (:17493) + optional Mimvox Engine (:8766) with runtime data outside Git.
set -euo pipefail
umask 077

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(cd "$SERVICE_DIR/../.." && pwd)"
STUDIO_HOME="${ONESHOT_STUDIO_HOME:-$HOME/.oneshot-studio}"
VOICE_HOME="${ONESHOT_VOICE_HOME:-$STUDIO_HOME/voice}"

STUDIO_PORT="${STUDIO_PORT:-17493}"
MIMVOX_PORT="${MIMVOX_PORT:-8766}"
HOST="${VOICE_STUDIO_HOST:-127.0.0.1}"

if [[ "$HOST" == *:* ]]; then URL_HOST="[$HOST]"; else URL_HOST="$HOST"; fi

# 1. Locate Python venv (Studio managed venv first, then local/legacy fallback)
PY_BIN=""
for cand in \
  "${ONESHOT_VOICE_PYTHON:-}" \
  "$VOICE_HOME/venv/bin/python" \
  "$SERVICE_DIR/backend/.venv/bin/python" \
  "$REPO_ROOT/../voice-studio/backend/.venv/bin/python"; do
  if [[ -n "$cand" && -x "$cand" ]]; then
    PY_BIN="$cand"
    break
  fi
done

if [[ -z "$PY_BIN" ]]; then
  echo "[voice-studio] ERROR: Python venv chưa được cài. Hãy chạy: ./setup.sh" >&2
  exit 1
fi

# 2. Locate persistent voice data dir (reuse existing legacy data if Studio voice data is empty)
if [[ -n "${VOICEBOX_DATA_DIR:-}" ]]; then
  DATA_DIR="$VOICEBOX_DATA_DIR"
elif [[ -f "$VOICE_HOME/data/voicebox.db" ]]; then
  DATA_DIR="$VOICE_HOME/data"
elif [[ -f "$REPO_ROOT/../voice-studio/data/voicebox.db" ]]; then
  DATA_DIR="$REPO_ROOT/../voice-studio/data"
else
  DATA_DIR="$VOICE_HOME/data"
fi
mkdir -p "$DATA_DIR"
chmod 700 "$DATA_DIR"

# 3. Ensure static SPA symlink ./frontend -> web/dist
if [[ ! -e "$SERVICE_DIR/frontend" && -d "$SERVICE_DIR/web/dist" ]]; then
  ln -s "web/dist" "$SERVICE_DIR/frontend"
fi

# 4. Locate optional Mimvox engine (Vietnamese voice clone / RVC — PolyForm-NC)
MIMVOX_HOME=""
for cand in \
  "${MIMVOX_HOME_DIR:-}" \
  "$VOICE_HOME/mimvox" \
  "$REPO_ROOT/../voice-studio/engines/mimvox"; do
  if [[ -n "$cand" && -x "$cand/bin/mimvox-server" ]]; then
    MIMVOX_HOME="$cand"
    break
  fi
done

MIMVOX_DATA_DIR="${MIMVOX_DATA:-$DATA_DIR/mimvox}"
MIMVOX_PID=""
STUDIO_PID=""

cleanup() {
  if [[ -n "$STUDIO_PID" ]] && kill -0 "$STUDIO_PID" 2>/dev/null; then
    kill "$STUDIO_PID" 2>/dev/null || true
    wait "$STUDIO_PID" 2>/dev/null || true
  fi
  if [[ -n "$MIMVOX_PID" ]] && kill -0 "$MIMVOX_PID" 2>/dev/null; then
    kill "$MIMVOX_PID" 2>/dev/null || true
    wait "$MIMVOX_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

MIMVOX_ENV_URL=""
if [[ -n "$MIMVOX_HOME" && -f "$MIMVOX_DATA_DIR/runtime.toml" ]]; then
  mkdir -p "$MIMVOX_DATA_DIR/api"
  chmod 700 "$MIMVOX_DATA_DIR/api"
  TOKEN_FILE="$MIMVOX_DATA_DIR/api/token"
  if [[ ! -f "$TOKEN_FILE" ]]; then
    "$PY_BIN" -c 'import secrets, sys; open(sys.argv[1], "w", encoding="utf-8").write(secrets.token_urlsafe(32))' "$TOKEN_FILE"
    chmod 600 "$TOKEN_FILE"
  fi
  MIMVOX_TOKEN="$(tr -d '\r\n' < "$TOKEN_FILE")"
  echo "[voice-studio] Starting Mimvox ML engine (70 langs + RVC) on http://$URL_HOST:$MIMVOX_PORT"
  MIMVOX_DATA="$MIMVOX_DATA_DIR" \
  MIMVOX_RUNTIME="$MIMVOX_DATA_DIR/runtime.toml" \
  MIMVOX_ENGINE_SRC="$MIMVOX_HOME/engine/src" \
  MIMVOX_OMNIVOICE_FIRST_STEPS="${MIMVOX_OMNIVOICE_FIRST_STEPS:-32}" \
  MIMVOX_OMNIVOICE_STEPS="${MIMVOX_OMNIVOICE_STEPS:-32}" \
    "$MIMVOX_HOME/bin/mimvox-server" --bind "$URL_HOST:$MIMVOX_PORT" --sandbox-rpc --require-token --data-dir "$MIMVOX_DATA_DIR" &
  MIMVOX_PID=$!

  for _ in $(seq 1 90); do
    if ! kill -0 "$MIMVOX_PID" 2>/dev/null; then
      echo "[voice-studio] WARN: mimvox-server exited during startup — falling back to Kokoro/Qwen TTS-only mode." >&2
      MIMVOX_PID=""
      break
    fi
    if curl -sf -H "Authorization: Bearer $MIMVOX_TOKEN" "http://$URL_HOST:$MIMVOX_PORT/health" >/dev/null 2>&1; then
      MIMVOX_ENV_URL="http://$URL_HOST:$MIMVOX_PORT"
      break
    fi
    sleep 0.5
  done
else
  echo "[voice-studio] Starting in Commercial TTS mode (Kokoro / Qwen TTS / Whisper; install Mimvox via ./setup.sh --with-mimvox if needed)."
fi

echo "[voice-studio] Starting Voice Studio API + UI on http://$URL_HOST:$STUDIO_PORT (data: $DATA_DIR)"
cd "$SERVICE_DIR"

VOICEBOX_DATA_DIR="$DATA_DIR" \
MIMVOX_REQUIRE_RVC="${MIMVOX_REQUIRE_RVC:-0}" \
MIMVOX_VOICE_MATCH="${MIMVOX_VOICE_MATCH:-0.0}" \
MIMVOX_EXPRESSIVENESS="${MIMVOX_EXPRESSIVENESS:-0.65}" \
MIMVOX_SPEED="${MIMVOX_SPEED:-1.04}" \
MIMVOX_ACOUSTIC_MATCH="${MIMVOX_ACOUSTIC_MATCH:-1}" \
MIMVOX_DATA="$MIMVOX_DATA_DIR" \
MIMVOX_URL="$MIMVOX_ENV_URL" \
  "$PY_BIN" -m uvicorn backend.main:app \
    --host "$HOST" \
    --port "$STUDIO_PORT" &
STUDIO_PID=$!

wait "$STUDIO_PID"
