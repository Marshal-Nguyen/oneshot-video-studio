#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_DEST="${HOME}/.gemini/config/plugins/oneshot-video-studio"

echo "=== One-Shot Video Studio — Cài đặt tự động ==="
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

# 3. Install dependencies, compile TypeScript & warm up Remotion bundle
cd "$ROOT"
echo "→ Cài thư viện npm..."
npm install --no-audit --no-fund
echo "→ Biên dịch TypeScript..."
npm run build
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
echo "✅ Hoàn tất! Bạn có thể dùng ngay trong Antigravity:"
echo "   \"Dùng skill oneshot-organic-video, biến video này thành bản Quiet Luxury cho IG và Real Native UGC cho TikTok\""
