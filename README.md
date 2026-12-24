# One-Shot Video Studio (Antigravity Plugin · 6 Phong Cách Đa Kênh)

Biến **1 video one-shot sản phẩm** thành nhiều biến thể video dọc `1080×1920` chuẩn `-14 LUFS` theo **6 phong cách thiết kế chuyên biệt** cho từng nền tảng (TikTok, Instagram Reels, YouTube Shorts, Pinterest, Facebook Reels):

| # | Mã phong cách (`stylePreset`) | Thẩm mỹ & Tỉ lệ thật/đồ họa | Kênh phù hợp nhất | Âm thanh mặc định |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`quiet-luxury`** | Sang trọng kiểu Vogue/Aesop (`90% Real`) — màu Champagne ấm, viền vàng `1px`, *Cormorant Garamond* | Instagram Reels, Pinterest | Nhạc Ambient dịu + `sparkle` nhẹ |
| 2 | **`apple-minimalist`** | Sạch sẽ, hiện đại (`75% Real`) — thẻ kính mờ Bento-grid, chuyển động êm | YouTube Shorts, FB Reels | Nhạc Studio tối giản + `click`/`pop` |
| 3 | **`real-native-ugc`** | Chân thực nhất (`95% Real`) — 100% full-screen, jump-cut nhanh, nhãn kiểu TikTok | TikTok Organic, Reels Feed | **Chỉ giọng thật** (không nhạc nền) |
| 4 | **`warm-analog-film`** | Ấm áp Kodak Portra 35mm (`85% Real`) — hạt phim nhẹ, khung ngắm `REC`, ảnh Polaroid giấy kem | IG Reels, TikTok Lifestyle | Nhạc Ambient ấm + tiếng bấm máy |
| 5 | **`clean-clinical`** | Chuyên gia phòng lab (`65% Real`) — đường chỉ điểm chi tiết, chia đôi màn hình + thanh chỉ số | TikTok Skincare, FB Ads | Nhạc Studio sạch + SFX kiểm chứng |
| 6 | **`bold-editorial-zine`** | Năng lượng cao (`50% Real`) — Cobalt × Acid Lime, giấy xé, sticker Halftone | TikTok Gen Z, Shorts | Nhạc sôi động + 6 SFX mạnh |

---

## Cài đặt nhanh trong 3 phút (Cho đồng nghiệp mới)

### 1. Yêu cầu môi trường
- **Node.js >= 22** (`brew install node@22`)
- **FFmpeg** (`brew install ffmpeg`)
- *(Khuyến nghị trên macOS)* **Concat.app (`v0.2.14+`)** đặt trong `/Applications/Concat.app` — giúp xuất thêm dự án `concat-project/` để mở chỉnh tay. *(Nếu chưa cài Concat hoặc dùng Windows/Linux, hệ thống vẫn tự chạy chế độ FFmpeg fallback bình thường!)*
- *(Tuỳ chọn lồng giọng AI tiếng Việt/Anh)* **Voice Studio** (`voice-studio`) chạy tại `http://127.0.0.1:17493`. *(Nếu bạn tự thu giọng người thật bằng điện thoại, có thể truyền thẳng `voice.file` mà không cần chạy Voice Studio!)*

### 2. Chạy cài đặt 1 lệnh
```bash
cd oneshot-video-studio
chmod +x setup.sh
./setup.sh
```

Lệnh này tự động:
1. Kiểm tra `node >= 22` và `ffmpeg`.
2. Chạy `npm install && npm run build && npm run warmup`.
3. Gắn plugin vào `~/.gemini/config/plugins/oneshot-video-studio` để **Antigravity tự nhận diện skill `oneshot-organic-video`**.
4. Chạy `npm run doctor` báo trạng thái `Concat`, `Voice Studio`, và danh sách giọng đang có trên máy bạn.

### 3. Kết nối Voice Studio (nếu dùng giọng AI tiếng Việt/Anh)
Mở 1 terminal khác và chạy repo `voice-studio`:
```bash
cd /path/to/voice-studio
./start.sh
```
Kiểm tra danh sách giọng sẵn có trên máy bạn:
```bash
curl -sf http://127.0.0.1:17493/v1/audio/voices
```
*(Nếu dùng giọng tiếng Việt Mimvox cho thử nghiệm nội bộ, đặt `"commercialUse": false` trong `plan.json`.)*

---

## Cách sử dụng hàng ngày trong Antigravity

Chỉ cần kéo thả video one-shot vào chat và nhắn tự nhiên, ví dụ:
- *"Dùng skill `oneshot-organic-video`, biến video sản phẩm này thành 2 bản: `quiet-luxury` cho IG Reels và `real-native-ugc` cho TikTok, dùng giọng trong Voice Studio."*
- *"Xuất 3 biến thể `apple-minimalist`, `warm-analog-film` và `clean-clinical`, dùng file thu âm sẵn `/path/to/voice.wav`."*

### Hoặc chạy trực tiếp bằng dòng lệnh (CLI)
```bash
# Xem 6 phong cách
npm run styles

# Kiểm tra môi trường
npm run doctor

# Chạy nhanh 1 lệnh ra nhiều phong cách (dùng giọng thu sẵn hoặc không thoại)
node dist/runner.js auto \
  --input /path/to/oneshot.mp4 \
  --out /path/to/output \
  --product "Tên Sản Phẩm" \
  --styles quiet-luxury,apple-minimalist,real-native-ugc \
  --voice-file /path/to/my-voice.wav
```

---

## Lưu ý về quyền riêng tư & bảo mật
- Toàn bộ video, giọng đọc, font chữ, nhạc nền và SFX chạy **100% cục bộ trên máy bạn**, không gửi video lên bên thứ ba.
- Tự động xóa metadata video (`-map_metadata -1`) và chuẩn hóa âm lượng mạng xã hội **`-14 LUFS / -1.5 dBTP`**.
