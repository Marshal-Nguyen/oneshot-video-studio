---
name: oneshot-organic-video
description: Portable Hybrid Agent-Director workflow (v3.0 — Studio Web UI + Universal MCP Server + HyperFrames Pro GSAP + Remotion) turning 1 one-shot product video into multi-channel organic TikTok/Reels/Shorts variants across 10 built-in visual presets — headlined by Creator Reel Editorial and High-Energy Morph — with 1-Click 2-Tier Voice Swap and /reverse-style.
---

# One-Shot Organic Video Studio v3.0 (Studio UI + Universal MCP + 10 Styles)

Act as **Creative Director + Visual QC**: analyze the user's one-shot video, pick the right **Visual Design Preset(s)** (preferring **`creator-reel-editorial`** for Beauty/Skincare/Lifestyle/Organic Reviews and **`high-energy-morph`** for Tech/Gadgets/Conversion Launches), craft authentic review scripts, and delegate deterministic rendering + `-14 LUFS` audio mixing + editable Concat project export to this plugin's Studio MCP Server (preferred — updates `http://127.0.0.1:17510` live for user preview, download & 1-click Voice Swap!) or CLI runner.

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
```

### MCP Mode (Preferred when `oneshot-video-studio` MCP is connected)
Use the 15 Studio MCP tools (`list_styles`, `list_voices`, `prepare_source`, `create_video_batch`, `wait_for_job`, `get_project_outputs`, `swap_variant_voice`, `reverse_style`) so every project, variant, and voice swap appears live in the Studio Web UI at `http://127.0.0.1:17510`. Start the Studio daemon with `npm run studio -- --open` inside `$STUDIO_DIR` if not running.

---

## 10 Built-In Visual Design Presets (`variant.stylePreset`) + Custom Styles

Run `node "$STUDIO_DIR/dist/runner.js" styles` to see all 10 built-in styles plus any user-learned custom presets in `custom-styles/*.json`.

