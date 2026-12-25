#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_DEST="${HOME}/.gemini/config/plugins/oneshot-video-studio"

echo "=== One-Shot Video Studio v3.0 — Cài đặt tự động ==="
echo "Thư mục repo: $ROOT"

# 1. Check Node.js >= 22
if ! command -v node >/dev/null 2>&1; then
  echo "❌ Chưa cài Node.js. Hãy cài Node.js >= 22 (ví dụ: brew install node@22)."
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "❌ Node.js hiện tại là $(node -v) — cần bản >= 22.0.0."
  exit 1
fi
echo "✓ Node.js $(node -v)"

# 2. Check FFmpeg & FFprobe
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "❌ Chưa cài ffmpeg/ffprobe. Chạy: brew install ffmpeg"
  exit 1
fi
echo "✓ ffmpeg & ffprobe đã sẵn sàng"

# 2b. Check HyperFrames CLI (required for HyperFrames Pro styles: creator-reel-editorial, high-energy-morph)
if [ -f "${HOME}/.gemini/config/skills/hyperframes/scripts/plugin-cli.mjs" ] || [ -f "${HOME}/.claude/skills/hyperframes/scripts/plugin-cli.mjs" ] || command -v hyperframes >/dev/null 2>&1; then
  echo "✓ HyperFrames CLI đã sẵn sàng (chế độ dựng Pro GSAP)"
else
  echo "ℹ️  Chưa phát hiện HyperFrames CLI (cần cho 2 phong cách Pro: creator-reel-editorial & high-energy-morph)."
  echo "    Cài nhanh bằng 1 lệnh: npx skills add heygen-com/hyperframes   (hoặc: npm i -g hyperframes)"
fi

# 3. Install dependencies, compile Backend + Web UI & warm up Remotion bundle
cd "$ROOT"
echo "→ Cài thư viện npm..."
npm install --no-audit --no-fund
echo "→ Biên dịch Backend + Studio Web UI..."
npm run build:all
echo "→ Warm-up Remotion bundle..."
npm run warmup

# 4. Install Antigravity plugin into ~/.gemini/config/plugins/oneshot-video-studio
mkdir -p "$(dirname "$PLUGIN_DEST")"
if [ -L "$PLUGIN_DEST" ] || [ -e "$PLUGIN_DEST" ]; then
  rm -rf "$PLUGIN_DEST"
fi
ln -s "$ROOT" "$PLUGIN_DEST"
echo "✓ Đã gắn Antigravity Plugin tại: $PLUGIN_DEST"

# 5. Print live system diagnostics
echo ""
echo "=== Kiểm tra hệ thống (doctor) ==="
npm run doctor

echo ""
echo "✅ Hoàn tất v3.0!"
echo "   • Khởi chạy Studio UI + Universal MCP Server:"
echo "       npm run studio -- --open"
echo "     → Mở trình duyệt tại http://127.0.0.1:17510 (xem tab MCP Connections để copy cấu hình cho Claude / Gemini / ChatGPT)"
