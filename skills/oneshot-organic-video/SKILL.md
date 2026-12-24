---
name: oneshot-organic-video
description: Portable Hybrid Agent-Director workflow to turn 1 one-shot product video into multi-channel organic TikTok/Reels/Shorts variants across 6 selectable visual design presets (Quiet Luxury, Apple Minimalist, Real Native UGC, Warm Analog Film, Clean Clinical Proof, Bold Editorial Zine) using Voice Studio or pre-recorded audio, Remotion, Concat (when installed), and FFmpeg fallback.
---

# One-Shot Organic Video Studio (Portable 6-Style System)

Act as **Creative Director + Visual QC**: analyze the user's one-shot video, align on which of the **6 Visual Design Presets** fit their target social channels, craft authentic review scripts, optionally generate transparent stickers (`image-generator` / Nano Banana), and delegate deterministic rendering + `-14 LUFS` audio mixing + editable Concat project export to this plugin's self-contained runner.

All commands use the portable plugin root (works on any machine after `./setup.sh`):

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
```

---

## 6 Built-In Visual Design Presets (`variant.stylePreset`)

When the user provides a one-shot product video without specifying styles, **propose or ask which style(s) fit their channels** — they can mix multiple presets in one `plan.json`:

| `stylePreset` | Visual Aesthetic & Footage Ratio | Best Social Channels & Niches | Auto Audio Profile | Optional Sticker PNG |
| :--- | :--- | :--- | :--- | :--- |
| **`quiet-luxury`** | **Quiet Luxury / Vogue Editorial** (`90% Real`): warm champagne grade, `1px` gold frame, *Cormorant Garamond* whisper serif, silky crossfades | **IG Reels · Pinterest** — Beauty, perfume, jewelry, decor | `luxury_ambient.wav` + subtle `sparkle` | No |
| **`apple-minimalist`** | **Apple / Minimalist Studio** (`75% Real`): clean natural footage, frosted glass Bento spec cards (`blur(24px)`), crisp sans-serif | **YouTube Shorts · FB Reels · IG** — Tech, smart home, skincare, gifts | `minimal_studio.wav` + `click`/`pop` | No |
| **`real-native-ugc`** | **Real Native UGC / Creator Diary** (`95% Real`): raw full-screen footage, brisk jump-cuts, native TikTok white pill hook, soft-shadow captions | **TikTok Organic · Reels Feed** — Authentic reviews, ad-averse feeds | **Pure voice only** (zero BGM, zero fake SFX) | No |
| **`warm-analog-film`** | **Warm Lifestyle / Kodak Portra 35mm** (`85% Real`): warm film grade, delicate grain, `REC · PORTRA 400`, creamy Polaroid frame | **IG Reels · TikTok Lifestyle** — Coffee/matcha, kitchen, fashion, pets | `luxury_ambient.wav` + shutter `click` | No |
| **`clean-clinical`** | **Clean Clinical / Dermatology Proof** (`65% Real`): sterile lab header, teal pointer line to product detail, split-screen + metric bar | **TikTok Skincare · FB Ads · Shorts** — Skincare, health, ergonomics | `minimal_studio.wav` + `click`/`pop`/`sparkle` | Yes (clean translucent illustration) |
| **`bold-editorial-zine`** | **Bold Editorial Zine Collage** (`50% Real`): Cobalt blueprint × Acid Lime breather, torn paper edges, bold 3-tier type, Halftone stickers | **TikTok Gen Z · Shorts** — Gaming, PC/gadgets, pattern-interrupt warnings | `demo_upbeat.wav` + punchy `impact`/`whoosh`/`pop` | Yes (B&W Halftone torn-paper cutout) |

---

## Preflight (Run Once per Session)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" doctor
```

Inspect the JSON output:
- `ffmpeg` & `ffprobe` must be `true`.
- `concat.installed`: `true` builds editable `concat-project/` via Concat `v0.2.14+`; `false` automatically uses the built-in FFmpeg fallback (all 6 styles still work identically!).
- `voiceStudio.running`: lists real voice `id`s available on the user's machine (`voiceStudio.voices`). If `false`, either ask the user to start `voice-studio` (`./start.sh`) OR accept a pre-recorded audio file (`voice: { provider: "file", file: "/abs/path/to/recording.wav" }`).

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

Read `<out>/analysis.json` and inspect `<out>/contact_sheet.jpg` via `read_file` (tiles include timestamps and `25%/50%/75%` coordinate crosshairs so you can choose exact `shots[]` windows, `objectPosition`, and Clinical `pointer.x / pointer.y`).

