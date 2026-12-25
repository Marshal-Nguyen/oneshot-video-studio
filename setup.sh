#!/usr/bin/env bash
# One-Shot Video Studio v4.0 — All-in-One Smart Bootstrap
# Usage:
#   ./setup.sh                  # Full Studio + Bundled HyperFrames + Embedded Voice Studio (Kokoro/Qwen/Whisper)
#   ./setup.sh --minimal        # Core Video Studio + Bundled HyperFrames + FFmpeg only (skip Python Voice Studio)
#   ./setup.sh --with-concat    # Also install Concat.app on macOS from GitHub Releases (AGPL-3.0 external binary)
#   ./setup.sh --with-mimvox    # Also set up Mimvox Vietnamese voice-cloning engine (PolyForm-NC)
#   ./setup.sh --with-models    # Pre-download default Kokoro 82M + Whisper Base weights right away
#   ./setup.sh --all            # Full stack (default + --with-models + --with-concat on macOS)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUDIO_HOME="${ONESHOT_STUDIO_HOME:-$HOME/.oneshot-studio}"
VOICE_HOME="${ONESHOT_VOICE_HOME:-$STUDIO_HOME/voice}"
PLUGIN_DEST="${HOME}/.gemini/config/plugins/oneshot-video-studio"

INSTALL_VOICE=1
INSTALL_CONCAT=0
INSTALL_MIMVOX=0
PRELOAD_MODELS=0

for arg in "$@"; do
  case "$arg" in
    --minimal) INSTALL_VOICE=0 ;;
    --with-voice) INSTALL_VOICE=1 ;;
    --with-concat) INSTALL_CONCAT=1 ;;
    --with-mimvox) INSTALL_MIMVOX=1 ;;
    --with-models) PRELOAD_MODELS=1 ;;
    --all)
      INSTALL_VOICE=1
      PRELOAD_MODELS=1
      if [[ "$(uname -s)" == "Darwin" ]]; then INSTALL_CONCAT=1; fi
      ;;
    -h|--help)
      sed -n '2,9p' "$0"
      exit 0
      ;;
    *)
      echo "Tham số không hợp lệ: $arg (chạy ./setup.sh --help)" >&2
      exit 2
      ;;
  esac
done

echo "=== One-Shot Video Studio v4.0 (All-in-One) — Cài đặt tự động ==="
echo "Repo:        $ROOT"
echo "Data Home:   $STUDIO_HOME"

# 1. Check Node.js >= 22
if ! command -v node >/dev/null 2>&1; then
  echo "❌ Chưa cài Node.js. Hãy cài Node.js >= 22 (macOS: brew install node@22)."
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  echo "❌ Node.js hiện tại là $(node -v) — cần bản >= 22.0.0."
  exit 1
fi
echo "✓ Node.js $(node -v)"

# 2. Check FFmpeg & FFprobe (auto-hint brew/apt)
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "❌ Chưa cài ffmpeg/ffprobe."
  if [[ "$(uname -s)" == "Darwin" ]]; then
    echo "   Chạy: brew install ffmpeg"
  else
    echo "   Chạy: sudo apt-get install -y ffmpeg"
  fi
  exit 1
fi
echo "✓ ffmpeg & ffprobe sẵn sàng"

# 3. Install Node dependencies (includes bundled hyperframes@0.10.70!), build Backend + UI & warm up Remotion
cd "$ROOT"
echo "→ Cài thư viện Node.js (đã tích hợp sẵn HyperFrames Pro + Remotion + MCP)..."
npm install --no-audit --no-fund
echo "✓ HyperFrames Pro bundled: $(./node_modules/.bin/hyperframes --version 2>/dev/null || echo 'installed')"
echo "→ Biên dịch Backend + Studio Web UI..."
npm run build:all
echo "→ Warm-up Remotion bundle..."
npm run warmup

# 4. Provision Embedded Voice Studio Python environment in ~/.oneshot-studio/voice/venv
if [[ "$INSTALL_VOICE" -eq 1 ]]; then
  echo ""
  echo "=== Thiết lập Embedded Voice Studio (tại $VOICE_HOME) ==="
  mkdir -p "$VOICE_HOME/data" "$VOICE_HOME/models"
  chmod 700 "$VOICE_HOME" "$VOICE_HOME/data"
  chmod +x "$ROOT/services/voice-studio/scripts/start.sh"

  VENV_DIR="$VOICE_HOME/venv"
  if [[ -x "$VENV_DIR/bin/python" ]]; then
    echo "✓ Python venv đã tồn tại: $VENV_DIR"
  elif [[ -x "$ROOT/../voice-studio/backend/.venv/bin/python" ]]; then
    echo "✓ Phát hiện venv Voice Studio sẵn có trên máy — tạo symlink tái sử dụng (không tải lại 2 GB)..."
    ln -s "$ROOT/../voice-studio/backend/.venv" "$VENV_DIR"
  else
    PY_SYS="$(command -v python3.12 || command -v python3 || true)"
    if [[ -z "$PY_SYS" ]]; then
      echo "⚠️  Chưa tìm thấy Python 3.12+ — bỏ qua cài Voice Studio (bạn vẫn dùng được file ghi âm .wav/.mp3)."
      echo "    Cài Python 3.12 rồi chạy lại ./setup.sh (macOS: brew install python@3.12)."
    else
      echo "→ Tạo Python virtualenv tại $VENV_DIR..."
      if command -v uv >/dev/null 2>&1; then
        uv venv --python 3.12 "$VENV_DIR"
        uv pip install --python "$VENV_DIR/bin/python" -r "$ROOT/services/voice-studio/backend/requirements.txt"
        if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" && -f "$ROOT/services/voice-studio/backend/requirements-mlx.txt" ]]; then
          uv pip install --python "$VENV_DIR/bin/python" -r "$ROOT/services/voice-studio/backend/requirements-mlx.txt"
        fi
      else
        "$PY_SYS" -m venv "$VENV_DIR"
        "$VENV_DIR/bin/pip" install --upgrade pip
        "$VENV_DIR/bin/pip" install -r "$ROOT/services/voice-studio/backend/requirements.txt"
        if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" && -f "$ROOT/services/voice-studio/backend/requirements-mlx.txt" ]]; then
          "$VENV_DIR/bin/pip" install -r "$ROOT/services/voice-studio/backend/requirements-mlx.txt"
        fi
      fi
      echo "✓ Đã cài xong Embedded Voice Studio Python runtime"
    fi
  fi

  if [[ "$PRELOAD_MODELS" -eq 1 && -x "$VENV_DIR/bin/python" ]]; then
    echo "→ Tải trước model thương mại nhẹ (Kokoro 82M + Whisper Base)..."
    "$VENV_DIR/bin/python" -c '
