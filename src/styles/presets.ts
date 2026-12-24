export const STYLE_PRESET_IDS = [
  "quiet-luxury",
  "apple-minimalist",
  "real-native-ugc",
  "warm-analog-film",
  "clean-clinical",
  "bold-editorial-zine",
] as const;

export type StylePresetId = (typeof STYLE_PRESET_IDS)[number];

export interface StylePresetMeta {
  id: StylePresetId;
  name: string;
  vibe: string;
  footageToMotionRatio: string;
  recommendedChannels: string[];
  recommendedNiches: string[];
  defaultBgmMood: "luxury" | "minimal" | "upbeat" | "none";
  defaultSfxMode: "whisper" | "minimal" | "none" | "shutter" | "clinical" | "punchy";
  supportsStickerAsset: boolean;
}

export const STYLE_PRESETS: Record<StylePresetId, StylePresetMeta> = {
  "quiet-luxury": {
    id: "quiet-luxury",
    name: "Quiet Luxury / Vogue Editorial",
    vibe: "Sang trọng, tĩnh tại, đắt tiền; footage chiếm 90%, viền vàng Champagne 1px, chuyển cảnh hòa tan chậm, serif mảnh",
    footageToMotionRatio: "90% Real / 10% Motion",
    recommendedChannels: ["Instagram Reels", "Pinterest"],
    recommendedNiches: ["Mỹ phẩm cao cấp", "Nước hoa", "Trang sức", "Decor / Gia dụng đẹp"],
    defaultBgmMood: "luxury",
    defaultSfxMode: "whisper",
    supportsStickerAsset: false,
  },
  "apple-minimalist": {
    id: "apple-minimalist",
    name: "Apple / Minimalist Studio",
    vibe: "Sạch sẽ, tinh tế, hiện đại; thẻ kính mờ (frosted glass) Bento-grid trượt mượt, bóng mềm tự nhiên",
    footageToMotionRatio: "75% Real / 25% Motion",
    recommendedChannels: ["YouTube Shorts", "Facebook Reels", "Instagram Reels"],
    recommendedNiches: ["Đồ công nghệ", "Gia dụng thông minh", "Skincare tối giản", "Quà tặng"],
    defaultBgmMood: "minimal",
    defaultSfxMode: "minimal",
    supportsStickerAsset: false,
  },
  "real-native-ugc": {
    id: "real-native-ugc",
    name: "Real Native UGC / Creator Diary",
    vibe: "Thật nhất, không giống quảng cáo; 95% footage gốc full-screen, cắt jump-cut tự nhiên, nhãn kiểu tự gõ TikTok, không nhạc nền ồn",
    footageToMotionRatio: "95% Real / 5% Motion",
    recommendedChannels: ["TikTok Organic", "Instagram Reels Feed"],
    recommendedNiches: ["Mọi ngành hàng cần tin cậy cao", "Review đời thường", "Sản phẩm giải quyết nỗi đau"],
    defaultBgmMood: "none",
    defaultSfxMode: "none",
    supportsStickerAsset: false,
  },
  "warm-analog-film": {
    id: "warm-analog-film",
    name: "Warm Lifestyle / Kodak Portra 35mm",
    vibe: "Ấm áp, giàu cảm xúc, hơi thở vlog phim 35mm; hạt phim nhẹ, khung ngắm REC Portra 400, chuyển khung ảnh Polaroid giấy kem",
    footageToMotionRatio: "85% Real / 15% Motion",
    recommendedChannels: ["Instagram Reels", "TikTok Lifestyle"],
    recommendedNiches: ["Cà phê / Matcha", "Đồ bếp", "Thời trang", "Chăm sóc cá nhân", "Thú cưng"],
    defaultBgmMood: "luxury",
    defaultSfxMode: "shutter",
    supportsStickerAsset: false,
  },
  "clean-clinical": {
    id: "clean-clinical",
    name: "Clean Clinical / Dermatology Proof",
    vibe: "Chuyên gia, minh bạch bằng số liệu; đường chỉ điểm chính xác, chia đôi màn hình phòng lab + đồ họa minh họa sạch + thanh chỉ số",
    footageToMotionRatio: "65% Real / 35% Motion",
    recommendedChannels: ["TikTok Skincare", "Facebook Reels", "YouTube Shorts"],
    recommendedNiches: ["Skincare / Serum", "Sức khỏe", "Công thái học", "Thiết bị chăm sóc cơ thể"],
    defaultBgmMood: "minimal",
    defaultSfxMode: "clinical",
    supportsStickerAsset: true,
  },
  "bold-editorial-zine": {
    id: "bold-editorial-zine",
    name: "Bold Editorial Zine Collage",
    vibe: "Năng lượng cao, dừng cuộn gắt; Cobalt kẻ lưới × Vàng chanh Acid Lime, giấy xé, sticker Halftone cắt dán từ Nano Banana",
    footageToMotionRatio: "50% Real / 50% Motion",
    recommendedChannels: ["TikTok Gen Z", "YouTube Shorts"],
    recommendedNiches: ["PC / Gaming", "Gadget", "Nội dung cảnh báo / bóc tách sự thật"],
    defaultBgmMood: "upbeat",
    defaultSfxMode: "punchy",
    supportsStickerAsset: true,
  },
};
