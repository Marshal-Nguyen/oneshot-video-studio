import fs from "node:fs";
import path from "node:path";

export const BUILTIN_STYLE_PRESET_IDS = [
  "creator-reel-editorial",
  "high-energy-morph",
  "quiet-luxury",
  "apple-minimalist",
  "real-native-ugc",
  "warm-analog-film",
  "clean-clinical",
  "bold-editorial-zine",
  "blueprint-xray",
  "kinetic-launch",
] as const;

export type BuiltinStylePresetId = (typeof BUILTIN_STYLE_PRESET_IDS)[number];

/** Backwards-compatible alias for all 10 built-in presets */
export const STYLE_PRESET_IDS = BUILTIN_STYLE_PRESET_IDS;
export type StylePresetId = BuiltinStylePresetId | (string & {});

export interface StylePresetMeta {
  id: string;
  name: string;
  vibe: string;
  engine?: "hyperframes" | "remotion";
  footageToMotionRatio: string;
  recommendedChannels: string[];
  recommendedNiches: string[];
  defaultBgmMood: "luxury" | "minimal" | "upbeat" | "none";
  defaultSfxMode: "whisper" | "minimal" | "none" | "shutter" | "clinical" | "punchy" | "scanner" | "kinetic" | "editorial" | "morph";
  supportsStickerAsset: boolean;
  isCustom?: boolean;
}

export interface CustomStyleRecipe {
  id: string;
  name: string;
  description?: string;
  sourceReference?: string;
  recommendedChannels?: string[];
  palette: {
    bg: string;
    surface: string;
    text: string;
    accent: string;
    muted?: string;
    captionBg?: string;
    captionText?: string;
    captionHighlight?: string;
  };
  typography: {
    headingFont: "sans" | "display" | "serifLuxury" | "serifEditorial" | "mono";
    captionFont?: "sans" | "display" | "serifLuxury" | "serifEditorial" | "mono";
    headingWeight?: number;
    headingItalic?: boolean;
    uppercaseEyebrow?: boolean;
  };
  layout: {
    mode: "fullbleed" | "framed" | "split-bottom" | "polaroid";
    borderStyle?: "none" | "hairline" | "bold-ink" | "glass";
    videoFilter?: string;
    grainOpacity?: number;
    showGrid?: boolean;
    showViewfinder?: boolean;
    transitionMode?: "cut" | "dissolve" | "scan-wipe";
  };
  captionStyle?: {
    bottomPx?: number;
    variant: "whisper" | "pill" | "boxed" | "organic-shadow";
  };
  audio?: {
    bgmMood: "luxury" | "minimal" | "upbeat" | "none";
    bgmVolume?: number;
    sfxMode?: "none" | "whisper" | "minimal" | "punchy" | "scanner" | "kinetic";
  };
}

