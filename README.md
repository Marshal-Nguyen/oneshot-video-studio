# One-Shot Video Studio (Antigravity Plugin · 8 Phong Cách + Reverse-Style)

Biến **1 video one-shot sản phẩm** thành nhiều biến thể video dọc `1080×1920` chuẩn `-14 LUFS` theo **8 phong cách thiết kế dựng sẵn** + **cơ chế `/reverse-style` tự học thêm phong cách mới từ bất kỳ video viral nào**:

| # | Mã phong cách (`stylePreset`) | Thẩm mỹ & Tỉ lệ thật/đồ họa | Kênh phù hợp nhất | Âm thanh mặc định |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`quiet-luxury`** | Sang trọng kiểu Vogue/Aesop (`90% Real`) — màu Champagne ấm, viền vàng `1px`, *Cormorant Garamond* | Instagram Reels, Pinterest | Nhạc Ambient dịu + `sparkle` nhẹ |
| 2 | **`apple-minimalist`** | Sạch sẽ, hiện đại (`75% Real`) — thẻ kính mờ Bento-grid, chuyển động êm | YouTube Shorts, FB Reels | Nhạc Studio tối giản + `click`/`pop` |
| 3 | **`real-native-ugc`** | Chân thực nhất (`95% Real`) — 100% full-screen, jump-cut nhanh, nhãn kiểu TikTok | TikTok Organic, Reels Feed | **Chỉ giọng thật** (không nhạc nền) |
| 4 | **`warm-analog-film`** | Ấm áp Kodak Portra 35mm (`85% Real`) — hạt phim nhẹ, khung ngắm `REC`, ảnh Polaroid giấy kem | IG Reels, TikTok Lifestyle | Nhạc Ambient ấm + tiếng bấm máy |
| 5 | **`clean-clinical`** | Chuyên gia phòng lab (`65% Real`) — đường chỉ điểm chi tiết, chia đôi màn hình + thanh chỉ số | TikTok Skincare, FB Ads | Nhạc Studio sạch + SFX kiểm chứng |
| 6 | **`bold-editorial-zine`** | Năng lượng cao (`50% Real`) — Cobalt × Acid Lime, giấy xé, sticker Halftone | TikTok Gen Z, Shorts | Nhạc sôi động + 6 SFX mạnh |
| 7 | **`blueprint-xray`** | **Bản vẽ kỹ thuật X-Ray (`75% Real`)** — tia quét laser chuyển cảnh quay thật sang CAD Blueprint lộ cấu tạo rồi quét về cảnh thật | YouTube Shorts, TikTok Tech & Home | Nhạc Studio + SFX laser quét |
| 8 | **`kinetic-launch`** | **Kinetic Typography Launch (`70% Real`)** — nhịp chữ lớn trắng sứ / đen tuyền đập theo nhịp xen kẽ macro sản phẩm thật (đọc rõ cả khi tắt tiếng) | Facebook Reels, YouTube Shorts | Nhạc Studio + nhịp `impact`/`click` |
| + | **Custom (`/reverse-style`)** | Tự bóc tách bảng màu, nhịp cắt, bố cục từ bất kỳ video TikTok/Reels mẫu nào và lưu vào `custom-styles/<id>.json` | Mọi kênh social | Tự chọn theo nhịp video mẫu |

---

## Cài đặt nhanh trong 3 phút

### 1. Yêu cầu môi trường
- **Node.js >= 22** (`brew install node@22`)
- **FFmpeg** (`brew install ffmpeg`)
- *(Khuyến nghị trên macOS)* **Concat.app (`v0.2.14+`)** tải tại [Concat Releases](https://github.com/jub0t/Concat/releases) và kéo vào `/Applications` — tự xuất kèm `concat-project/` để chỉnh tay. *(Nếu chưa cài hoặc dùng Windows/Linux, hệ thống tự chuyển sang chế độ FFmpeg fallback bình thường.)*
- *(Tuỳ chọn giọng AI)* **Voice Studio** chạy tại `http://127.0.0.1:17493`. *(Hoặc truyền thẳng file giọng thu sẵn `voice.file`.)*

### 2. Chạy cài đặt 1 lệnh
```bash
git clone https://github.com/Marshal-Nguyen/oneshot-video-studio.git
cd oneshot-video-studio
./setup.sh
```

Lệnh này tự động cài `npm`, build TypeScript, warm-up Remotion, gắn plugin vào `~/.gemini/config/plugins/oneshot-video-studio` (cung cấp 2 skill `oneshot-organic-video` và `reverse-style`) và chạy `npm run doctor`.

---

## Cách sử dụng hàng ngày trong Antigravity

1. **Dựng video từ 1 clip one-shot với các phong cách có sẵn:**
   > *"Dùng skill `oneshot-organic-video`, xuất 3 bản từ video này: `quiet-luxury` cho IG, `blueprint-xray` cho Shorts và `kinetic-launch` cho Facebook."*
2. **Học thêm phong cách mới từ bất kỳ video viral nào (`/reverse-style`):**
   > *"Dùng skill `reverse-style`, học phong cách từ video TikTok mẫu này rồi lưu thành preset `luxury-cafe` để áp lên sản phẩm của tôi."*

### Hoặc chạy trực tiếp bằng CLI
```bash
# Xem toàn bộ 8 phong cách + các phong cách custom đã lưu
npm run styles

# Học phong cách mới từ video mẫu và lưu vĩnh viễn vào custom-styles/
node dist/runner.js reverse --ref /path/to/viral-sample.mp4 --name my-viral-style --save

# Xuất nhanh nhiều phong cách (kể cả phong cách custom vừa học!)
node dist/runner.js auto \
  --input /path/to/oneshot.mp4 \
  --out /path/to/output \
  --product "Tên Sản Phẩm" \
  --styles blueprint-xray,kinetic-launch,my-viral-style \
  --voice-file /path/to/my-voice.wav
```
