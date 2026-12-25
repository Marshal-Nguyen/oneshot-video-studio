---
name: oneshot-organic-video
description: Portable Hybrid Agent-Director workflow to turn 1 one-shot product video into multi-channel organic TikTok/Reels/Shorts variants across 8 built-in visual design presets (Quiet Luxury, Apple Minimalist, Real Native UGC, Warm Analog Film, Clean Clinical, Bold Editorial Zine, Blueprint X-Ray, Kinetic Launch) plus any custom styles learned via `/reverse-style`.
---

# One-Shot Organic Video Studio (Portable 8-Style + Custom Style System)

Act as **Creative Director + Visual QC**: analyze the user's one-shot video, align on which **Visual Design Preset(s)** fit their target social channels (from the 8 built-in presets or any saved custom style in `custom-styles/*.json`), craft authentic review scripts, optionally generate transparent stickers, and delegate deterministic rendering + `-14 LUFS` audio mixing + editable Concat project export to this plugin's self-contained runner.

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
```

---

## 8 Built-In Visual Design Presets (`variant.stylePreset`) + Custom Styles

Run `node "$STUDIO_DIR/dist/runner.js" styles` to see all 8 built-in styles plus any user-learned custom presets in `custom-styles/*.json`.

| `stylePreset` | Visual Aesthetic & Footage Ratio | Best Social Channels & Niches | Auto Audio Profile | Optional Sticker PNG |
| :--- | :--- | :--- | :--- | :--- |
| **`quiet-luxury`** | **Quiet Luxury / Vogue Editorial** (`90% Real`): warm champagne grade, `1px` gold frame, *Cormorant Garamond* whisper serif, silky crossfades | **IG Reels · Pinterest** — Beauty, perfume, jewelry, decor | `luxury_ambient.wav` + subtle `sparkle` | No |
| **`apple-minimalist`** | **Apple / Minimalist Studio** (`75% Real`): clean natural footage, frosted glass Bento spec cards (`blur(24px)`), crisp sans-serif | **YouTube Shorts · FB Reels · IG** — Tech, smart home, skincare, gifts | `minimal_studio.wav` + `click`/`pop` | No |
| **`real-native-ugc`** | **Real Native UGC / Creator Diary** (`95% Real`): raw full-screen footage, brisk jump-cuts, native TikTok white pill hook, soft-shadow captions | **TikTok Organic · Reels Feed** — Authentic reviews, ad-averse feeds | **Pure voice only** (zero BGM, zero fake SFX) | No |
| **`warm-analog-film`** | **Warm Lifestyle / Kodak Portra 35mm** (`85% Real`): warm film grade, delicate grain, `REC · PORTRA 400`, creamy Polaroid frame | **IG Reels · TikTok Lifestyle** — Coffee/matcha, kitchen, fashion, pets | `luxury_ambient.wav` + shutter `click` | No |
| **`clean-clinical`** | **Clean Clinical / Dermatology Proof** (`65% Real`): sterile lab header, teal pointer line to product detail, split-screen + metric bar | **TikTok Skincare · FB Ads · Shorts** — Skincare, health, ergonomics | `minimal_studio.wav` + `click`/`pop`/`sparkle` | Yes (clean translucent illustration) |
| **`bold-editorial-zine`** | **Bold Editorial Zine Collage** (`50% Real`): Cobalt blueprint × Acid Lime breather, torn paper edges, bold 3-tier type, Halftone stickers | **TikTok Gen Z · Shorts** — Gaming, PC/gadgets, pattern-interrupt warnings | `demo_upbeat.wav` + punchy `impact`/`whoosh`/`pop` | Yes (B&W Halftone torn-paper cutout) |
| **`blueprint-xray`** | **Technical Blueprint / X-Ray Scan** (`75% Real`): glowing cyan laser wipe sweeps real footage into architectural Cobalt CAD schematic + spec callouts, then scans back to real footage | **YouTube Shorts · TikTok Tech & Home** — Appliances, beauty devices, lamps, gadgets | `minimal_studio.wav` + scanner `whoosh`/`click`/`sparkle` | Yes (CAD / X-Ray schematic PNG) |
| **`kinetic-launch`** | **Kinetic Typography Launch Film** (`70% Real`): monochrome porcelain white / obsidian black bold kinetic title beats alternating with razor-sharp product macro shots (readable muted) | **Facebook Reels · YouTube Shorts · IG** — New product launches, conversion ads | `minimal_studio.wav` + rhythmic `impact`/`click` | No |

*Want a 9th style cloned from a viral TikTok/Reel?* Use the companion **`reverse-style`** skill in this same plugin (`node "$STUDIO_DIR/dist/runner.js" reverse --ref <video.mp4> --name <my-style> --save`).

---

## Preflight (Run Once per Session)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" doctor
```

Check:
- `ffmpeg` & `ffprobe` are `true`.
- `concat.installed`: `true` builds editable `concat-project/` via Concat `v0.2.14+`; `false` automatically uses the FFmpeg fallback (all 8 + custom styles still work identically!).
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