from huggingface_hub import snapshot_download
for repo in ["hexgrad/Kokoro-82M", "Systran/faster-whisper-base"]:
    try:
        snapshot_download(repo_id=repo)
        print("✓ Ready:", repo)
    except Exception as e:
        print("⚠️  Skip", repo, e)
' || true
  fi
fi

# 5. Optional: Install Concat.app on macOS from official GitHub Releases (AGPL-3.0 external app)
if [[ "$INSTALL_CONCAT" -eq 1 ]]; then
  echo ""
  echo "=== Kiểm tra / Cài đặt Concat.app (macOS — AGPL-3.0) ==="
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "ℹ️  Concat.app chỉ hỗ trợ macOS; hệ thống sẽ tự dùng lõi FFmpeg tích hợp."
  elif [[ -d "/Applications/Concat.app" ]]; then
    echo "✓ /Applications/Concat.app đã có sẵn."
  else
    echo "→ Tải bản phát hành mới nhất từ https://github.com/jub0t/Concat/releases ..."
    DMG_URL="$(curl -fsSL https://api.github.com/repos/jub0t/Concat/releases/latest | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const a=(d.assets||[]).find(x=>/\.dmg$/i.test(x.name)); console.log(a?a.browser_download_url:"");')"
    if [[ -n "$DMG_URL" ]]; then
      TMP_DMG="$(mktemp -t concat-XXXXXX.dmg)"
      curl -fSL "$DMG_URL" -o "$TMP_DMG"
      MOUNT_DIR="$(hdiutil attach -nobrowse "$TMP_DMG" | awk '/Volumes/{print $NF; exit}')"
      if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR/Concat.app" ]]; then
        cp -R "$MOUNT_DIR/Concat.app" /Applications/Concat.app
        echo "✓ Đã cài /Applications/Concat.app"
      fi
      [[ -n "$MOUNT_DIR" ]] && hdiutil detach "$MOUNT_DIR" -quiet || true
      rm -f "$TMP_DMG"
    else
      echo "⚠️  Không tìm thấy link DMG từ GitHub Releases. Tải thủ công tại: https://github.com/jub0t/Concat/releases"
    fi
  fi
fi

# 6. Optional: Mimvox Vietnamese voice-cloning engine setup (PolyForm-NC)
if [[ "$INSTALL_MIMVOX" -eq 1 ]]; then
  echo ""
  echo "=== Cài đặt Mimvox Engine (Tiếng Việt Clone — PolyForm Noncommercial License) ==="
  if [[ -x "$VOICE_HOME/mimvox/bin/mimvox-server" ]]; then
    echo "✓ Mimvox đã sẵn sàng tại $VOICE_HOME/mimvox"
  elif [[ -x "$ROOT/../voice-studio/engines/mimvox/bin/mimvox-server" ]]; then
    ln -s "$ROOT/../voice-studio/engines/mimvox" "$VOICE_HOME/mimvox"
    echo "✓ Đã liên kết Mimvox sẵn có -> $VOICE_HOME/mimvox"
  elif [[ -n "${MIMVOX_ARCHIVE_URL:-}" ]]; then
    mkdir -p "$VOICE_HOME/mimvox"
    curl -fSL "$MIMVOX_ARCHIVE_URL" | tar -xz -C "$VOICE_HOME/mimvox"
    [[ -x "$VOICE_HOME/mimvox/setup.sh" ]] && "$VOICE_HOME/mimvox/setup.sh" --data-dir "$VOICE_HOME/data/mimvox" --skip-toolchain --yes
  else
    echo "ℹ️  Mimvox sử dụng giấy phép PolyForm-NC nên không đóng gói trong Git."
    echo "    Truyền biến MIMVOX_ARCHIVE_URL=<link-archive.tar.gz> ./setup.sh --with-mimvox"
    echo "    hoặc đặt thư mục mimvox vào: $VOICE_HOME/mimvox"
  fi
fi

# 7. Link Antigravity plugin
mkdir -p "$(dirname "$PLUGIN_DEST")"
if [[ -L "$PLUGIN_DEST" || -e "$PLUGIN_DEST" ]]; then
  rm -rf "$PLUGIN_DEST"
fi
ln -s "$ROOT" "$PLUGIN_DEST"
echo "✓ Đã gắn Antigravity Plugin tại: $PLUGIN_DEST"

# 8. Diagnostics
echo ""
echo "=== Kiểm tra hệ thống (doctor) ==="
npm run doctor

echo ""
echo "✅ Hoàn tất One-Shot Video Studio v4.0 All-in-One!"
echo "   Khởi chạy trọn bộ (Studio UI :17510 + Voice Studio :17493 + Universal MCP):"
echo "       npm run studio -- --open"