| `stylePreset` | Engine & Visual Aesthetic | Best Social Channels & Niches | Auto Audio Profile | Optional Extras |
| :--- | :--- | :--- | :--- | :--- |
| **`creator-reel-editorial`** *(Default #1)* | **HyperFrames Pro GSAP (`88% Real`)** — 5 dynamic framing cuts synced to exact voiceover pauses, physical camera punch-ins, box-free blur-pop kinetic type, warm editorial italic serif + sparkles `✦` + tilted macro video cards, studio blur-to-focus flash + masked char-by-char serif + diagonal light sweep, IG/TikTok safe-zone locked | **IG Reels · TikTok Beauty · FB Reels** — Skincare, cosmetics, fashion, lifestyle, authentic creator reviews | `luxury_ambient.wav` + cut-synced `whoosh`/`impact`/`pop`/`sparkle` | `styleConfig.cutout: true` for wide talking-head behind-head text |
| **`high-energy-morph`** | **HyperFrames Pro GSAP (`68% Real`)** — 7-slat dark shutter reveal, colour flood + kinetic triplet + iris wipe, one-shape morphing pill → interactive meter card (cursor click), stretching tab comparison, spring stack fan-out → dot flood Launch End Card | **TikTok Tech & Gen Z · Shorts · FB Ads** — Gadgets, smart home, product launches, conversion hooks | `demo_upbeat.wav` + 10 beat-synced SFX (`impact`/`click`/`bloop`/`whoosh`) | Built-in interactive UI morphs |
| **`quiet-luxury`** | **Remotion (`90% Real`)** — warm champagne grade, `1px` gold frame, *Cormorant Garamond* whisper serif, silky crossfades | **IG Reels · Pinterest** — Luxury beauty, perfume, jewelry, decor | `luxury_ambient.wav` + subtle `sparkle` | No |
| **`apple-minimalist`** | **Remotion (`75% Real`)** — clean natural footage, frosted glass Bento spec cards (`blur(24px)`), crisp sans-serif | **YouTube Shorts · FB Reels · IG** — Tech, smart home, skincare, gifts | `minimal_studio.wav` + `click`/`pop` | No |
| **`real-native-ugc`** | **Remotion (`95% Real`)** — raw full-screen footage, brisk jump-cuts, native TikTok white pill hook, soft-shadow captions | **TikTok Organic · Reels Feed** — Authentic reviews, ad-averse feeds | **Pure voice only** (zero BGM, zero fake SFX) | No |
| **`warm-analog-film`** | **Remotion (`85% Real`)** — warm film grade, delicate grain, `REC · PORTRA 400`, creamy Polaroid frame | **IG Reels · TikTok Lifestyle** — Coffee/matcha, kitchen, fashion, pets | `luxury_ambient.wav` + shutter `click` | No |
| **`clean-clinical`** | **Remotion (`65% Real`)** — sterile lab header, teal pointer line to product detail, split-screen + metric bar | **TikTok Skincare · FB Ads · Shorts** — Skincare, health, ergonomics | `minimal_studio.wav` + `click`/`pop`/`sparkle` | Optional sticker PNG |
| **`bold-editorial-zine`** | **Remotion (`50% Real`)** — Cobalt blueprint × Acid Lime breather, torn paper edges, bold 3-tier type, Halftone stickers | **TikTok Gen Z · Shorts** — Gaming, PC/gadgets, pattern-interrupt warnings | `demo_upbeat.wav` + punchy `impact`/`whoosh`/`pop` | Optional Halftone PNG |
| **`blueprint-xray`** | **Remotion (`75% Real`)** — cyan laser wipe sweeps real footage into architectural Cobalt CAD schematic + spec callouts | **YouTube Shorts · TikTok Tech & Home** — Appliances, devices, lamps | `minimal_studio.wav` + scanner `whoosh`/`click`/`sparkle` | Optional schematic PNG |
| **`kinetic-launch`** | **Remotion (`70% Real`)** — monochrome porcelain white / obsidian black kinetic title beats alternating with product macro | **Facebook Reels · YouTube Shorts** — Muted-feed hooks, retargeting | `minimal_studio.wav` + rhythmic `impact`/`click` | No |

*Want another style cloned from any viral TikTok/Reel?* Use the companion **`reverse-style`** skill in this same plugin (`node "$STUDIO_DIR/dist/runner.js" reverse --ref <video.mp4> --name <my-style> --save`).

---

## Preflight (Run Once per Session)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" doctor
```

Check:
- `ffmpeg` & `ffprobe` are `true`.
- `hyperframes.installed`: `true` enables the **v2.0 HyperFrames Pro GSAP engine** (`creator-reel-editorial`, `high-energy-morph`). If `false`, run `npx skills add heygen-com/hyperframes` (or `npm i -g hyperframes`).
- `concat.installed`: `true` builds editable `concat-project/` via Concat `v0.2.14+`; `false` automatically uses the FFmpeg fallback (all 10 + custom styles still work identically!).
- `voiceStudio.running`: lists real voice `id`s on the machine. If offline, either start `voice-studio` (`./start.sh`) or pass a pre-recorded audio file (`voice: { provider: "file", file: "/abs/path/to/recording.wav" }`).

---

## 4-Step Workflow

### Step 1 — Prepare Source (`contact_sheet.jpg` + `analysis.json`)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" prepare \
  --input "<abs-path-to-oneshot.mp4>" \
  --out "<abs-output-dir>" \
  --frames 12
```

Read `<out>/analysis.json` and inspect `<out>/contact_sheet.jpg` via `read_file`.

### Step 2 — Direct Strategy, Optional Sticker Asset & Write `<out>/plan.json`

**MANDATORY BEFORE WRITING SCRIPTS:** Read `references/authentic-review-script-guide.md` in this skill folder (first-person micro-context, 1 honest trade-off / damaging admission, sensory proof visible on screen, zero brochure clichés, qualifying CTA, 10–18 word natural sentences).

- For `clean-clinical`, `bold-editorial-zine`, or `blueprint-xray`, you may optionally generate 1 transparent PNG sticker via any available image generator (`generate_image` with transparent background or `image-generator`) and pass its path in `styleConfig.stickerAsset`.
- Write `<out>/plan.json` with one or more `stylePreset` variants (built-in or custom):

```json
{
  "schemaVersion": 1,
  "source": "/abs/path/to/oneshot.mp4",
  "outDir": "/abs/output/dir",
  "product": "Product Name",
  "dualExport": true,
  "variants": [
    {
      "id": "v1-blueprint",
      "stylePreset": "blueprint-xray",
      "angle": "YouTube Shorts — Technical Blueprint Scan",
      "crf": 16,
      "karaokeKeywords": ["keyword 1", "keyword 2"],
      "styleConfig": {
        "copy": {
          "brandTag": "CAD // PRODUCT SPEC",
          "badge": "LAYER SCAN",
          "hookEyebrow": "TECHNICAL BREAKDOWN",
          "hookHeadline": "Short crisp headline",
          "midLabel": "Cấu trúc hoạt động bên trong",
          "specs": [
            { "title": "SPEC 1", "sub": "Short proof" },
            { "title": "SPEC 2", "sub": "Short proof" }
          ]
        }
      },
      "voice": {
        "provider": "voicebox",
        "language": "vi",
        "speed": 0.98,
        "commercialUse": false,
        "script": "Spoken script...",
        "captionScript": "Clean display script..."
      },
      "shots": [
        { "role": "hook", "start": 0.6, "end": 4.2, "speed": 0.95, "snapToBoundaries": false },
        { "role": "xray", "start": 5.0, "end": 9.8, "speed": 1.0, "snapToBoundaries": false },
        { "role": "result", "start": 13.8, "end": 17.0, "speed": 0.9, "objectPosition": "50% 24%", "snapToBoundaries": false },
        { "role": "close", "start": 18.8, "end": 22.8, "speed": 0.95, "snapToBoundaries": false }
      ]
    }
  ]
}
```

### Step 3 — Render Batch (Staged, Cached, Resumable)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" render --plan "<out>/plan.json" --resume
```

### Step 4 — Visual QC & Surgical Patching (1 Turn)

1. Read `<out>/qc_sheet.png` via `read_file` and check `<out>/manifest.json` (`lufs.outputI` near `-14`, `warnings`, `engine`).
2. Patch any single variant in `plan.json` and re-run `--only <id>`. When Concat is installed, `<out>/<id>/concat-project` is saved for manual fine-tuning in `Concat.app`.

---

## Guardrails

- **Word-Rate Budget:** English `~2.5–3.0 words/sec`; Vietnamese `~3.8–4.5 syllables/sec`.
- **Commercial License Guard:** Default `commercialUse: true` blocks PolyForm-NC Mimvox voices; set `"commercialUse": false` only for internal Vietnamese tests, or use `voice.file` (human voice) for paid ads.
- **Face Framing:** Set `"objectPosition": "50% 24%"` on close-up face shots inside framed layouts so eyes stay centered and uncropped.
- **Audio Overrides:** Each preset auto-applies its tailored BGM + SFX (`real-native-ugc` has zero BGM/SFX). Override anytime with `"bgm": false`, `"bgm": { "file": "...", "volume": 0.1 }`, `"autoSfx": false`, or explicit `"sfx": [...]`.