### Step 2 — Direct Strategy, Optional Sticker Asset & Write `<out>/plan.json`

**MANDATORY BEFORE WRITING SCRIPTS:** Read `references/authentic-review-script-guide.md` in this skill folder (first-person micro-context, 1 honest trade-off / damaging admission, sensory proof visible on screen, zero brochure clichés, qualifying CTA, 10–18 word natural sentences).

- For `clean-clinical` or `bold-editorial-zine`, you may optionally generate 1 transparent PNG sticker via any available image generator (`generate_image` with transparent background or `image-generator`) and pass its path in `styleConfig.stickerAsset`. If unavailable, omit `stickerAsset` — both layouts stay clean without it.
- Write `<out>/plan.json`:

```json
{
  "schemaVersion": 1,
  "source": "/abs/path/to/oneshot.mp4",
  "outDir": "/abs/output/dir",
  "product": "Product Name",
  "dualExport": true,
  "variants": [
    {
      "id": "v1-ig-luxury",
      "stylePreset": "quiet-luxury",
      "angle": "IG Reels — Quiet Luxury",
      "crf": 16,
      "karaokeKeywords": ["keyword 1", "keyword 2"],
      "styleConfig": {
        "copy": {
          "brandTag": "BRAND · RITUAL",
          "badge": "N° 01",
          "hookEyebrow": "PRODUCT COLLECTION",
          "hookHeadline": "Short elegant headline",
          "midLabel": "Sensory feel line 1",
          "midSubline": "Sensory feel line 2",
          "closingBrand": "BRAND",
          "closingSub": "SIGNATURE EDITION"
        }
      },
      "voice": {
        "provider": "voicebox",
        "voice": "<voice-id-from-doctor-or-omit-for-auto>",
        "language": "vi",
        "speed": 0.98,
        "commercialUse": false,
        "script": "Spoken script (phonetic spelling for SKUs)...",
        "captionScript": "Clean display script for subtitles..."
      },
      "shots": [
        { "role": "hook", "start": 0.6, "end": 4.2, "speed": 0.95, "snapToBoundaries": false },
        { "role": "demo", "start": 5.0, "end": 9.8, "speed": 1.0, "snapToBoundaries": false },
        { "role": "result", "start": 13.8, "end": 17.0, "speed": 0.9, "objectPosition": "50% 24%", "snapToBoundaries": false },
        { "role": "close", "start": 18.8, "end": 22.8, "speed": 0.95, "snapToBoundaries": false }
      ]
    }
  ]
}
```

*(To use a human-recorded voice instead of TTS, set `"voice": { "provider": "file", "file": "/abs/path/to/voice.wav", "language": "vi", "captionScript": "..." }`.)*

### Step 3 — Render Batch (Staged, Cached, Resumable)

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" render --plan "<out>/plan.json" --resume
```

Useful flags:
- `--only v1-ig-luxury`: Re-render only specific variant(s) while preserving others in `manifest.json` & `qc_sheet.png`.
- `--engine ffmpeg`: Force pure FFmpeg audio mix (skip Concat even if installed).
- `--no-dual-export`: Export only `final-full.mp4` (skip muted `final-clean.mp4`).

### Step 4 — Visual QC & Surgical Patching (1 Turn)

1. Read `<out>/qc_sheet.png` via `read_file` (checks Hook + Mid + End with TikTok/Reels 9:16 Safe-Zone guides) and check `<out>/manifest.json` (`lufs.outputI` near `-14`, `warnings`, `engine`).
2. Patch any single variant in `plan.json` (e.g. `styleConfig.copy`, `shots[].objectPosition`, `pointer.x/y`, `bgm`) and re-run `--only <id>`. When Concat is installed, `<out>/<id>/concat-project` is saved for manual fine-tuning in `Concat.app`.

---

## Guardrails

- **Word-Rate Budget:** English `~2.5–3.0 words/sec`; Vietnamese `~3.8–4.5 syllables/sec`.
- **Commercial License Guard:** Default `commercialUse: true` blocks PolyForm-NC Mimvox voices; set `"commercialUse": false` only for internal Vietnamese tests, or use `voice.file` (human voice) / commercial Kokoro voices for paid ads.
- **Face Framing Inside Polaroid / Split / Zine Frames:** Set `"objectPosition": "50% 24%"` on close-up face shots so eyes stay centered and uncropped.
- **Audio Overrides:** Each preset auto-applies its tailored BGM + SFX (`real-native-ugc` has zero BGM/SFX). Override anytime with `"bgm": false`, `"bgm": { "file": "...", "volume": 0.1 }`, `"autoSfx": false`, or explicit `"sfx": [...]`.
