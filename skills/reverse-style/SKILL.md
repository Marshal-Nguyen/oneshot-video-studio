---
name: reverse-style
description: Reverse-engineer the visual style (color palette, typography, framing, cut pacing, caption look, and audio mood) of ANY reference TikTok/Reels/Shorts video into a reusable Custom Style Preset JSON saved inside `oneshot-video-studio/custom-styles/<id>.json`. Use whenever the user sends a viral reference video and wants to clone or adapt its aesthetic for future product videos.
---

# Reverse-Style — Learn & Save Custom Video Styles from Any Reference Clip

Turn any viral TikTok, Instagram Reel, or YouTube Short into a permanent, reusable `stylePreset` inside `oneshot-video-studio` without writing Remotion code from scratch.

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
```

## 3-Step Workflow

### Step 1 — Analyze the Reference Video (`reverse`)

Run the deterministic visual & pacing extractor on the reference MP4:

```sh
STUDIO_DIR="${ONESHOT_STUDIO_DIR:-$HOME/.gemini/config/plugins/oneshot-video-studio}"
node "$STUDIO_DIR/dist/runner.js" reverse \
  --ref "<abs-path-to-reference.mp4>" \
  --name "<kebab-case-style-id>" \
  --out "<work-dir>" \
  --save
```

This produces:
- `<work-dir>/ref_grid.jpg`: 8 sampled frames with timestamps & coordinate grid.
- `<work-dir>/style-analysis.json`: resolution, cut count, average cut duration (`avgCutLenSec`), pacing tier (`fast` / `medium` / `slow`), dominant RGB color swatches, average luminance, and audio LUFS.
- `$STUDIO_DIR/custom-styles/<id>.json`: starter `CustomStyleRecipe` JSON immediately recognized by `oneshot-organic-video`.

### Step 2 — Visually Inspect & Refine the Recipe JSON

Read `<work-dir>/ref_grid.jpg` via `read_file` and inspect the actual visual aesthetic of the reference video:
- Refine `$STUDIO_DIR/custom-styles/<id>.json` so it faithfully matches the reference clip:
  - `palette`: `bg`, `surface`, `text`, `accent`, `muted`, `captionBg`, `captionText`, `captionHighlight`
  - `typography`: `headingFont` (`"sans" | "display" | "serifLuxury" | "serifEditorial" | "mono"`), `captionFont`, `headingWeight`, `headingItalic`, `uppercaseEyebrow`
  - `layout`: `mode` (`"fullbleed" | "framed" | "split-bottom" | "polaroid"`), `borderStyle` (`"none" | "hairline" | "bold-ink" | "glass"`), `videoFilter`, `grainOpacity`, `showGrid`, `showViewfinder`, `transitionMode` (`"cut" | "dissolve" | "scan-wipe"`)
  - `captionStyle`: `bottomPx`, `variant` (`"whisper" | "pill" | "boxed" | "organic-shadow"`)
  - `audio`: `bgmMood` (`"luxury" | "minimal" | "upbeat" | "none"`), `bgmVolume`, `sfxMode` (`"none" | "whisper" | "minimal" | "punchy" | "scanner" | "kinetic"`)

### Step 3 — Verify & Apply Immediately

Verify the new style shows up in the live catalog:

```sh
node "$STUDIO_DIR/dist/runner.js" styles
```

From now on, any `plan.json` or `auto --styles <id>` command can use `"stylePreset": "<id>"` just like the 8 built-in presets!