export const STYLE_PRESETS: Record<BuiltinStylePresetId, StylePresetMeta> = {
  "creator-reel-editorial": {
    id: "creator-reel-editorial",
    name: "Creator Reel Editorial (HyperFrames Pro — Khuyên dùng Mỹ phẩm & Lifestyle)",
    vibe: "Lõi dựng HyperFrames GSAP chuẩn editor Reels thật: cắt 5 nhịp khớp đúng khoảng nghỉ voiceover, punch-in camera, chữ blur-pop tự do không đóng hộp, 3 sắc thái chuyển mượt (Bold Kinetic → Cool Girl Warm Serif vàng bơ + thẻ video nghiêng nổi → Cool Dude Studio ánh sáng quét chéo), chuẩn khung an toàn IG/TikTok",
    engine: "hyperframes",
    footageToMotionRatio: "88% Real / 12% Motion",
    recommendedChannels: ["Instagram Reels", "TikTok Organic", "Facebook Reels"],
    recommendedNiches: ["Mỹ phẩm / Skincare", "Thời trang", "Lifestyle", "Review chân thực cao cấp"],
    defaultBgmMood: "luxury",
    defaultSfxMode: "editorial",
    supportsStickerAsset: false,
  },
  "high-energy-morph": {
    id: "high-energy-morph",
    name: "High-Energy 128 BPM Morph Launch (HyperFrames Pro — Tech & Chuyển đổi)",
    vibe: "Lõi dựng HyperFrames GSAP nhịp nhanh: màn trập 7 lá mở cảnh, đập màu tràn khung, viên thuốc tự biến hình theo cú click chuột thành thẻ đo tiến độ, thanh tab co giãn so sánh, chồng thẻ bung lò xo & kết màn Launch Card",
    engine: "hyperframes",
    footageToMotionRatio: "68% Real / 32% Motion",
    recommendedChannels: ["TikTok Tech & Gen Z", "YouTube Shorts", "Facebook Reels Ads"],
    recommendedNiches: ["Đồ công nghệ / Gadget", "Gia dụng thông minh", "Ra mắt sản phẩm mới", "Video chốt chuyển đổi"],
    defaultBgmMood: "upbeat",
    defaultSfxMode: "morph",
    supportsStickerAsset: false,
  },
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
  "blueprint-xray": {
    id: "blueprint-xray",
    name: "Technical Blueprint / X-Ray Scan",
    vibe: "Lấy cảm hứng từ chuyển chất liệu kiến trúc Parkour: đang cảnh quay sản phẩm thật → tia quét laser chuyển sang bản vẽ kỹ thuật X-Ray lộ cơ chế bên trong → quét ngược về cảnh thật sắc nét",
    footageToMotionRatio: "75% Real / 25% Motion",
    recommendedChannels: ["YouTube Shorts", "TikTok Tech & Home", "Instagram Reels"],
    recommendedNiches: ["Gia dụng thông minh", "Thiết bị làm đẹp", "Đèn / Phụ kiện bàn làm việc", "Đồ cơ khí / Tech"],
    defaultBgmMood: "minimal",
    defaultSfxMode: "scanner",
    supportsStickerAsset: true,
  },
  "kinetic-launch": {
    id: "kinetic-launch",
    name: "Kinetic Typography Launch Film",
    vibe: "Lấy cảm hứng từ OpenAI Launch Film & HyperFrames: các nhịp chữ lớn tối giản trắng sứ / đen tuyền đập theo nhịp xen kẽ cận cảnh macro sản phẩm thật, cực dễ đọc kể cả khi tắt tiếng",
    footageToMotionRatio: "70% Real / 30% Motion",
    recommendedChannels: ["Facebook Reels", "YouTube Shorts", "Instagram Reels"],
    recommendedNiches: ["Ra mắt sản phẩm mới", "Thương hiệu tối giản", "Chạy chuyển đổi & retargeting"],
    defaultBgmMood: "minimal",
    defaultSfxMode: "kinetic",
    supportsStickerAsset: false,
  },
};

export function normalizeStyleMeta(meta: StylePresetMeta): StylePresetMeta & { engine: "hyperframes" | "remotion" } {
  return { ...meta, engine: meta.engine ?? "remotion" };
}

export function saveCustomStyleRecipe(customStylesDir: string, recipe: CustomStyleRecipe): string {
  fs.mkdirSync(customStylesDir, { recursive: true });
  const target = path.join(customStylesDir, `${recipe.id}.json`);
  const tmp = `${target}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(recipe, null, 2), "utf8");
  fs.renameSync(tmp, target);
  return target;
}

export function deleteCustomStyleRecipe(customStylesDir: string, styleId: string): boolean {
  const target = path.join(customStylesDir, `${styleId}.json`);
  if (!fs.existsSync(target)) return false;
  fs.rmSync(target, { force: true });
  return true;
}

export function loadCustomStyleRecipes(customStylesDir: string): Map<string, CustomStyleRecipe> {
  const map = new Map<string, CustomStyleRecipe>();
  if (!fs.existsSync(customStylesDir)) return map;
  for (const name of fs.readdirSync(customStylesDir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(customStylesDir, name), "utf8")) as CustomStyleRecipe;
      if (parsed && typeof parsed.id === "string" && parsed.palette && parsed.typography && parsed.layout) {
        map.set(parsed.id, parsed);
      }
    } catch {
      // skip malformed recipe
    }
  }
  return map;
}
