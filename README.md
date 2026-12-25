# One-Shot Video Studio v2.0 (HyperFrames Pro + Remotion · 10 Phong Cách + Reverse-Style)

Biến **1 video one-shot sản phẩm** thành nhiều biến thể video dọc `1080×1920` chuẩn `-14 LUFS` với **lõi dựng kép HyperFrames Pro GSAP (mặc định mới) + Remotion** gồm **10 phong cách thiết kế dựng sẵn** + **cơ chế `/reverse-style` tự học thêm phong cách mới từ bất kỳ video viral nào**:

| # | Mã phong cách (`stylePreset`) | Lõi dựng & Thẩm mỹ | Kênh phù hợp nhất | Âm thanh mặc định |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`creator-reel-editorial`** *(Mặc định #1)* | **HyperFrames Pro GSAP (`88% Real`)** — tự cắt 5 nhịp khớp đúng khoảng nghỉ voiceover, punch-in camera, chữ blur-pop tự do không đóng hộp, 3 sắc thái (Bold Kinetic → Cool Girl Warm Serif vàng bơ + thẻ video nổi → Cool Dude Studio ánh sáng quét chéo), chuẩn khung an toàn IG/TikTok | **IG Reels, TikTok Mỹ phẩm / Lifestyle, FB Reels** | Nhạc Ambient + SFX cắt nhịp chuẩn |
| 2 | **`high-energy-morph`** | **HyperFrames Pro GSAP (`68% Real`)** — màn trập 7 lá mở cảnh, đập màu tràn khung, viên thuốc tự biến hình theo cú click chuột thành thẻ đo tiến độ, tab co giãn so sánh, chồng thẻ bung lò xo & Launch End Card | **TikTok Tech & Gen Z, YouTube Shorts, FB Ads** | Nhạc 128 BPM + 10 SFX nhịp nhanh |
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

## Cài đặt nhanh trong 3 phút

### 1. Yêu cầu môi trường
- **Node.js >= 22** (`brew install node@22`)
- **FFmpeg** (`brew install ffmpeg`)
- **HyperFrames CLI** (cho 2 phong cách Pro `creator-reel-editorial` & `high-energy-morph`): cài 1 lệnh bằng `npx skills add heygen-com/hyperframes` hoặc `npm i -g hyperframes`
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

1. **Dựng video từ 1 clip one-shot với lõi HyperFrames Pro mới:**
   > *"Dùng skill `oneshot-organic-video`, xuất 2 bản từ video này: `creator-reel-editorial` cho IG/TikTok mỹ phẩm và `high-energy-morph` cho Shorts."*
2. **Học thêm phong cách mới từ bất kỳ video viral nào (`/reverse-style`):**
   > *"Dùng skill `reverse-style`, học phong cách từ video TikTok mẫu này rồi lưu thành preset `luxury-cafe` để áp lên sản phẩm của tôi."*

### Hoặc chạy trực tiếp bằng CLI
```bash
# Xem toàn bộ 10 phong cách (HyperFrames Pro + Remotion) + các phong cách custom đã lưu
npm run styles

# Kiểm tra hệ thống (HyperFrames CLI, Concat, Voice Studio, FFmpeg)
npm run doctor

# Học phong cách mới từ video mẫu và lưu vĩnh viễn vào custom-styles/
node dist/runner.js reverse --ref /path/to/viral-sample.mp4 --name my-viral-style --save

# Xuất nhanh bằng lõi dựng HyperFrames Pro mới (tự cắt nhịp theo voiceover + -14 LUFS!)
node dist/runner.js auto \
  --input /path/to/oneshot.mp4 \
  --out /path/to/output \
  --product "Tên Sản Phẩm" \
  --styles creator-reel-editorial,high-energy-morph \
  --voice-file /path/to/my-voice.wav \
  --script "Thật ra hồi đầu mình hơi ngại kem mắt, vì sợ bí da với cay mắt. Nhưng tuýp này chấm 3 hạt nhỏ xíu dưới mí, vỗ nhẹ vài giây là thấm ráo luôn."
```
