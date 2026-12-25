# One-Shot Video Studio v3.0 (Studio Web UI + Universal MCP Server + 10 Styles)

**Compositor-style Local Video Studio** kết nối **Claude (Desktop/Code), Gemini (Antigravity), và ChatGPT (Remote MCP Connector)** vào **một ứng dụng Studio duy nhất** chạy cục bộ tại `http://127.0.0.1:17510`.

- **Universal MCP Server (15 Tools + 5 Resources):** AI có thể xem thư viện 10 phong cách kèm video mẫu, viết kịch bản, gọi Voice Studio, dựng nhiều biến thể video `9:16` (`-14 LUFS`), và đồng bộ tiến độ **real-time** lên giao diện Studio.
- **Style Library có video mẫu 9:16:** Xem trước trực quan từng thể loại edit (hover để phát video mẫu, copy prompt MCP, hoặc tạo thêm phong cách mới bằng `/reverse-style`).
- **1-Click Voice Swap (2-Tier):** Đổi giọng đọc mới theo đúng kịch bản cũ (hoặc sửa nhẹ kịch bản) ngay trên UI hoặc qua MCP:
  - **Tier 1 — Fast Re-Mux (`~3s`):** Giữ nguyên luồng video gốc (`-c:v copy`), nén/giãn nhịp thông minh trong ngưỡng giữ thanh điệu tiếng Việt (`±10%`), tự mix lại BGM + SFX chuẩn `-14 LUFS`, tạo nhánh `v1-voice-2` để so sánh A/B.
  - **Tier 2 — Smart Re-Sync (`~25s`):** Tự động re-sync nhịp cắt và phụ đề khi kịch bản đổi hoặc thời lượng giọng lệch vượt ngưỡng.

---

## 10 Phong Cách Dựng Sẵn + `/reverse-style`

| # | Mã phong cách (`stylePreset`) | Lõi dựng & Thẩm mỹ | Kênh phù hợp nhất | Âm thanh mặc định |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`creator-reel-editorial`** *(Mặc định #1)* | **HyperFrames Pro GSAP (`88% Real`)** — tự cắt 5 nhịp khớp khoảng nghỉ voiceover, punch-in camera, chữ blur-pop tự do, Warm Serif vàng bơ + Studio light sweep, chuẩn khung an toàn IG/TikTok | **IG Reels, TikTok Mỹ phẩm / Lifestyle, FB Reels** | Nhạc Ambient + SFX cắt nhịp chuẩn |
| 2 | **`high-energy-morph`** | **HyperFrames Pro GSAP (`68% Real`)** — màn trập 7 lá mở cảnh, đập màu tràn khung, viên thuốc morph thành thẻ đo tiến độ, tab so sánh, spring stack & Launch End Card | **TikTok Tech & Gen Z, YouTube Shorts, FB Ads** | Nhạc 128 BPM + 10 SFX nhịp nhanh |
| 3 | **`quiet-luxury`** | Remotion — sang trọng kiểu Vogue/Aesop (`90% Real`), màu Champagne ấm, viền vàng `1px`, *Cormorant Garamond* | Instagram Reels, Pinterest | Nhạc Ambient dịu + `sparkle` nhẹ |
| 4 | **`apple-minimalist`** | Remotion — sạch sẽ, hiện đại (`75% Real`), thẻ kính mờ Bento-grid, chuyển động êm | YouTube Shorts, FB Reels | Nhạc Studio tối giản + `click`/`pop` |
| 5 | **`real-native-ugc`** | Remotion — chân thực nhất (`95% Real`), 100% full-screen, jump-cut nhanh, nhãn kiểu TikTok | TikTok Organic, Reels Feed | **Chỉ giọng thật** (không nhạc nền) |
| 6 | **`warm-analog-film`** | Remotion — ấm áp Kodak Portra 35mm (`85% Real`), hạt phim nhẹ, khung ngắm `REC`, ảnh Polaroid giấy kem | IG Reels, TikTok Lifestyle | Nhạc Ambient ấm + tiếng bấm máy |
| 7 | **`clean-clinical`** | Remotion — chuyên gia phòng lab (`65% Real`), đường chỉ điểm chi tiết, chia đôi màn hình + thanh chỉ số | TikTok Skincare, FB Ads | Nhạc Studio sạch + SFX kiểm chứng |
| 8 | **`bold-editorial-zine`** | Remotion — năng lượng cao (`50% Real`), Cobalt × Acid Lime, giấy xé, sticker Halftone | TikTok Gen Z, Shorts | Nhạc sôi động + 6 SFX mạnh |
| 9 | **`blueprint-xray`** | Remotion — bản vẽ kỹ thuật X-Ray (`75% Real`), tia laser chuyển cảnh quay thật sang CAD Blueprint | YouTube Shorts, TikTok Tech & Home | Nhạc Studio + SFX laser quét |
| 10 | **`kinetic-launch`** | Remotion — nhịp chữ lớn trắng sứ / đen tuyền đập xen kẽ macro sản phẩm thật | Facebook Reels, YouTube Shorts | Nhạc Studio + nhịp `impact`/`click` |
| + | **Custom (`/reverse-style`)** | Tự bóc tách bảng màu, nhịp cắt, bố cục từ bất kỳ video TikTok/Reels mẫu nào và lưu vào `custom-styles/<id>.json` | Mọi kênh social | Tự chọn theo nhịp video mẫu |

