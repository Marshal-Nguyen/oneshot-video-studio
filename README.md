# One-Shot Video Studio v4.0 (All-in-One Monorepo · Studio UI + Embedded Voice Studio + Universal MCP)

**Chỉ cần tải đúng 1 repo duy nhất này về máy** — đã tích hợp đầy đủ:
- **Studio Web UI chuẩn Video Dọc `9:16`** (`http://127.0.0.1:17510`) với thư viện **10 phong cách** có video mẫu + `/reverse-style`.
- **HyperFrames Pro (`hyperframes@0.10.70`)** đóng gói thẳng trong `package.json` (`npm install` là có ngay).
- **Embedded Voice Studio (`services/voice-studio/`)** nhúng sẵn backend FastAPI + Web UI quản lý & clone giọng (Kokoro, Qwen TTS, Whisper, hỗ trợ Mimvox tiếng Việt) — tự động khởi chạy cùng Studio bằng 1 lệnh `npm run studio`.
- **Universal MCP Server (15 Tools + 5 Resources)** kết nối **Claude (Desktop/Code), Gemini (Antigravity), và ChatGPT (Remote HTTPS Connector)** vào cùng một công xưởng video.
- **1-Click Voice Swap (2-Tier):** đổi giọng đọc theo thoại cũ chỉ mất **`~2.4 giây`** (Fast Re-Mux `-c:v copy`, bảo toàn thanh điệu tiếng Việt `±10%`, chuẩn `-14 LUFS`, tạo nhánh `v1-voice-2` để so sánh A/B).

---

## Cài đặt & Khởi chạy trên máy mới trong 1 lệnh

### 1. Yêu cầu nền tảng
- **Node.js >= 22** (`brew install node@22`)
- **FFmpeg** (`brew install ffmpeg`)
- *(Cho Embedded Voice Studio)* **Python 3.12+** (`brew install python@3.12`) — tuỳ chọn cài thêm `uv` để cài venv siêu nhanh.

### 2. Clone 1 repo duy nhất & Chạy Bootstrap
```bash
git clone https://github.com/Marshal-Nguyen/oneshot-video-studio.git
cd oneshot-video-studio

# Cài đủ trọn bộ (Node + HyperFrames Pro + Remotion + Embedded Voice Studio Python venv)
./setup.sh

# Khởi chạy ĐỒNG THỜI Studio UI (:17510) + Embedded Voice Studio (:17493) + Universal MCP
npm run studio -- --open

# Mở ra toàn bộ mạng LAN để các máy cùng Wi-Fi/mạng nội bộ truy cập Web UI & MCP:
npm run studio:lan
```

### Các tuỳ chọn của `./setup.sh`
| Lệnh | Cài đặt gì? |
| :--- | :--- |
| `./setup.sh` *(mặc định)* | Node + HyperFrames Pro (bundled) + Remotion + Python venv cho Embedded Voice Studio |
| `./setup.sh --minimal` | Chỉ Node + HyperFrames Pro + FFmpeg (bỏ qua Python Voice Studio, dùng file ghi âm sẵn) |
| `./setup.sh --with-models` | Tải trước model thương mại nhẹ (`Kokoro 82M` + `Whisper Base`) |
| `./setup.sh --with-concat` | *(macOS)* Tự tải & cài `Concat.app` từ GitHub Releases (`AGPL-3.0`, để xuất project chỉnh tay) |
| `./setup.sh --with-mimvox` | Thiết lập thêm Mimvox Engine clone giọng tiếng Việt (`PolyForm-NC`, dữ liệu lưu ngoài Git tại `~/.oneshot-studio/voice/`) |
| `./setup.sh --all` | Cài trọn gói: mặc định + `--with-models` + `--with-concat` (macOS) |

---

## Chuyển giọng clone cá nhân sang máy khác (không làm phình Git)

Toàn bộ dữ liệu runtime nặng (`.venv`, model weights, giọng clone cá nhân) nằm gọn tại **`~/.oneshot-studio/voice/`** (ngoài cây Git nên `git pull` / xoá repo không bao giờ mất giọng).

```bash
# Máy cũ: đóng gói toàn bộ hồ sơ giọng + RVC cá nhân (tự loại trừ API token & model công khai)
npm run export-voices -- --out ~/my-voices-backup.tar.gz

# Máy mới: khôi phục sau khi chạy ./setup.sh
npm run import-voices -- --in ~/my-voices-backup.tar.gz
```

---

## 10 Phong Cách Dựng Sẵn + `/reverse-style`

| # | Mã phong cách (`stylePreset`) | Lõi dựng & Thẩm mỹ | Kênh phù hợp nhất |
| :-: | :--- | :--- | :--- |
| 1 | **`creator-reel-editorial`** *(Mặc định #1)* | **HyperFrames Pro GSAP (`88% Real`)** — tự cắt 5 nhịp khớp voiceover, chữ blur-pop, Warm Serif vàng bơ + Studio light sweep | **IG Reels, TikTok Mỹ phẩm / Lifestyle, FB Reels** |
| 2 | **`high-energy-morph`** | **HyperFrames Pro GSAP (`68% Real`)** — màn trập 7 lá, đập màu, viên thuốc morph thành thẻ tiến độ, spring stack & Launch Card | **TikTok Tech & Gen Z, YouTube Shorts, FB Ads** |
| 3 | **`quiet-luxury`** | Remotion (`90% Real`) — Champagne ấm, viền vàng `1px`, *Cormorant Garamond* | Instagram Reels, Pinterest |
| 4 | **`apple-minimalist`** | Remotion (`75% Real`) — thẻ kính mờ Bento-grid, chuyển động êm | YouTube Shorts, FB Reels |
| 5 | **`real-native-ugc`** | Remotion (`95% Real`) — full-screen jump-cut, nhãn TikTok tự nhiên, chỉ giọng thật | TikTok Organic, Reels Feed |
| 6 | **`warm-analog-film`** | Remotion (`85% Real`) — Kodak Portra 35mm, khung `REC`, Polaroid | IG Reels, TikTok Lifestyle |
| 7 | **`clean-clinical`** | Remotion (`65% Real`) — đường chỉ điểm chi tiết, thanh chỉ số phòng lab | TikTok Skincare, FB Ads |
| 8 | **`bold-editorial-zine`** | Remotion (`50% Real`) — Cobalt × Acid Lime, giấy xé, Halftone | TikTok Gen Z, Shorts |
| 9 | **`blueprint-xray`** | Remotion (`75% Real`) — tia laser chuyển cảnh quay thật sang CAD Blueprint | YouTube Shorts, TikTok Tech & Home |
| 10 | **`kinetic-launch`** | Remotion (`70% Real`) — chữ lớn trắng sứ / đen tuyền đập xen kẽ macro | Facebook Reels, YouTube Shorts |
| + | **Custom (`/reverse-style`)** | Bóc tách bảng màu, nhịp cắt & bố cục từ bất kỳ video mẫu nào thành preset dùng lại | Mọi kênh social |

---

## Kết nối AI Clients qua MCP (Claude · Gemini · ChatGPT)
Mở tab **MCP Connections** ngay tại `http://127.0.0.1:17510` để copy cấu hình 1-click cho Claude Desktop / Claude Code, Gemini / Antigravity, hoặc tạo Bearer Token bảo mật cho ChatGPT Remote MCP Connector. Xem chi tiết ranh giới bản quyền trong [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