---

## Cài đặt & Khởi chạy Studio trong 3 phút

### 1. Yêu cầu môi trường
- **Node.js >= 22** (`brew install node@22`) — dùng sẵn `node:sqlite` built-in, không cần cài native database.
- **FFmpeg** (`brew install ffmpeg`)
- **HyperFrames CLI** (cho 2 phong cách Pro `creator-reel-editorial` & `high-energy-morph`): `npx skills add heygen-com/hyperframes` hoặc `npm i -g hyperframes`
- *(Khuyến nghị trên macOS)* **Concat.app (`v0.2.14+`)** để xuất kèm `concat-project/` chỉnh tay. *(Chưa cài sẽ tự dùng FFmpeg fallback.)*
- *(Tuỳ chọn giọng AI)* **Voice Studio** chạy tại `http://127.0.0.1:17493`. *(Hoặc upload/truyền file audio thu sẵn.)*

### 2. Cài đặt 1 lệnh & Mở Studio Web UI
```bash
git clone https://github.com/Marshal-Nguyen/oneshot-video-studio.git
cd oneshot-video-studio
./setup.sh

# Khởi chạy Studio UI + Universal MCP Server tại http://127.0.0.1:17510
npm run studio -- --open
```

---

## Kết nối AI Clients qua MCP (Claude · Gemini · ChatGPT)

Mở mục **MCP Connections** ngay trong giao diện `http://127.0.0.1:17510` để copy cấu hình 1-click:

### 1. Claude Desktop / Claude Code (`stdio` tự bật daemon)
```json
{
  "mcpServers": {
    "oneshot-video-studio": {
      "command": "node",
      "args": ["/path/to/oneshot-video-studio/dist/mcp/stdio.js", "--client", "claude"]
    }
  }
}
```
Hoặc với Claude Code CLI (HTTP trực tiếp):
```bash
claude mcp add --transport http oneshot-video-studio http://127.0.0.1:17510/mcp
```

### 2. Gemini / Antigravity (`stdio` hoặc Streamable HTTP)
```json
{
  "mcpServers": {
    "oneshot-video-studio": {
      "command": "node",
      "args": ["/path/to/oneshot-video-studio/dist/mcp/stdio.js", "--client", "gemini"]
    }
  }
}
```

### 3. ChatGPT Remote MCP Connector (HTTPS + Bearer Token)
1. Trong **MCP Connections → ChatGPT**, tạo **Bearer Token** bảo mật (lưu hash SHA-256 trong SQLite, từ chối mọi request từ ngoài `localhost` không có token).
2. Mở tunnel HTTPS tới cổng cục bộ:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:17510
   ```
3. Nhập `https://<tunnel-domain>/mcp` và header `Authorization: Bearer <token>` vào ChatGPT Connector.

---

## Danh sách 15 MCP Tools
- **Discovery:** `studio_doctor`, `list_styles`, `get_style_sample`, `list_voices`
- **Production:** `prepare_source`, `generate_voice`, `create_video_batch`, `reverse_style`
- **Monitoring:** `get_job_status`, `wait_for_job`, `cancel_job`
- **Review & Voice Swap:** `list_projects`, `get_project_outputs`, `swap_variant_voice`, `set_variant_approval`
