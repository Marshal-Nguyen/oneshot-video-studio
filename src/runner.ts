#!/usr/bin/env node
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ConcatMcpClient } from "./clients/concat-client.js";
import {
  checkVoiceStudioHealth,
  resolveVoiceover,
  type VoiceSpec,
  type VoiceSynthesisResult,
  type VoiceWord,
} from "./clients/voice-client.js";
import type { StyledCaptionCue, StyledReelCopy } from "./compositions/StyledReel.js";
import {
  getHyperFramesStatus,
  HYPERFRAMES_STYLE_IDS,
  isHyperFramesStyle,
  renderHyperFramesReel,
} from "./hyperframes.js";
import { computeBundleKey, ensureBundle, renderOverlay, renderStyledReel, renderStyledReelStills } from "./render.js";
import {
  BUILTIN_STYLE_PRESET_IDS,
  STYLE_PRESETS,
  STYLE_PRESET_IDS,
  loadCustomStyleRecipes,
  type BuiltinStylePresetId,
  type CustomStyleRecipe,
  type StylePresetId,
} from "./styles/presets.js";

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CUSTOM_STYLES_DIR = path.join(PACKAGE_ROOT, "custom-styles");
export const SFX_DIR = path.join(PACKAGE_ROOT, "assets/audio/sfx");
export const MUSIC_DIR = path.join(PACKAGE_ROOT, "assets/audio/music");
const LUXURY_BGM_FILE = path.join(MUSIC_DIR, "luxury_ambient.wav");
const MINIMAL_BGM_FILE = path.join(MUSIC_DIR, "minimal_studio.wav");
const UPBEAT_BGM_FILE = path.join(MUSIC_DIR, "demo_upbeat.wav");

const FRAME = { width: 1080, height: 1920, rateNum: 30, rateDen: 1, colorSpace: "sdr" };
const FPS = FRAME.rateNum / FRAME.rateDen;
const VARIANT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export interface RenderProgressEvent {
  variantId?: string;
  stage: "voice" | "visual" | "mix" | "qc" | "done" | "failed";
  progressPct: number;
  message: string;
  level?: "info" | "warn" | "success" | "error";
}

export interface SfxCue {
  sound: string;
  at: number;
  volume?: number;
}

export interface StyleAudioProfile {
  label: string;
  bgmFile: string | null;
  bgmVolume: number;
  sfx: (durationSec: number, cuts?: number[]) => SfxCue[];
}

export const STYLE_AUDIO_PROFILES: Record<BuiltinStylePresetId, StyleAudioProfile> = {
  "creator-reel-editorial": {
    label: "Creator Reel Editorial — HyperFrames Pro (IG Reels · TikTok Beauty/Lifestyle)",
    bgmFile: LUXURY_BGM_FILE,
    bgmVolume: 0.14,
    sfx: (dur, cuts) => {
      const c = cuts && cuts.length >= 4 ? cuts : [dur * 0.205, dur * 0.355, dur * 0.528, dur * 0.732];
      return [
        { sound: "whoosh", at: 0.42, volume: 0.22 },
        { sound: "pop", at: 1.05, volume: 0.18 },
        { sound: "impact", at: Number(Math.max(0.1, c[0] - 0.02).toFixed(2)), volume: 0.24 },
        { sound: "whoosh", at: Number(Math.max(0.2, c[1] - 0.02).toFixed(2)), volume: 0.24 },
        { sound: "sparkle", at: Number((c[1] + Math.max(0.6, (c[2] - c[1]) * 0.36)).toFixed(2)), volume: 0.25 },
        { sound: "whoosh", at: Number(Math.max(0.3, c[2] - 0.02).toFixed(2)), volume: 0.26 },
        { sound: "pop", at: Number((c[3] + 0.34).toFixed(2)), volume: 0.18 },
        { sound: "sparkle", at: Number(Math.min(dur - 0.4, c[3] + 1.42).toFixed(2)), volume: 0.22 },
      ];
    },
  },
  "high-energy-morph": {
    label: "High-Energy 128 BPM Morph Launch — HyperFrames Pro (Tech · Shorts · Reels)",
    bgmFile: UPBEAT_BGM_FILE,
    bgmVolume: 0.16,
    sfx: (dur, cuts) => {
      const c = cuts && cuts.length >= 4 ? cuts : [dur * 0.205, dur * 0.355, dur * 0.528, dur * 0.732];
      const s2Span = Math.max(1.6, c[1] - c[0]);
      const t2B = c[0] + s2Span * 0.33;
      const t2C = c[0] + s2Span * 0.65;
      const tabFlip = c[2] + Math.min(1.05, (c[3] - c[2]) * 0.36);
      const endCardAt = Math.max(c[3] + 1.8, dur - 1.68);
      return [
        { sound: "whoosh", at: 0.22, volume: 0.26 },
        { sound: "impact", at: Number(Math.max(0.1, c[0] - 0.02).toFixed(2)), volume: 0.32 },
        { sound: "pop", at: Number(t2B.toFixed(2)), volume: 0.24 },
        { sound: "whoosh", at: Number(t2C.toFixed(2)), volume: 0.24 },
        { sound: "click", at: Number((c[1] + 0.64).toFixed(2)), volume: 0.32 },
        { sound: "sparkle", at: Number(Math.min(c[2] - 0.35, c[1] + 1.9).toFixed(2)), volume: 0.24 },
        { sound: "whoosh", at: Number(c[2].toFixed(2)), volume: 0.26 },
        { sound: "bloop", at: Number(tabFlip.toFixed(2)), volume: 0.24 },
        { sound: "pop", at: Number((c[3] + 0.1).toFixed(2)), volume: 0.22 },
        { sound: "impact", at: Number(endCardAt.toFixed(2)), volume: 0.30 },
      ];
    },
  },
  "quiet-luxury": {
    label: "Quiet Luxury / Vogue Editorial (IG Reels · Pinterest)",
    bgmFile: LUXURY_BGM_FILE,
    bgmVolume: 0.14,
    sfx: () => [{ sound: "sparkle", at: 0.35, volume: 0.1 }],
  },
  "apple-minimalist": {
    label: "Apple / Minimalist Studio (YouTube Shorts · Facebook Reels)",
    bgmFile: MINIMAL_BGM_FILE,
    bgmVolume: 0.12,
    sfx: (dur) => [
      { sound: "click", at: Number((dur * 0.26).toFixed(2)), volume: 0.16 },
      { sound: "click", at: Number((dur * 0.3).toFixed(2)), volume: 0.16 },
      { sound: "pop", at: Number((dur * 0.56).toFixed(2)), volume: 0.15 },
    ],
  },
  "real-native-ugc": {
    label: "Real Native UGC / Creator Diary (TikTok Organic · Reels Feed)",
    bgmFile: null,
    bgmVolume: 0,
    sfx: () => [],
  },
  "warm-analog-film": {
    label: "Warm Lifestyle / Kodak Portra 35mm (IG Reels · TikTok Lifestyle)",
    bgmFile: LUXURY_BGM_FILE,
    bgmVolume: 0.13,
    sfx: (dur) => [{ sound: "click", at: Number((dur * 0.54).toFixed(2)), volume: 0.2 }],
  },
  "clean-clinical": {
    label: "Clean Clinical / Dermatology Proof (TikTok · Facebook Ads)",
    bgmFile: MINIMAL_BGM_FILE,
    bgmVolume: 0.11,
    sfx: (dur) => [
      { sound: "click", at: 0.25, volume: 0.18 },
      { sound: "pop", at: Number((dur * 0.25).toFixed(2)), volume: 0.2 },
      { sound: "sparkle", at: Number((dur * 0.55).toFixed(2)), volume: 0.14 },
    ],
  },
  "bold-editorial-zine": {
    label: "Bold Editorial Zine Collage (TikTok Gen Z · Shorts)",
    bgmFile: UPBEAT_BGM_FILE,
    bgmVolume: 0.085,
    sfx: (dur) => [
      { sound: "impact", at: 0.04, volume: 0.28 },
      { sound: "whoosh", at: Number((dur * 0.23).toFixed(2)), volume: 0.22 },
      { sound: "whoosh", at: Number((dur * 0.53).toFixed(2)), volume: 0.24 },
      { sound: "sparkle", at: Number((dur * 0.55).toFixed(2)), volume: 0.22 },
      { sound: "whoosh", at: Number((dur * 0.77).toFixed(2)), volume: 0.22 },
      { sound: "pop", at: Number((dur * 0.8).toFixed(2)), volume: 0.24 },
    ],
  },
  "blueprint-xray": {
    label: "Technical Blueprint / X-Ray Scan (YouTube Shorts · TikTok Tech & Home)",
    bgmFile: MINIMAL_BGM_FILE,
    bgmVolume: 0.11,
    sfx: (dur) => [
      { sound: "click", at: 0.15, volume: 0.16 },
      { sound: "whoosh", at: Number((dur * 0.24).toFixed(2)), volume: 0.22 },
      { sound: "sparkle", at: Number((dur * 0.28).toFixed(2)), volume: 0.15 },
      { sound: "whoosh", at: Number((dur * 0.52).toFixed(2)), volume: 0.2 },
    ],
  },
  "kinetic-launch": {
    label: "Kinetic Typography Launch Film (Facebook Reels · YouTube Shorts)",
    bgmFile: MINIMAL_BGM_FILE,
    bgmVolume: 0.13,
    sfx: (dur) => [
      { sound: "impact", at: 0.03, volume: 0.22 },
      { sound: "click", at: Number((dur * 0.11).toFixed(2)), volume: 0.18 },
      { sound: "impact", at: Number((dur * 0.52).toFixed(2)), volume: 0.22 },
      { sound: "click", at: Number((dur * 0.92).toFixed(2)), volume: 0.18 },
    ],
  },
};

export function resolveAudioProfileForStyle(styleId: string, customRecipes: Map<string, CustomStyleRecipe>): StyleAudioProfile {
  if ((BUILTIN_STYLE_PRESET_IDS as readonly string[]).includes(styleId)) {
    return STYLE_AUDIO_PROFILES[styleId as BuiltinStylePresetId];
  }
  const custom = customRecipes.get(styleId);
  if (!custom) return STYLE_AUDIO_PROFILES["quiet-luxury"];
  const mood = custom.audio?.bgmMood ?? "minimal";
  const bgmFile = mood === "luxury" ? LUXURY_BGM_FILE : mood === "minimal" ? MINIMAL_BGM_FILE : mood === "upbeat" ? UPBEAT_BGM_FILE : null;
  const bgmVolume = custom.audio?.bgmVolume ?? (mood === "upbeat" ? 0.085 : 0.12);
  const sfxMode = custom.audio?.sfxMode ?? "minimal";
  return {
    label: `${custom.name} (Custom Style)`,
    bgmFile,
    bgmVolume,
    sfx: (dur) => {
      if (sfxMode === "none") return [];
      if (sfxMode === "whisper") return [{ sound: "sparkle", at: 0.35, volume: 0.1 }];
      if (sfxMode === "punchy") return STYLE_AUDIO_PROFILES["bold-editorial-zine"].sfx(dur);
      if (sfxMode === "scanner") return STYLE_AUDIO_PROFILES["blueprint-xray"].sfx(dur);
      if (sfxMode === "kinetic") return STYLE_AUDIO_PROFILES["kinetic-launch"].sfx(dur);
      return STYLE_AUDIO_PROFILES["apple-minimalist"].sfx(dur);
    },
  };
}

export interface RawShot {
  role?: string;
  start?: number;
  end?: number;
  take?: number;
  duration?: number;
  speed?: number;
  zoomFrom?: number;
  zoomTo?: number;
  objectPosition?: string;
  snapToBoundaries?: boolean;
}

export interface SolvedShot extends RawShot {
  role: string;
  start: number;
  sourceTake: number;
  speed: number;
  targetLen: number;
  timelineStart: number;
  effectiveLen: number;
}

export interface SourceAnalysis {
  input: string;
  sourceSha256: string;
  info: { duration: number; width: number; height: number; hasAudio: boolean; sizeBytes: number };
  silences: Array<{ start: number; end: number }>;
  sceneCuts: number[];
  segments: Array<{ role: string; start: number; end: number; duration: number }>;
  frameTimes: number[];
  contactSheetPath: string | null;
}

export interface PlanVariant {
  id: string;
  angle?: string;
  stylePreset?: StylePresetId;
  styleConfig?: {
    productName?: string;
    stickerAsset?: string | null;
    copy?: StyledReelCopy;
    captions?: StyledCaptionCue[];
    maxWordsPerPhrase?: number;
    /** Optional AI subject cutout (words behind speaker's head) for HyperFrames creator-reel-editorial on wide shots */
    cutout?: boolean;
  };
  crf?: number;
  karaokeKeywords?: string[];
  highlightWord?: string;
  bgm?: false | string | { file?: string; volume?: number };
  autoSfx?: boolean;
  sfx?: SfxCue[];
  enhanceVoice?: boolean;
  voice?: VoiceSpec | null;
  shots?: RawShot[];
}

export interface PlanDoc {
  schemaVersion?: number;
  source: string;
  outDir?: string;
  product?: string;
  dualExport?: boolean;
  variants: PlanVariant[];
}

export function validateVariantId(id: unknown): string {
  if (typeof id !== "string" || !VARIANT_ID_RE.test(id) || id === "." || id === "..") {
    throw new Error(`variant.id không hợp lệ (${JSON.stringify(id)}): chỉ dùng chữ, số, '.', '_', '-' (tối đa 64 ký tự)`);
  }
  return id;
}

export function validateStylePreset(stylePreset: unknown, customRecipes?: Map<string, CustomStyleRecipe>): StylePresetId {
  const custom = customRecipes ?? loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
  if (
    typeof stylePreset !== "string" ||
    (!(BUILTIN_STYLE_PRESET_IDS as readonly string[]).includes(stylePreset) && !custom.has(stylePreset))
  ) {
    const valid = [...BUILTIN_STYLE_PRESET_IDS, ...custom.keys()];
    throw new Error(`stylePreset không hợp lệ (${JSON.stringify(stylePreset)}). Chọn 1 trong: ${valid.join(", ")}`);
  }
  return stylePreset as StylePresetId;
}

export function normalizeKeywordToken(word: unknown): string {
  return String(word ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]/gu, "");
}

export function snapFrame(seconds: number): number {
  return Number((Math.round(seconds * FPS) / FPS).toFixed(4));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sha256Text(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytes: number;
    while ((bytes = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex").slice(0, 16);
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function linkOrCopySync(src: string, dst: string): void {
  fs.rmSync(dst, { force: true });
  try {
    fs.linkSync(src, dst);
  } catch {
    fs.copyFileSync(src, dst);
  }
}

export function runCmd(command: string, args: string[], timeoutMs = 180_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${command} timeout after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function ffprobeJson(file: string): Promise<{ duration: number; width: number; height: number; hasAudio: boolean; sizeBytes: number }> {
  const res = await runCmd("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]);
  if (res.code !== 0) throw new Error(`ffprobe lỗi trên ${file}: ${res.stderr}`);
  const parsed = JSON.parse(res.stdout) as {
    format?: { duration?: string; size?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number; duration?: string }>;
  };
  const v = (parsed.streams ?? []).find((s) => s.codec_type === "video");
  const a = (parsed.streams ?? []).find((s) => s.codec_type === "audio");
  return {
    duration: Number(parsed.format?.duration ?? v?.duration ?? 0),
    width: Number(v?.width ?? 0),
    height: Number(v?.height ?? 0),
    hasAudio: Boolean(a),
    sizeBytes: Number(parsed.format?.size ?? fs.statSync(file).size),
  };
}

function resolveSfxPath(nameOrPath: string | undefined, warnings?: string[]): string | null {
  if (!nameOrPath) return null;
  if (path.isAbsolute(nameOrPath)) {
    if (nameOrPath.split(path.sep).includes("..")) {
      warnings?.push(`Bỏ qua file âm thanh chứa '..': ${nameOrPath}`);
      return null;
    }
    return fs.existsSync(nameOrPath) ? nameOrPath : null;
  }
  const base = /\.(wav|mp3|m4a|ogg)$/i.test(nameOrPath) ? nameOrPath : `${nameOrPath}.wav`;
  const candidate = path.resolve(SFX_DIR, base);
  if (fs.existsSync(candidate)) return candidate;
  const musicCandidate = path.resolve(MUSIC_DIR, base);
  if (fs.existsSync(musicCandidate)) return musicCandidate;
  warnings?.push(`Không tìm thấy file âm thanh '${nameOrPath}' trong assets/audio`);
  return null;
}

function snapToBoundary(t: number, boundaries: number[], maxDelta = 0.25): number {
  let best = t;
  let bestDist = maxDelta;
  for (const b of boundaries) {
    const dist = Math.abs(b - t);
    if (dist <= bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return Number(best.toFixed(3));
}

export function solveShots(
  rawShots: RawShot[],
  analysis: Pick<SourceAnalysis, "info" | "sceneCuts" | "silences">,
  voiceDurationSec: number | null
): { shots: SolvedShot[]; totalDuration: number; scaleRatio: number; warnings: string[] } {
  const warnings: string[] = [];
  const srcDur = analysis.info.duration;
  const boundaries = [0, srcDur, ...(analysis.sceneCuts ?? []), ...(analysis.silences ?? []).flatMap((s) => [s.start, s.end])];

  const normalized = rawShots.map((s, idx) => {
    const rawStart = Number(s.start ?? 0);
    const rawEnd = s.end !== undefined ? Number(s.end) : rawStart + Number(s.take ?? s.duration ?? 3.0);
    const doSnap = s.snapToBoundaries !== false;
    const start = clamp(doSnap ? snapToBoundary(rawStart, boundaries) : rawStart, 0, Math.max(0, srcDur - 0.5));
    const end = clamp(doSnap ? snapToBoundary(rawEnd, boundaries) : rawEnd, start + 0.5, srcDur);
    const sourceTake = Number((end - start).toFixed(3));
    const baseSpeed = clamp(Number(s.speed ?? 1.0), 0.75, 1.5);
    return {
      ...s,
      role: s.role ?? `shot-${idx + 1}`,
      start,
      sourceTake,
      speed: baseSpeed,
      targetLen: Number((sourceTake / baseSpeed).toFixed(3)),
    };
  });

  let scaleRatio = 1;
  if (voiceDurationSec && voiceDurationSec > 0.5) {
    const desiredTotal = Number((voiceDurationSec + 0.15).toFixed(3));
    const currentTotal = normalized.reduce((acc, s) => acc + s.targetLen, 0);
    if (currentTotal > 0 && Math.abs(desiredTotal - currentTotal) > 0.12) {
      scaleRatio = desiredTotal / currentTotal;
      for (const shot of normalized) {
        const idealLen = shot.targetLen * scaleRatio;
        const nextSpeed = clamp(shot.sourceTake / idealLen, 0.85, 1.35);
        let nextTake = shot.sourceTake;
        if (Math.abs(nextTake / nextSpeed - idealLen) > 0.08) {
          const maxAvail = Math.max(0.5, srcDur - shot.start);
          nextTake = clamp(idealLen * nextSpeed, 0.5, maxAvail);
        }
        shot.speed = Number(nextSpeed.toFixed(4));
        shot.sourceTake = Number(nextTake.toFixed(3));
        shot.targetLen = Number((shot.sourceTake / shot.speed).toFixed(4));
      }
      const solvedTotal = normalized.reduce((acc, s) => acc + s.targetLen, 0);
      if (solvedTotal + 0.35 < voiceDurationSec) {
        warnings.push(`Footage (${solvedTotal.toFixed(2)}s) ngắn hơn giọng đọc (${voiceDurationSec.toFixed(2)}s) — nên thêm shot hoặc rút gọn kịch bản.`);
      }
    }
  }

  let cursor = 0;
  const shots: SolvedShot[] = normalized.map((s) => {
    const effectiveLen = Number((s.sourceTake / s.speed).toFixed(4));
    const timelineStart = Number(cursor.toFixed(4));
    cursor += effectiveLen;
    return { ...s, timelineStart, effectiveLen };
  });

  return { shots, totalDuration: snapFrame(cursor), scaleRatio: Number(scaleRatio.toFixed(4)), warnings };
}

export function alignDisplayScript(displayScript: string, sttWords: VoiceWord[], fallbackDuration: number): VoiceWord[] {
  const displayTokens = String(displayScript ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (displayTokens.length === 0) return sttWords ?? [];

  if (!Array.isArray(sttWords) || sttWords.length === 0) {
    const dur = Math.max(0.5, Number(fallbackDuration) || displayTokens.length * 0.3);
    const weights = displayTokens.map((w) => Math.max(2, [...w.replace(/[.,!?;:]/g, "")].length) + (/[.!?;:]$/.test(w) ? 2.5 : /,$/.test(w) ? 1 : 0));
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    let t = 0;
    return displayTokens.map((text, idx) => {
      const span = (weights[idx] / totalW) * dur;
      const pause = /[.!?;:]$/.test(text) ? Math.min(0.14, span * 0.25) : 0;
      const item = { text, start: Number(t.toFixed(3)), end: Number(Math.max(t + 0.04, t + span - pause).toFixed(3)) };
      t += span;
      return item;
    });
  }

  const nDisp = displayTokens.length;
  const nStt = sttWords.length;
  if (nDisp === nStt) {
    return displayTokens.map((text, i) => ({
      text,
      start: Number(sttWords[i].start.toFixed(3)),
      end: Number(Math.max(sttWords[i].start + 0.03, sttWords[i].end).toFixed(3)),
    }));
  }

  const dispNorm = displayTokens.map(normalizeKeywordToken);
  const sttNorm = sttWords.map((w) => normalizeKeywordToken(w.text));
  const dp = Array.from({ length: nDisp + 1 }, () => new Int32Array(nStt + 1));
  for (let i = nDisp - 1; i >= 0; i--) {
    for (let j = nStt - 1; j >= 0; j--) {
      if (dispNorm[i].length > 0 && dispNorm[i] === sttNorm[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const anchors: Array<{ dispIdx: number; sttIdx: number }> = [];
  let i = 0;
  let j = 0;
  while (i < nDisp && j < nStt) {
    if (dispNorm[i].length > 0 && dispNorm[i] === sttNorm[j] && dp[i][j] === 1 + dp[i + 1][j + 1]) {
      anchors.push({ dispIdx: i, sttIdx: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const out: VoiceWord[] = new Array(nDisp);
  for (const { dispIdx, sttIdx } of anchors) {
    out[dispIdx] = {
      text: displayTokens[dispIdx],
      start: Number(sttWords[sttIdx].start.toFixed(3)),
      end: Number(Math.max(sttWords[sttIdx].start + 0.03, sttWords[sttIdx].end).toFixed(3)),
    };
  }

  const sentinels = [{ dispIdx: -1, sttIdx: -1 }, ...anchors, { dispIdx: nDisp, sttIdx: nStt }];
  for (let k = 0; k < sentinels.length - 1; k++) {
    const left = sentinels[k];
    const right = sentinels[k + 1];
    const dFrom = left.dispIdx + 1;
    const dTo = right.dispIdx;
    if (dFrom >= dTo) continue;
    const sFrom = left.sttIdx + 1;
    const sTo = right.sttIdx;
    const winStart = sFrom < sTo ? sttWords[sFrom].start : left.sttIdx >= 0 ? sttWords[left.sttIdx].end : sttWords[0].start;
    const winEnd =
      sFrom < sTo
        ? sttWords[sTo - 1].end
        : right.sttIdx < nStt
          ? Math.max(winStart + 0.05, sttWords[right.sttIdx].start)
          : Math.max(winStart + 0.12, sttWords[nStt - 1].end);

    const spanTokens = displayTokens.slice(dFrom, dTo);
    const localStt = sFrom < sTo ? sttWords.slice(sFrom, sTo) : null;
    if (localStt && localStt.length > 0) {
      const cum = [0];
      for (const sw of localStt) cum.push(cum[cum.length - 1] + Math.max(0.04, sw.end - sw.start));
      const totalSpeech = cum[localStt.length] || 1;
      const mapFrac = (f: number) => {
        const target = clamp(f, 0, 1) * totalSpeech;
        let idx = 0;
        while (idx < localStt.length - 1 && cum[idx + 1] < target) idx++;
        const seg = Math.max(0.001, cum[idx + 1] - cum[idx]);
        const loc = clamp((target - cum[idx]) / seg, 0, 1);
        return localStt[idx].start + loc * (localStt[idx].end - localStt[idx].start);
      };
      const weights = spanTokens.map((w) => Math.max(2, [...w.replace(/[.,!?;:]/g, "")].length));
      const totalW = weights.reduce((a, b) => a + b, 0) || 1;
      let acc = 0;
      for (let m = 0; m < spanTokens.length; m++) {
        const st = m === 0 ? localStt[0].start : mapFrac(acc / totalW);
        acc += weights[m];
        const en = m === spanTokens.length - 1 ? localStt[localStt.length - 1].end : mapFrac(acc / totalW);
        out[dFrom + m] = { text: spanTokens[m], start: Number(st.toFixed(3)), end: Number(Math.max(st + 0.03, en).toFixed(3)) };
      }
    } else {
      const spanDur = Math.max(0.04 * spanTokens.length, winEnd - winStart);
      const step = spanDur / spanTokens.length;
      for (let m = 0; m < spanTokens.length; m++) {
        const st = winStart + m * step;
        out[dFrom + m] = { text: spanTokens[m], start: Number(st.toFixed(3)), end: Number(Math.max(st + 0.03, st + step).toFixed(3)) };
      }
    }
  }

  for (let idx = 0; idx < out.length - 1; idx++) {
    if (out[idx + 1].start < out[idx].start + 0.02) out[idx + 1].start = Number((out[idx].start + 0.02).toFixed(3));
    if (out[idx].end > out[idx + 1].start) out[idx].end = Number(Math.max(out[idx].start + 0.02, out[idx + 1].start).toFixed(3));
  }
  const last = out[out.length - 1];
  if (last && last.end < last.start + 0.03) last.end = Number((last.start + 0.03).toFixed(3));
  return out;
}

export function buildStyleCaptions(words: VoiceWord[], highlightKeywords: string[] = [], maxWordsPerPhrase = 9): StyledCaptionCue[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const kwList = highlightKeywords.map((k) => String(k ?? "").trim()).filter(Boolean);
  const kwNormSet = new Set(kwList.map(normalizeKeywordToken).filter(Boolean));
  const phrases: StyledCaptionCue[] = [];
  let buf: VoiceWord[] = [];

  const flush = () => {
    if (buf.length === 0) return;
    const text = buf.map((w) => w.text.trim()).filter(Boolean).join(" ");
    const startSec = Number(buf[0].start.toFixed(3));
    const endSec = Math.max(Number((startSec + 0.15).toFixed(3)), Number(buf[buf.length - 1].end.toFixed(3)));
    let highlight: string | undefined;
    for (const kw of kwList) {
      if (text.toLowerCase().includes(kw.toLowerCase())) {
        highlight = kw;
        break;
      }
    }
    if (!highlight) {
      for (const w of buf) {
        if (kwNormSet.has(normalizeKeywordToken(w.text))) {
          highlight = w.text.trim();
          break;
        }
      }
    }
    phrases.push({ startSec, endSec, text, ...(highlight ? { highlight } : {}) });
    buf = [];
  };

  for (const w of words) {
    const t = w.text.trim();
    if (!t) continue;
    buf.push(w);
    if ((/[.,!?;:]$/.test(t) && buf.length >= 3) || buf.length >= maxWordsPerPhrase) flush();
  }
  flush();

  for (let i = 0; i < phrases.length - 1; i++) {
    if (phrases[i].endSec > phrases[i + 1].startSec) {
      phrases[i].endSec = Number(Math.max(phrases[i].startSec + 0.1, phrases[i + 1].startSec).toFixed(3));
    }
  }
  return phrases;
}

async function buildLabeledGrid(
  tiles: Array<{ path: string; label?: string; sublabel?: string }>,
  outPath: string,
  cols = 4,
  tileW = 270,
  tileH = 480,
  guideOpts: { showCoordGrid?: boolean; landscape916CropRatio?: number; showSafeZone?: boolean } = {}
): Promise<string | null> {
  const valid = tiles.filter((t) => fs.existsSync(t.path));
  if (valid.length === 0) return null;
  const rows = Math.ceil(valid.length / cols);
  const composites: sharp.OverlayOptions[] = [];

  for (let i = 0; i < valid.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * tileW;
    const y = row * tileH;
    const resized = await sharp(valid[i].path)
      .resize(tileW, tileH, { fit: "contain", background: { r: 15, g: 23, b: 42, alpha: 1 } })
      .png()
      .toBuffer();
    composites.push({ input: resized, left: x, top: y });

    const rawLabel = String(valid[i].label ?? "").slice(0, 28);
    const label = escapeXml(rawLabel);
    const sub = escapeXml(String(valid[i].sublabel ?? "").slice(0, 34));
    const fontSize = rawLabel.length > 20 ? 12 : 13.5;
    const boxW = Math.min(tileW - 12, Math.max(88, Math.round(rawLabel.length * (fontSize * 0.62) + 18)));

    let guidesSvg = "";
    if (guideOpts.showCoordGrid) {
      guidesSvg += `
        <line x1="${Math.round(tileW * 0.25)}" y1="0" x2="${Math.round(tileW * 0.25)}" y2="${tileH}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3,3" stroke-width="1"/>
        <line x1="${Math.round(tileW * 0.5)}" y1="0" x2="${Math.round(tileW * 0.5)}" y2="${tileH}" stroke="rgba(255,212,0,0.28)" stroke-dasharray="4,3" stroke-width="1"/>
        <line x1="${Math.round(tileW * 0.75)}" y1="0" x2="${Math.round(tileW * 0.75)}" y2="${tileH}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3,3" stroke-width="1"/>
        <line x1="0" y1="${Math.round(tileH * 0.25)}" x2="${tileW}" y2="${Math.round(tileH * 0.25)}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3,3" stroke-width="1"/>
        <line x1="0" y1="${Math.round(tileH * 0.5)}" x2="${tileW}" y2="${Math.round(tileH * 0.5)}" stroke="rgba(255,212,0,0.28)" stroke-dasharray="4,3" stroke-width="1"/>
        <line x1="0" y1="${Math.round(tileH * 0.75)}" x2="${tileW}" y2="${Math.round(tileH * 0.75)}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3,3" stroke-width="1"/>
      `;
      if (guideOpts.landscape916CropRatio) {
        const cropW = Math.round(tileW * guideOpts.landscape916CropRatio);
        const cropLeft = Math.round((tileW - cropW) / 2);
        guidesSvg += `<rect x="${cropLeft}" y="2" width="${cropW}" height="${tileH - 4}" fill="none" stroke="rgba(34,211,238,0.65)" stroke-dasharray="5,3" stroke-width="1.5"/>`;
      }
    }
    if (guideOpts.showSafeZone) {
      guidesSvg += `<rect x="${Math.round(tileW * 0.05)}" y="${Math.round(tileH * 0.068)}" width="${Math.round(tileW * 0.82)}" height="${Math.round(tileH * 0.745)}" rx="6" fill="none" stroke="rgba(34,211,238,0.40)" stroke-dasharray="5,4" stroke-width="1.2"/>`;
    }

    const svg = Buffer.from(
      `<svg width="${tileW}" height="${tileH}" xmlns="http://www.w3.org/2000/svg">
        ${guidesSvg}
        <rect x="6" y="6" width="${boxW}" height="26" rx="6" fill="rgba(0,0,0,0.80)" />
        <text x="12" y="23" fill="#FFD400" font-family="Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
        ${sub ? `<rect x="6" y="${tileH - 30}" width="${tileW - 12}" height="24" rx="5" fill="rgba(0,0,0,0.75)" /><text x="11" y="${tileH - 14}" fill="#F8FAFC" font-family="Helvetica, Arial, sans-serif" font-size="12" font-weight="600">${sub}</text>` : ""}
        <rect x="0" y="0" width="${tileW}" height="${tileH}" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2" />
      </svg>`
    );
    composites.push({ input: svg, left: x, top: y });
  }

  const canvas = sharp({
    create: { width: cols * tileW, height: rows * tileH, channels: 4, background: { r: 10, g: 12, b: 20, alpha: 1 } },
  }).composite(composites);
  if (/\.jpe?g$/i.test(outPath)) await canvas.jpeg({ quality: 85 }).toFile(outPath);
  else await canvas.png({ compressionLevel: 8 }).toFile(outPath);
  return outPath;
}

export async function prepareSource(inputPath: string, outDir: string, frameCount = 12): Promise<SourceAnalysis> {
  fs.mkdirSync(outDir, { recursive: true });
  const count = clamp(Math.round(frameCount), 4, 24);
  const sourceSha256 = sha256File(inputPath);
  const analysisPath = path.join(outDir, "analysis.json");
  const contactSheetPath = path.join(outDir, "contact_sheet.jpg");

  if (fs.existsSync(analysisPath) && fs.existsSync(contactSheetPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(analysisPath, "utf8")) as SourceAnalysis;
      if (existing.sourceSha256 === sourceSha256 && existing.input === inputPath && existing.frameTimes?.length === count) {
        return existing;
      }
    } catch {
      // regenerate
    }
  }

  const info = await ffprobeJson(inputPath);
  const dur = Math.max(1, info.duration);
  const silences: Array<{ start: number; end: number }> = [];
  if (info.hasAudio) {
    const silRes = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-i", inputPath, "-af", "silencedetect=noise=-32dB:d=0.35", "-f", "null", "-"]);
    let pendingStart: number | null = null;
    for (const line of silRes.stderr.split("\n")) {
      const ms = /silence_start:\s*([0-9.]+)/.exec(line);
      const me = /silence_end:\s*([0-9.]+)/.exec(line);
      if (ms) pendingStart = Number(ms[1]);
      if (me && pendingStart !== null) {
        silences.push({ start: Number(pendingStart.toFixed(2)), end: Number(Number(me[1]).toFixed(2)) });
        pendingStart = null;
      }
    }
  }

  const cutRes = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-i", inputPath, "-vf", "select='gt(scene,0.28)',showinfo", "-f", "null", "-"]);
  const sceneCuts: number[] = [];
  for (const m of cutRes.stderr.matchAll(/pts_time:([0-9.]+)/g)) {
    const t = Number(Number(m[1]).toFixed(2));
    if (t > 0.25 && t < dur - 0.25) sceneCuts.push(t);
  }

  const q = (f: number) => Number((dur * f).toFixed(2));
  const segments = [
    { role: "opening", start: 0, end: q(0.24), duration: q(0.24) },
    { role: "setup", start: q(0.24), end: q(0.54), duration: Number((q(0.54) - q(0.24)).toFixed(2)) },
    { role: "demo_peak", start: q(0.54), end: q(0.78), duration: Number((q(0.78) - q(0.54)).toFixed(2)) },
    { role: "result_payoff", start: q(0.78), end: Number(dur.toFixed(2)), duration: Number((dur - q(0.78)).toFixed(2)) },
  ];

  const tmpFrames = path.join(outDir, ".tmp-contact-frames");
  fs.rmSync(tmpFrames, { recursive: true, force: true });
  fs.mkdirSync(tmpFrames, { recursive: true });
  const frameTimes: number[] = [];
  const tiles: Array<{ path: string; label: string; sublabel: string }> = [];

  for (let i = 0; i < count; i++) {
    const t = Number(clamp((dur * (i + 0.5)) / count, 0.08, Math.max(0.08, dur - 0.12)).toFixed(2));
    frameTimes.push(t);
    const outFrame = path.join(tmpFrames, `f-${String(i + 1).padStart(2, "0")}.jpg`);
    await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-ss", String(t), "-i", inputPath, "-frames:v", "1", "-q:v", "3", outFrame]);
    const mm = String(Math.floor(t / 60)).padStart(2, "0");
    const ss = (t % 60).toFixed(1).padStart(4, "0");
    tiles.push({ path: outFrame, label: `${mm}:${ss}s`, sublabel: `#${i + 1}` });
  }

  const isLandscape = info.width > info.height && info.height > 0;
  const tileW = isLandscape ? 360 : 270;
  const tileH = isLandscape ? 202 : 480;
  const landscape916CropRatio = isLandscape ? (info.height * (9 / 16)) / info.width : undefined;
  const savedSheet = await buildLabeledGrid(tiles, contactSheetPath, 4, tileW, tileH, { showCoordGrid: true, landscape916CropRatio });
  fs.rmSync(tmpFrames, { recursive: true, force: true });

  const analysis: SourceAnalysis = {
    input: inputPath,
    sourceSha256,
    info,
    silences,
    sceneCuts,
    segments,
    frameTimes,
    contactSheetPath: savedSheet,
  };
  fs.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2));
  return analysis;
}

async function measureLoudnessLufs(filePath: string): Promise<Record<string, string> | null> {
  const res = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-i", filePath, "-vn", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"]);
  if (res.code !== 0) return null;
  const open = res.stderr.lastIndexOf("{");
  const close = res.stderr.lastIndexOf("}");
  if (open < 0 || close <= open) return null;
  try {
    return JSON.parse(res.stderr.slice(open, close + 1)) as Record<string, string>;
  } catch {
    return null;
  }
}

export async function postProcessExport(
  rawMp4: string,
  outFull: string,
  outClean: string | null,
  hasAudio: boolean
): Promise<{ inputI: number | null; outputI: number | null; targetI: number } | null> {
  let lufsReport: { inputI: number | null; outputI: number | null; targetI: number } | null = null;
  if (hasAudio) {
    const m = await measureLoudnessLufs(rawMp4);
    const inputI = m ? Number(m.input_i) : -99;
    const silent = !Number.isFinite(inputI) || !(inputI > -60);
    const allFinite = m && [m.input_i, m.input_tp, m.input_lra, m.input_thresh, m.target_offset].every((v) => Number.isFinite(Number(v)));
    const audioArgs = silent
      ? ["-c:a", "copy"]
      : allFinite
        ? [
            "-af",
            `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
            "-ar",
            "48000",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
          ]
        : ["-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k"];

    const rFull = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-i", rawMp4, "-map_metadata", "-1", "-c:v", "copy", ...audioArgs, "-movflags", "+faststart", outFull]);
    if (rFull.code !== 0) throw new Error(`ffmpeg loudnorm thất bại: ${rFull.stderr.slice(-300)}`);

    const postM = silent ? null : await measureLoudnessLufs(outFull);
    lufsReport = {
      inputI: Number.isFinite(inputI) ? inputI : null,
      outputI: postM && Number.isFinite(Number(postM.input_i)) ? Number(postM.input_i) : null,
      targetI: -14,
    };
  } else {
    const rFull = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-i", rawMp4, "-map_metadata", "-1", "-c", "copy", "-movflags", "+faststart", outFull]);
    if (rFull.code !== 0) throw new Error(`ffmpeg copy thất bại: ${rFull.stderr.slice(-300)}`);
  }

  if (outClean) {
    const rClean = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-i", outFull, "-map_metadata", "-1", "-c:v", "copy", "-an", "-movflags", "+faststart", outClean]);
    if (rClean.code !== 0) throw new Error(`ffmpeg clean export thất bại: ${rClean.stderr.slice(-300)}`);
  }
  return lufsReport;
}

/**
 * Pure FFmpeg audio/SFX/BGM assembly fallback (runs when Concat.app is absent or `--engine ffmpeg`).
 * Zero video re-encode (`-c:v copy`) + 2-pass `-14 LUFS` + dual export + preview frame extraction.
 */
export async function assembleWithFfmpegFallback(options: {
  visualMp4: string;
  durationSec: number;
  vDir: string;
  voicePath: string | null;
  voiceAtempo?: number | null;
  bgmSpec: { file: string; volume: number } | null;
  sfxCues: Array<{ file: string; at: number; volume: number }>;
  dualExport: boolean;
}): Promise<{
  finalFull: string;
  finalClean: string | null;
  coverPath: string;
  previewTiles: Array<{ path: string; role: string; sub: string }>;
  lufs: { inputI: number | null; outputI: number | null; targetI: number } | null;
}> {
  const rawDraft = path.join(options.vDir, ".draft-ffmpeg.mp4");
  const finalFull = path.join(options.vDir, "final-full.mp4");
  const finalClean = options.dualExport ? path.join(options.vDir, "final-clean.mp4") : null;
  const dur = options.durationSec;

  const inputs: string[] = ["-i", options.visualMp4];
  const filters: string[] = [];
  const mixTags: string[] = [];
  let idx = 1;

  if (options.voicePath && fs.existsSync(options.voicePath)) {
    inputs.push("-i", options.voicePath);
    const atempoClause =
      options.voiceAtempo && Math.abs(options.voiceAtempo - 1.0) > 0.005
        ? `,atempo=${Math.max(0.85, Math.min(1.15, options.voiceAtempo)).toFixed(4)}`
        : "";
    filters.push(
      `[${idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=80,acompressor=threshold=-18dB:ratio=2.4:attack=10:release=120${atempoClause},apad=whole_dur=${dur.toFixed(3)},volume=1.08[vo]`
    );
    mixTags.push("[vo]");
    idx++;
  }
  if (options.bgmSpec && fs.existsSync(options.bgmSpec.file)) {
    inputs.push("-stream_loop", "-1", "-i", options.bgmSpec.file);
    filters.push(
      `[${idx}:a]atrim=0:${dur.toFixed(3)},afade=t=in:st=0:d=0.35,afade=t=out:st=${Math.max(0, dur - 0.85).toFixed(3)}:d=0.85,aformat=sample_rates=48000:channel_layouts=stereo,volume=${options.bgmSpec.volume}[bgm]`
    );
    mixTags.push("[bgm]");
    idx++;
  }
  for (const [k, sfx] of options.sfxCues.entries()) {
    if (!fs.existsSync(sfx.file) || sfx.at >= dur - 0.08) continue;
    inputs.push("-i", sfx.file);
    const delayMs = Math.max(0, Math.round(sfx.at * 1000));
    filters.push(`[${idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${sfx.volume},adelay=${delayMs}|${delayMs}[sfx${k}]`);
    mixTags.push(`[sfx${k}]`);
    idx++;
  }

  let hasAudio = false;
  if (mixTags.length > 0) {
    hasAudio = true;
    if (mixTags.length === 1) {
      filters.push(`${mixTags[0]}atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`);
    } else {
      filters.push(`${mixTags.join("")}amix=inputs=${mixTags.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`);
    }
    const r = await runCmd("ffmpeg", [
      "-hide_banner",
      "-nostdin",
      "-y",
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "0:v:0",
      "-map",
      "[aout]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest",
      rawDraft,
    ]);
    if (r.code !== 0) throw new Error(`FFmpeg mix thất bại: ${r.stderr.slice(-300)}`);
  } else {
    fs.copyFileSync(options.visualMp4, rawDraft);
  }

  const lufs = await postProcessExport(rawDraft, finalFull, finalClean, hasAudio);
  fs.rmSync(rawDraft, { force: true });

  const samplePoints = [
    { name: "preview-hook.png", role: "HOOK", t: Math.min(0.9, dur * 0.12) },
    { name: "preview-mid.png", role: "MID", t: dur * 0.5 },
    { name: "preview-end.png", role: "END", t: Math.max(0.2, dur - 0.9) },
  ];
  const previewTiles: Array<{ path: string; role: string; sub: string }> = [];
  for (const sp of samplePoints) {
    const p = path.join(options.vDir, sp.name);
    await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-ss", sp.t.toFixed(2), "-i", finalFull, "-frames:v", "1", "-vf", "scale=360:640", p]);
    previewTiles.push({ path: p, role: `${sp.role} ${sp.t.toFixed(1)}s`, sub: `${dur.toFixed(1)}s · FFmpeg` });
  }
  const coverPath = path.join(options.vDir, "cover.png");
  fs.copyFileSync(previewTiles[0].path, coverPath);

  return { finalFull, finalClean, coverPath, previewTiles, lufs };
}

export async function renderFromPlan(
  planPath: string,
  cliOpts: {
    out?: string;
    only?: string | null;
    resume?: boolean;
    dualExport?: boolean;
    engine?: "auto" | "concat" | "ffmpeg";
    onProgress?: (ev: RenderProgressEvent) => void;
    setExitCodeOnFail?: boolean;
  } = {}
): Promise<Record<string, unknown>> {
  const emit = (ev: RenderProgressEvent) => {
    try {
      cliOpts.onProgress?.(ev);
    } catch {
      // ignore listener errors
    }
  };
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8")) as PlanDoc;
  const planDir = path.dirname(planPath);
  const sourcePath = path.resolve(planDir, plan.source);
  if (!fs.existsSync(sourcePath)) throw new Error(`Không tìm thấy video nguồn: ${sourcePath}`);

  const outDir = cliOpts.out ? path.resolve(cliOpts.out) : plan.outDir ? path.resolve(planDir, plan.outDir) : planDir;
  const dualExport = cliOpts.dualExport !== undefined ? cliOpts.dualExport : plan.dualExport !== false;
  fs.mkdirSync(outDir, { recursive: true });

  const voiceCacheDir = path.join(outDir, ".cache/voice");
  const remotionCacheDir = path.join(outDir, ".cache/remotion");
  fs.mkdirSync(voiceCacheDir, { recursive: true });
  fs.mkdirSync(remotionCacheDir, { recursive: true });

  const analysis = await prepareSource(sourcePath, outDir);
  const allVariants = plan.variants ?? [];
  if (allVariants.length === 0) throw new Error("plan.json không có biến thể nào trong variants[]");

  const customRecipes = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
  const seenIds = new Set<string>();
  for (const v of allVariants) {
    validateVariantId(v.id);
    if (seenIds.has(v.id)) throw new Error(`Trùng lặp variant.id '${v.id}'`);
    seenIds.add(v.id);
    validateStylePreset(v.stylePreset ?? "quiet-luxury", customRecipes);
  }

  const onlySet = cliOpts.only ? new Set(cliOpts.only.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  const selected = onlySet ? allVariants.filter((v) => onlySet.has(v.id)) : allVariants;
  if (selected.length === 0) throw new Error(`Không tìm thấy biến thể khớp --only=${cliOpts.only}`);

  const bundleKey = computeBundleKey();
  const manifestPath = path.join(outDir, "manifest.json");
  const resultsById = new Map<string, Record<string, unknown>>();
  if (fs.existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { variants?: Array<Record<string, unknown>> };
      for (const v of prev.variants ?? []) if (typeof v.id === "string") resultsById.set(v.id, v);
    } catch {
      // ignore
    }
  }

  const pending: Array<{ variant: PlanVariant; recipeHash: string }> = [];
  for (const variant of selected) {
    const recipeHash = sha256Text(JSON.stringify({ sourceSha: analysis.sourceSha256, bundleKey, variant, dualExport }));
    const stateFile = path.join(outDir, variant.id, "state.json");
    if (cliOpts.resume && fs.existsSync(stateFile)) {
      try {
        const st = JSON.parse(fs.readFileSync(stateFile, "utf8")) as { status?: string; recipeHash?: string; result?: Record<string, unknown> };
        if (st.status === "done" && st.recipeHash === recipeHash && typeof st.result?.finalFull === "string" && fs.existsSync(st.result.finalFull)) {
          console.log(`[resume] Bỏ qua biến thể đã hoàn tất: ${variant.id}`);
          resultsById.set(variant.id, st.result);
          continue;
        }
      } catch {
        // re-run
      }
    }
    pending.push({ variant, recipeHash });
  }

  const failedEarly = new Set<string>();
  const recordFailure = (variant: PlanVariant, recipeHash: string, stage: string, message: string) => {
    const vDir = path.join(outDir, variant.id);
    fs.mkdirSync(vDir, { recursive: true });
    const entry = { id: variant.id, status: "failed", stage, error: message, warnings: [] };
    resultsById.set(variant.id, entry);
    fs.writeFileSync(path.join(vDir, "state.json"), JSON.stringify({ status: "failed", stage, recipeHash, error: message }, null, 2));
  };

  // ── STAGE A: Voice Synthesis / Voice File Ingest (cached) ──
  const voiceResults = new Map<string, VoiceSynthesisResult & { cached: boolean }>();
  for (const { variant, recipeHash } of pending) {
    if (!variant.voice || (!variant.voice.script && !variant.voice.file)) continue;
    const { captionScript: _cs, ...synthSpec } = variant.voice;
    const fileSha = variant.voice.file && fs.existsSync(path.resolve(planDir, variant.voice.file)) ? sha256File(path.resolve(planDir, variant.voice.file)) : null;
    const vKey = sha256Text(JSON.stringify({ synthSpec, fileSha }));
    const cacheMeta = path.join(voiceCacheDir, `${vKey}.json`);
    const cacheWav = path.join(voiceCacheDir, `${vKey}.wav`);

    if (fs.existsSync(cacheMeta) && fs.existsSync(cacheWav)) {
      try {
        const cached = JSON.parse(fs.readFileSync(cacheMeta, "utf8")) as VoiceSynthesisResult;
        if (!cached.sttMissing) {
          voiceResults.set(variant.id, { ...cached, outputPath: cacheWav, cached: true });
          console.log(`[Stage A: Voice] Cache hit cho ${variant.id} (${cached.durationSeconds}s)`);
          continue;
        }
      } catch {
        // regenerate
      }
    }

    try {
      emit({ variantId: variant.id, stage: "voice", progressPct: 12, message: `Đang chuẩn bị giọng đọc cho ${variant.id}...` });
      const res = await resolveVoiceover(variant.voice, cacheWav, planDir);
      fs.writeFileSync(cacheMeta, JSON.stringify(res, null, 2));
      voiceResults.set(variant.id, { ...res, cached: false });
      emit({ variantId: variant.id, stage: "voice", progressPct: 25, message: `✓ Voice ${variant.id} (${res.durationSeconds}s, ${res.words.length} words)`, level: "success" });
      console.log(`[Stage A: Voice] ✓ ${variant.id} (${res.durationSeconds}s, ${res.words.length} words)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit({ variantId: variant.id, stage: "failed", progressPct: 20, message: `Voice lỗi (${variant.id}): ${msg}`, level: "error" });
      console.error(`[Stage A: Voice] ✗ ${variant.id}: ${msg}`);
      failedEarly.add(variant.id);
      recordFailure(variant, recipeHash, "voice", msg);
    }
  }

  // ── STAGE B: Visual Master (HyperFrames Pro GSAP Engine for flagship styles; Remotion for classic & custom styles) ──
  const solvedById = new Map<string, ReturnType<typeof solveShots>>();
  const styledById = new Map<
    string,
    { path: string; styleId: StylePresetId; durationSeconds: number; captionsCount: number; cached: boolean; visualEngine: "hyperframes" | "remotion"; cuts?: number[] }
  >();

  for (const { variant, recipeHash } of pending) {
    if (failedEarly.has(variant.id)) continue;
    const styleId = validateStylePreset(variant.stylePreset ?? "creator-reel-editorial", customRecipes);
    const customRecipe = customRecipes.get(styleId) ?? null;
    const voiceInfo = voiceResults.get(variant.id) ?? null;
    const defaultShots: RawShot[] = analysis.segments.map((s) => ({ role: s.role, start: s.start, end: s.end, speed: 1.0, snapToBoundaries: false }));
    const solved = solveShots(variant.shots && variant.shots.length > 0 ? variant.shots : defaultShots, analysis, voiceInfo?.durationSeconds ?? null);
    solvedById.set(variant.id, solved);

    const cfg = variant.styleConfig ?? {};
    const stickerAssetPath = cfg.stickerAsset ? path.resolve(planDir, cfg.stickerAsset) : null;
    const stickerSha = stickerAssetPath && fs.existsSync(stickerAssetPath) ? sha256File(stickerAssetPath) : null;

    let captions = Array.isArray(cfg.captions) && cfg.captions.length > 0 ? cfg.captions : null;
    if (!captions && voiceInfo) {
      const displaySource = variant.voice?.captionScript ?? variant.voice?.script ?? "";
      const keywords = variant.karaokeKeywords ?? (variant.highlightWord ? [variant.highlightWord] : []);
      const aligned = displaySource ? alignDisplayScript(displaySource, voiceInfo.words, voiceInfo.durationSeconds) : voiceInfo.words;
      captions = buildStyleCaptions(aligned, keywords, cfg.maxWordsPerPhrase ?? 9);
    }

    if (isHyperFramesStyle(styleId)) {
      const hfSpec = {
        engine: "hyperframes-v2",
        styleId,
        durationSeconds: solved.totalDuration,
        sourceSha: analysis.sourceSha256,
        voiceSha: voiceInfo?.outputPath && fs.existsSync(voiceInfo.outputPath) ? sha256File(voiceInfo.outputPath) : null,
        productName: cfg.productName ?? plan.product ?? "",
        script: variant.voice?.captionScript ?? variant.voice?.script ?? null,
        copy: cfg.copy ?? {},
        captions: captions ?? [],
        cutout: Boolean(cfg.cutout),
      };
      const hfKey = sha256Text(JSON.stringify(hfSpec));
      const cacheFile = path.join(remotionCacheDir, `hf-${styleId}-${hfKey}.mp4`);
      const cutsCacheFile = path.join(remotionCacheDir, `hf-${styleId}-${hfKey}.cuts.json`);
      if (fs.existsSync(cacheFile)) {
        try {
          const meta = await ffprobeJson(cacheFile);
          if (meta.duration > 0) {
            const cachedCuts = fs.existsSync(cutsCacheFile) ? (JSON.parse(fs.readFileSync(cutsCacheFile, "utf8")) as number[]) : undefined;
            styledById.set(variant.id, {
              path: cacheFile,
              styleId,
              durationSeconds: meta.duration,
              captionsCount: hfSpec.captions.length,
              cached: true,
              visualEngine: "hyperframes",
              cuts: cachedCuts,
            });
            console.log(`[Stage B: HyperFrames] Cache hit cho ${variant.id} (${styleId}, ${meta.duration.toFixed(2)}s)`);
            continue;
          }
        } catch {
          fs.rmSync(cacheFile, { force: true });
        }
      }

      try {
        emit({ variantId: variant.id, stage: "visual", progressPct: 35, message: `HyperFrames Pro đang dựng ${variant.id} (${styleId}, ${solved.totalDuration}s)...` });
        console.log(`[Stage B: HyperFrames] Đang dựng ${variant.id} (${styleId}, ${solved.totalDuration}s, voice-beat sync)...`);
        const rendered = await renderHyperFramesReel({
          styleId,
          durationSeconds: solved.totalDuration,
          sourceVideoPath: sourcePath,
          voiceAudioPath: voiceInfo?.outputPath ?? null,
          productName: hfSpec.productName,
          script: hfSpec.script,
          copy: hfSpec.copy,
          captions: hfSpec.captions,
          cutout: hfSpec.cutout,
          outputPath: cacheFile,
        });
        fs.writeFileSync(cutsCacheFile, JSON.stringify(rendered.cuts));
        styledById.set(variant.id, {
          path: cacheFile,
          styleId,
          durationSeconds: rendered.durationSeconds,
          captionsCount: hfSpec.captions.length,
          cached: false,
          visualEngine: "hyperframes",
          cuts: rendered.cuts,
        });
        emit({ variantId: variant.id, stage: "visual", progressPct: 65, message: `✓ HyperFrames xong ${variant.id} (${rendered.cuts.length} điểm cắt khớp voice)`, level: "success" });
        console.log(`[Stage B: HyperFrames] ✓ ${variant.id} (${styleId}, ${rendered.durationSeconds}s, cuts: ${rendered.cuts.join("s, ")}s)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        emit({ variantId: variant.id, stage: "failed", progressPct: 45, message: `HyperFrames lỗi (${variant.id}): ${msg}`, level: "error" });
        console.error(`[Stage B: HyperFrames] ✗ ${variant.id}: ${msg}`);
        failedEarly.add(variant.id);
        recordFailure(variant, recipeHash, "hyperframes", msg);
      }
      continue;
    }

    const reelSpec = {
      styleId,
      durationSeconds: solved.totalDuration,
      sourceVideoPath: sourcePath,
      stickerAssetPath,
      productName: cfg.productName ?? plan.product ?? "",
      shots: solved.shots.map((s) => ({
        startSec: s.start,
        playbackRate: s.speed,
        ...(s.zoomFrom !== undefined ? { zoomFrom: s.zoomFrom } : {}),
        ...(s.zoomTo !== undefined ? { zoomTo: s.zoomTo } : {}),
        ...(s.objectPosition ? { objectPosition: s.objectPosition } : {}),
        durationSec: s.effectiveLen,
      })),
      copy: cfg.copy ?? {},
      captions: captions ?? [],
      customRecipe,
      crf: variant.crf ?? 16,
    };

    const sKey = sha256Text(JSON.stringify({ bundleKey, sourceSha: analysis.sourceSha256, stickerSha, reelSpec }));
    const cacheFile = path.join(remotionCacheDir, `styled-${styleId}-${sKey}.mp4`);
    if (fs.existsSync(cacheFile)) {
      try {
        const meta = await ffprobeJson(cacheFile);
        if (meta.duration > 0) {
          styledById.set(variant.id, { path: cacheFile, styleId, durationSeconds: meta.duration, captionsCount: reelSpec.captions.length, cached: true, visualEngine: "remotion" });
          console.log(`[Stage B: Remotion] Cache hit cho ${variant.id} (${styleId}, ${meta.duration.toFixed(2)}s)`);
          continue;
        }
      } catch {
        fs.rmSync(cacheFile, { force: true });
      }
    }

    try {
      emit({ variantId: variant.id, stage: "visual", progressPct: 35, message: `Remotion đang dựng ${variant.id} (${styleId}, ${solved.totalDuration}s)...` });
      console.log(`[Stage B: Remotion] Đang render ${variant.id} (${styleId}, ${solved.totalDuration}s)...`);
      const rendered = await renderStyledReel({ ...reelSpec, outputPath: cacheFile, concurrency: 3 });
      styledById.set(variant.id, { path: cacheFile, styleId, durationSeconds: rendered.durationSeconds, captionsCount: reelSpec.captions.length, cached: false, visualEngine: "remotion" });
      emit({ variantId: variant.id, stage: "visual", progressPct: 65, message: `✓ Remotion xong ${variant.id} (${rendered.durationSeconds}s)`, level: "success" });
      console.log(`[Stage B: Remotion] ✓ ${variant.id} (${styleId}, ${rendered.durationSeconds}s)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit({ variantId: variant.id, stage: "failed", progressPct: 45, message: `Remotion lỗi (${variant.id}): ${msg}`, level: "error" });
      console.error(`[Stage B: Remotion] ✗ ${variant.id}: ${msg}`);
      failedEarly.add(variant.id);
      recordFailure(variant, recipeHash, "remotion", msg);
    }
  }

  // ── STAGE C: Final Assembly (Concat v0.2.14 when installed -> editable concat-project/; else FFmpeg fallback) ──
  const stageCPending = pending.filter(({ variant }) => !failedEarly.has(variant.id));
  const concatBin = cliOpts.engine === "ffmpeg" ? null : ConcatMcpClient.findBinary();
  let concatClient: ConcatMcpClient | null = null;
  let concatVersion: string | null = null;
  const concatHome = path.join(os.tmpdir(), `oneshot-studio-concat-${process.pid}`);

  if (stageCPending.length > 0 && concatBin) {
    fs.mkdirSync(concatHome, { recursive: true });
    try {
      concatClient = await ConcatMcpClient.open({
        binPath: concatBin,
        cwd: PACKAGE_ROOT,
        env: { CONCAT_MCP_ROOTS: outDir, HOME: concatHome },
      });
      const ver = await concatClient.callOk("concat_version", {});
      concatVersion = String(ver.concat ?? "0.2.14");
      console.log(`[Stage C: Concat] Kết nối Concat v${concatVersion} (sẽ xuất kèm concat-project/ chỉnh tay được)`);
    } catch (err) {
      console.warn(`[Stage C] Không mở được Concat headless (${err instanceof Error ? err.message : String(err)}); tự chuyển sang FFmpeg fallback.`);
      concatClient = null;
    }
  } else if (stageCPending.length > 0) {
    console.log(`[Stage C: FFmpeg] Chưa cài Concat.app (hoặc --engine ffmpeg) → chạy chế độ FFmpeg Mix + -14 LUFS tự động.`);
  }

  try {
    for (const { variant, recipeHash } of stageCPending) {
      const vDir = path.join(outDir, variant.id);
      fs.mkdirSync(vDir, { recursive: true });
      const stateFile = path.join(vDir, "state.json");
      const styled = styledById.get(variant.id)!;
      const solved = solvedById.get(variant.id)!;
      const voiceInfo = voiceResults.get(variant.id) ?? null;
      const warnings = [...solved.warnings, ...(voiceInfo?.warnings ?? [])];

      const profile = resolveAudioProfileForStyle(styled.styleId, customRecipes);
      const rawSfxList = Array.isArray(variant.sfx) ? variant.sfx : variant.autoSfx === false ? [] : profile.sfx(styled.durationSeconds, styled.cuts);
      const resolvedSfx = rawSfxList
        .map((c) => {
          const f = resolveSfxPath(c.sound, warnings);
          return f ? { file: f, sound: c.sound, at: c.at, volume: c.volume ?? 0.2 } : null;
        })
        .filter((x): x is { file: string; sound: string; at: number; volume: number } => Boolean(x));

      let resolvedBgm: { file: string; volume: number } | null = null;
      if (variant.bgm === false) {
        resolvedBgm = null;
      } else if (variant.bgm !== undefined) {
        const rawF = typeof variant.bgm === "string" ? variant.bgm : variant.bgm.file;
        const f = rawF ? resolveSfxPath(rawF, warnings) : profile.bgmFile;
        if (f && fs.existsSync(f)) resolvedBgm = { file: f, volume: typeof variant.bgm === "object" ? (variant.bgm.volume ?? 0.1) : 0.1 };
      } else if (profile.bgmFile && fs.existsSync(profile.bgmFile)) {
        resolvedBgm = { file: profile.bgmFile, volume: profile.bgmVolume };
      }

      try {
        if (concatClient) {
          emit({ variantId: variant.id, stage: "mix", progressPct: 72, message: `Concat v${concatVersion} đang lắp timeline & mix âm thanh cho ${variant.id}` });
          const projectName = "concat-project";
          const projectPath = path.join(vDir, projectName);
          fs.rmSync(projectPath, { recursive: true, force: true });
          const edit = (tool: string, args: Record<string, unknown>, ms?: number) => concatClient!.callOk(tool, { path: projectPath, ...args }, ms);

          await concatClient.callOk("project_create", { location: vDir, name: projectName, video: FRAME });
          const initTl = (await edit("timeline_read", {})).timeline as { tracks: Array<{ id: string }> };
          const mainTrack = initTl.tracks[0].id;

          const visualMaster = path.join(vDir, "visual-master.mp4");
          linkOrCopySync(styled.path, visualMaster);
          const visId = String((await edit("media_import", { file: visualMaster })).createdId);
          await edit("clip_add", { mediaId: visId, trackId: mainTrack, start: 0 });
          const dur = styled.durationSeconds;

          const voiceCopy = voiceInfo?.outputPath ? path.join(vDir, "voiceover.wav") : null;
          if (voiceInfo?.outputPath && voiceCopy) {
            linkOrCopySync(voiceInfo.outputPath, voiceCopy);
            const vMid = String((await edit("media_import", { file: voiceCopy })).createdId);
            const vTrack = String((await edit("track_add", { bottom: true })).createdId);
            const vCid = String((await edit("clip_add", { mediaId: vMid, trackId: vTrack, start: 0 })).createdId);
            if (variant.enhanceVoice !== false) {
              await edit("clip_update", { clipId: vCid, patch: { filters: [{ id: "concat.enhance-voice", params: {} }] } }).catch(() => {});
            }
          }

          // 2 SFX lanes (transitions vs accents)
          const transSfx = resolvedSfx.filter((s) => /whoosh/i.test(s.sound));
          const accentSfx = resolvedSfx.filter((s) => !/whoosh/i.test(s.sound));
          const mediaCache = new Map<string, string>();
          let placedSfx = 0;
          const placeLane = async (items: typeof resolvedSfx) => {
            if (items.length === 0) return;
            const trackId = String((await edit("track_add", { bottom: true })).createdId);
            let lastEnd = -1;
            for (const item of [...items].sort((a, b) => a.at - b.at)) {
              if (item.at >= dur - 0.08 || item.at < lastEnd) continue;
              let mid = mediaCache.get(item.file);
              if (!mid) {
                mid = String((await edit("media_import", { file: item.file })).createdId);
                mediaCache.set(item.file, mid);
              }
              const cid = String((await edit("clip_add", { mediaId: mid, trackId, start: snapFrame(item.at) })).createdId);
              await edit("clip_update", { clipId: cid, patch: { volume: item.volume } });
              lastEnd = item.at + 0.3;
              placedSfx++;
            }
          };
          await placeLane(transSfx);
          await placeLane(accentSfx);

          let placedBgm = false;
          if (resolvedBgm) {
            const bgmMeta = await ffprobeJson(resolvedBgm.file);
            if (bgmMeta.duration > 0.5) {
              const bgmMid = String((await edit("media_import", { file: resolvedBgm.file })).createdId);
              const bgmTrack = String((await edit("track_add", { bottom: true })).createdId);
              const loops = Math.max(1, Math.ceil(dur / bgmMeta.duration));
              const seq = await edit("clips_add_sequence", { mediaIds: Array(loops).fill(bgmMid), trackId: bgmTrack, start: 0, ripple: true });
              const bgmClips = (((seq.timeline as { clips?: Array<{ id: string; track: string; end: number }> })?.clips ?? [])).filter((c) => c.track === bgmTrack);
              const lastBgm = bgmClips.at(-1);
              if (lastBgm && lastBgm.end > dur + 0.001) {
                await edit("clip_trim", { clipId: lastBgm.id, edge: "end", delta: dur - lastBgm.end, ripple: true });
              }
              for (const [bIdx, bc] of bgmClips.entries()) {
                await edit("clip_update", {
                  clipId: bc.id,
                  patch: { volume: resolvedBgm.volume, fadeIn: bIdx === 0 ? 0.35 : 0, fadeOut: bIdx === bgmClips.length - 1 ? 0.8 : 0 },
                });
              }
              placedBgm = true;
            }
          }

          await edit("project_set_video", { video: FRAME });
          await edit("project_save", {});

          const previewTiles: Array<{ path: string; role: string; sub: string }> = [];
          for (const sp of [
            { file: "preview-hook.png", role: "HOOK", t: snapFrame(Math.min(0.9, dur * 0.12)) },
            { file: "preview-mid.png", role: "MID", t: snapFrame(dur * 0.5) },
            { file: "preview-end.png", role: "END", t: snapFrame(Math.max(0.2, dur - 0.9)) },
          ]) {
            const p = path.join(vDir, sp.file);
            await edit("preview_frame", { time: sp.t, width: 360, height: 640, output: p });
            previewTiles.push({ path: p, role: `${sp.role} ${sp.t.toFixed(1)}s`, sub: `${styled.styleId} · ${placedSfx} SFX` });
          }
          const coverPath = path.join(vDir, "cover.png");
          await edit("project_cover", { width: 360, height: 640, output: coverPath });

          const rawDraft = path.join(vDir, ".draft.mp4");
          const startRes = await edit("export_start", { output: rawDraft, codec: "h264", crf: variant.crf ?? 16, preset: "medium" });
          const waitRes = await concatClient.callOk("export_wait", { job: startRes.job, timeoutSeconds: 300 }, 310_000);
          await edit("project_close", { save: true });
          if (waitRes.state !== "done" || !fs.existsSync(rawDraft)) {
            throw new Error(`Concat export thất bại: ${String(waitRes.error ?? waitRes.state)}`);
          }

          const finalFull = path.join(vDir, "final-full.mp4");
          const finalClean = dualExport ? path.join(vDir, "final-clean.mp4") : null;
          const hasAudio = Boolean(voiceInfo) || placedSfx > 0 || placedBgm;
          const lufs = await postProcessExport(rawDraft, finalFull, finalClean, hasAudio);
          fs.rmSync(rawDraft, { force: true });
          const finalMeta = await ffprobeJson(finalFull);

          const entry = {
            id: variant.id,
            status: "done",
            engine: "concat",
            visualEngine: styled.visualEngine,
            stylePreset: styled.styleId,
            angle: variant.angle ?? profile.label,
            concatProject: projectPath,
            visualMaster: path.join(vDir, "visual-master.mp4"),
            voiceoverPath: voiceInfo?.outputPath ? path.join(vDir, "voiceover.wav") : null,
            voiceUsed: voiceInfo?.voiceUsed ?? null,
            script: variant.voice?.script ?? variant.voice?.captionScript ?? null,
            captionScript: variant.voice?.captionScript ?? variant.voice?.script ?? null,
            cuts: styled.cuts ?? [],
            finalFull,
            finalClean,
            cover: coverPath,
            previews: previewTiles.map((t) => t.path),
            previewTiles,
            durationSeconds: finalMeta.duration,
            resolution: `${finalMeta.width}x${finalMeta.height}`,
            sizeKB: Math.round(finalMeta.sizeBytes / 1024),
            sfxCount: placedSfx,
            hasBgm: placedBgm,
            lufs,
            warnings,
          };
          fs.writeFileSync(
            path.join(vDir, "recipe.json"),
            JSON.stringify({ variant, styleId: styled.styleId, cuts: styled.cuts ?? [], voiceInfo, resolvedBgm, resolvedSfx }, null, 2)
          );
          resultsById.set(variant.id, entry);
          fs.writeFileSync(stateFile, JSON.stringify({ status: "done", recipeHash, result: entry }, null, 2));
          emit({ variantId: variant.id, stage: "qc", progressPct: 95, message: `✓ ${variant.id} đạt ${lufs?.outputI ?? "silent"} LUFS (${finalMeta.duration.toFixed(1)}s)`, level: "success" });
          console.log(`[Stage C: Concat] ✓ ${variant.id} (${styled.styleId}, ${finalMeta.duration.toFixed(2)}s, ${entry.sizeKB} KB, ${lufs?.outputI ?? "silent"} LUFS)`);
        } else {
          // Seamless FFmpeg fallback (zero Concat dependency!)
          emit({ variantId: variant.id, stage: "mix", progressPct: 72, message: `FFmpeg đang mix giọng + nhạc + SFX & chuẩn hóa -14 LUFS cho ${variant.id}` });
          const visualMaster = path.join(vDir, "visual-master.mp4");
          linkOrCopySync(styled.path, visualMaster);
          const voiceCopy = voiceInfo?.outputPath ? path.join(vDir, "voiceover.wav") : null;
          if (voiceInfo?.outputPath && voiceCopy) linkOrCopySync(voiceInfo.outputPath, voiceCopy);

          const res = await assembleWithFfmpegFallback({
            visualMp4: visualMaster,
            durationSec: styled.durationSeconds,
            vDir,
            voicePath: voiceCopy,
            bgmSpec: resolvedBgm,
            sfxCues: resolvedSfx,
            dualExport,
          });
          const finalMeta = await ffprobeJson(res.finalFull);
          const entry = {
            id: variant.id,
            status: "done",
            engine: "ffmpeg",
            visualEngine: styled.visualEngine,
            stylePreset: styled.styleId,
            angle: variant.angle ?? profile.label,
            concatProject: null,
            visualMaster,
            voiceoverPath: voiceCopy,
            voiceUsed: voiceInfo?.voiceUsed ?? null,
            script: variant.voice?.script ?? variant.voice?.captionScript ?? null,
            captionScript: variant.voice?.captionScript ?? variant.voice?.script ?? null,
            cuts: styled.cuts ?? [],
            finalFull: res.finalFull,
            finalClean: res.finalClean,
            cover: res.coverPath,
            previews: res.previewTiles.map((t) => t.path),
            previewTiles: res.previewTiles,
            durationSeconds: finalMeta.duration,
            resolution: `${finalMeta.width}x${finalMeta.height}`,
            sizeKB: Math.round(finalMeta.sizeBytes / 1024),
            sfxCount: resolvedSfx.length,
            hasBgm: Boolean(resolvedBgm),
            lufs: res.lufs,
            warnings,
          };
          fs.writeFileSync(
            path.join(vDir, "recipe.json"),
            JSON.stringify({ variant, styleId: styled.styleId, cuts: styled.cuts ?? [], voiceInfo, resolvedBgm, resolvedSfx }, null, 2)
          );
          resultsById.set(variant.id, entry);
          fs.writeFileSync(stateFile, JSON.stringify({ status: "done", recipeHash, result: entry }, null, 2));
          emit({ variantId: variant.id, stage: "qc", progressPct: 95, message: `✓ ${variant.id} đạt ${res.lufs?.outputI ?? "silent"} LUFS (${finalMeta.duration.toFixed(1)}s)`, level: "success" });
          console.log(`[Stage C: FFmpeg] ✓ ${variant.id} (${styled.styleId}, ${finalMeta.duration.toFixed(2)}s, ${entry.sizeKB} KB, ${res.lufs?.outputI ?? "silent"} LUFS)`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Stage C] ✗ ${variant.id}: ${msg}`);
        recordFailure(variant, recipeHash, "assembly", msg);
      }
    }
  } finally {
    concatClient?.close();
    fs.rmSync(concatHome, { recursive: true, force: true });
  }

  // ── STAGE D: QC Contact Sheet + Manifest ──
  const ordered = allVariants.map((v) => resultsById.get(v.id)).filter((x): x is Record<string, unknown> => Boolean(x));
  const qcTiles: Array<{ path: string; label: string; sublabel: string }> = [];
  for (const v of ordered) {
    if (v.status !== "done") continue;
    const shortId = String(v.id).slice(0, 14);
    const pts = v.previewTiles as Array<{ path: string; role: string; sub: string }> | undefined;
    if (Array.isArray(pts)) {
      for (const pt of pts) qcTiles.push({ path: pt.path, label: `${shortId} · ${pt.role}`, sublabel: pt.sub });
    }
  }
  const qcSheetPath = qcTiles.length > 0 ? await buildLabeledGrid(qcTiles, path.join(outDir, "qc_sheet.png"), Math.min(6, Math.max(3, qcTiles.length)), 270, 480, { showSafeZone: true }) : null;
  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    engine: concatClient ? `concat-${concatVersion}` : "ffmpeg",
    source: sourcePath,
    sourceDuration: analysis.info.duration,
    contactSheet: analysis.contactSheetPath,
    qcSheet: qcSheetPath,
    succeeded: ordered.filter((v) => v.status === "done").length,
    failed: ordered.filter((v) => v.status === "failed").length,
    variants: ordered.map(({ previewTiles: _pt, ...rest }) => rest),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  emit({ stage: manifest.failed > 0 && manifest.succeeded === 0 ? "failed" : "done", progressPct: 100, message: `Hoàn tất ${manifest.succeeded}/${ordered.length} biến thể`, level: manifest.failed > 0 ? "warn" : "success" });
  console.log(`[Stage D: QC] Hoàn tất ${manifest.succeeded}/${ordered.length}. QC Sheet: ${qcSheetPath ?? "none"} · Manifest: ${manifestPath}`);
  if (manifest.failed > 0 && cliOpts.setExitCodeOnFail !== false) process.exitCode = 1;
  return manifest;
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * Extracts dominant palette, average luminance, and accent hue from a set of sampled frames via `sharp`.
 */
export async function extractVideoPalette(framePaths: string[]): Promise<{
  bg: string;
  surface: string;
  text: string;
  accent: string;
  isDark: boolean;
  avgLuminance: number;
  swatches: string[];
}> {
  const buckets = new Map<string, { count: number; r: number; g: number; b: number; sat: number; lum: number }>();
  let lumSum = 0;
  let lumCount = 0;

  for (const fp of framePaths) {
    if (!fs.existsSync(fp)) continue;
    const { data, info } = await sharp(fp).resize(48, 84, { fit: "cover" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < info.width * info.height * 3; i += 3) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumSum += lum;
      lumCount++;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const cur = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0, sat: 0, lum: 0 };
      cur.count++;
      cur.r += r;
      cur.g += g;
      cur.b += b;
      cur.sat += sat;
      cur.lum += lum;
      buckets.set(key, cur);
    }
  }

  const avgLuminance = Number((lumSum / Math.max(1, lumCount)).toFixed(3));
  const isDark = avgLuminance < 0.48;
  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
  const swatches = sorted.slice(0, 5).map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));

  // Accent = highest saturation bucket with reasonable pixel share
  const vibrant = [...buckets.values()]
    .filter((b) => b.count >= Math.max(6, lumCount * 0.004))
    .sort((a, b) => b.sat / b.count - a.sat / a.count)[0];
  const accent = vibrant ? rgbToHex(vibrant.r / vibrant.count, vibrant.g / vibrant.count, vibrant.b / vibrant.count) : isDark ? "#38BDF8" : "#0E46DE";

  return {
    bg: isDark ? "#0D111C" : "#F6F5F0",
    surface: isDark ? "#171E2E" : "#FFFFFF",
    text: isDark ? "#F8FAFC" : "#0F172A",
    accent,
    isDark,
    avgLuminance,
    swatches,
  };
}

/**
 * `/reverse-style` Engine: Analyzes ANY reference viral video (cuts, pacing, color palette, audio loudness)
 * and synthesizes a reusable `CustomStyleRecipe` JSON saved to `custom-styles/<name>.json`.
 */
export async function reverseReferenceStyle(options: { refPath: string; styleName: string; outDir: string; save: boolean }): Promise<Record<string, unknown>> {
  const id = validateVariantId(options.styleName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-"));
  if ((BUILTIN_STYLE_PRESET_IDS as readonly string[]).includes(id)) {
    throw new Error(`Tên '${id}' trùng với phong cách có sẵn. Hãy đặt tên khác (ví dụ: '${id}-custom').`);
  }
  fs.mkdirSync(options.outDir, { recursive: true });
  const info = await ffprobeJson(options.refPath);
  const dur = Math.max(1, info.duration);

  const cutRes = await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-i", options.refPath, "-vf", "select='gt(scene,0.22)',showinfo", "-f", "null", "-"]);
  const cuts: number[] = [];
  for (const m of cutRes.stderr.matchAll(/pts_time:([0-9.]+)/g)) {
    const t = Number(Number(m[1]).toFixed(2));
    if (t > 0.2 && t < dur - 0.2) cuts.push(t);
  }
  const avgCutLenSec = Number((dur / Math.max(1, cuts.length + 1)).toFixed(2));
  const pacing = avgCutLenSec <= 2.4 ? "fast" : avgCutLenSec <= 4.5 ? "medium" : "slow";

  const tmpDir = path.join(options.outDir, ".tmp-ref-frames");
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  const framePaths: string[] = [];
  const tiles: Array<{ path: string; label: string; sublabel: string }> = [];
  for (let i = 0; i < 8; i++) {
    const t = Number(clamp((dur * (i + 0.45)) / 8, 0.1, Math.max(0.1, dur - 0.15)).toFixed(2));
    const fp = path.join(tmpDir, `ref_${String(i + 1).padStart(2, "0")}.jpg`);
    await runCmd("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-ss", String(t), "-i", options.refPath, "-frames:v", "1", "-q:v", "2", fp]);
    framePaths.push(fp);
    tiles.push({ path: fp, label: `#${i + 1} · ${t.toFixed(1)}s`, sublabel: pacing });
  }
  const refGridPath = await buildLabeledGrid(tiles, path.join(options.outDir, "ref_grid.jpg"), 4, 270, 480, { showCoordGrid: true });
  const palette = await extractVideoPalette(framePaths);
  const lufs = info.hasAudio ? await measureLoudnessLufs(options.refPath) : null;
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const recipe: CustomStyleRecipe = {
    id,
    name: options.styleName,
    description: `Reverse-engineered from ${path.basename(options.refPath)} (${pacing} pacing, avg ${avgCutLenSec}s/cut, ${palette.isDark ? "dark" : "light"} tone)`,
    sourceReference: path.basename(options.refPath),
    recommendedChannels: pacing === "fast" ? ["TikTok", "YouTube Shorts"] : ["Instagram Reels", "Facebook Reels"],
    palette: {
      bg: palette.bg,
      surface: palette.surface,
      text: palette.text,
      accent: palette.accent,
      muted: palette.isDark ? "#94A3B8" : "#475569",
      captionBg: palette.isDark ? "rgba(11,15,25,0.88)" : "rgba(15,23,42,0.84)",
      captionText: "#FFFFFF",
      captionHighlight: palette.accent,
    },
    typography: {
      headingFont: pacing === "slow" ? "serifLuxury" : pacing === "fast" ? "display" : "sans",
      captionFont: "sans",
      headingWeight: pacing === "slow" ? 600 : 800,
      headingItalic: pacing === "slow",
      uppercaseEyebrow: true,
    },
    layout: {
      mode: pacing === "fast" ? "framed" : "fullbleed",
      borderStyle: pacing === "slow" ? "hairline" : pacing === "fast" ? "bold-ink" : "none",
      videoFilter: palette.isDark ? "contrast(1.06) saturate(1.04)" : "contrast(1.03) brightness(1.02)",
      grainOpacity: pacing === "slow" ? 0.05 : 0,
      showGrid: pacing === "fast",
      showViewfinder: false,
      transitionMode: pacing === "slow" ? "dissolve" : "cut",
    },
    captionStyle: {
      bottomPx: 195,
      variant: pacing === "slow" ? "whisper" : pacing === "fast" ? "boxed" : "pill",
    },
    audio: {
      bgmMood: pacing === "slow" ? "luxury" : pacing === "fast" ? "upbeat" : "minimal",
      bgmVolume: pacing === "fast" ? 0.09 : 0.12,
      sfxMode: pacing === "slow" ? "whisper" : pacing === "fast" ? "punchy" : "minimal",
    },
  };

  const analysisOut = {
    ok: true,
    refPath: options.refPath,
    refGridPath,
    durationSeconds: Number(dur.toFixed(2)),
    resolution: `${info.width}x${info.height}`,
    cutCount: cuts.length,
    avgCutLenSec,
    pacing,
    palette,
    audioLufs: lufs?.input_i ? Number(lufs.input_i) : null,
    recipeDraftPath: path.join(options.outDir, `${id}.recipe.json`),
    savedCustomStylePath: null as string | null,
    recipe,
  };
  if (options.save) {
    fs.mkdirSync(CUSTOM_STYLES_DIR, { recursive: true });
    const dest = path.join(CUSTOM_STYLES_DIR, `${id}.json`);
    const tmpDest = `${dest}.tmp-${process.pid}`;
    fs.writeFileSync(tmpDest, JSON.stringify(recipe, null, 2));
    fs.renameSync(tmpDest, dest);
    analysisOut.savedCustomStylePath = dest;
  }
  fs.writeFileSync(analysisOut.recipeDraftPath, JSON.stringify(recipe, null, 2));
  fs.writeFileSync(path.join(options.outDir, "style-analysis.json"), JSON.stringify(analysisOut, null, 2));
  console.log(JSON.stringify(analysisOut, null, 2));
  return analysisOut;
}

export async function getDoctorReport(): Promise<Record<string, unknown>> {
  const ffmpeg = await runCmd("ffmpeg", ["-version"]).then((r) => r.code === 0).catch(() => false);
  const ffprobe = await runCmd("ffprobe", ["-version"]).then((r) => r.code === 0).catch(() => false);
  const concatBin = ConcatMcpClient.findBinary();
  const voice = await checkVoiceStudioHealth();
  const sfxCount = fs.existsSync(SFX_DIR) ? fs.readdirSync(SFX_DIR).filter((f) => f.endsWith(".wav")).length : 0;
  const musicCount = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".wav")).length : 0;
  const customRecipes = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
  const hf = await getHyperFramesStatus();

  return {
    ok: ffmpeg && ffprobe,
    pluginRoot: PACKAGE_ROOT,
    nodeVersion: process.version,
    ffmpeg,
    ffprobe,
    hyperframes: {
      installed: hf.available,
      version: hf.version,
      source: hf.source,
      styles: [...HYPERFRAMES_STYLE_IDS],
    },
    concat: { installed: Boolean(concatBin), path: concatBin, mode: concatBin ? "concat+editable-project" : "ffmpeg-fallback" },
    voiceStudio: {
      running: voice.ok,
      url: voice.url,
      voiceCount: voice.voices.length,
      voices: voice.voices.slice(0, 20).map((v) => ({ id: v.id, name: v.name, language: v.language, engine: v.engine })),
    },
    remotion: {
      bundleKey: computeBundleKey(),
      builtinStylesCount: BUILTIN_STYLE_PRESET_IDS.length,
      customStylesCount: customRecipes.size,
      customStyleIds: [...customRecipes.keys()],
    },
    assets: { sfxCount, musicCount },
  };
}

async function runDoctor(): Promise<void> {
  console.log(JSON.stringify(await getDoctorReport(), null, 2));
}

export function buildQuickPlan(
  analysis: SourceAnalysis,
  opts: { out: string; product: string; styles: StylePresetId[]; customRecipes: Map<string, CustomStyleRecipe>; voiceFile?: string | null; voiceScript?: string | null; language?: string; dualExport: boolean; cutout?: boolean }
): PlanDoc {
  const fourShots: RawShot[] = analysis.segments.map((s) => ({ role: s.role, start: s.start, end: s.end, speed: 1.0, snapToBoundaries: false }));
  return {
    schemaVersion: 1,
    source: analysis.input,
    outDir: opts.out,
    product: opts.product,
    dualExport: opts.dualExport,
    variants: opts.styles.map((styleId, idx) => ({
      id: `v${idx + 1}-${styleId}`,
      stylePreset: styleId,
      angle: resolveAudioProfileForStyle(styleId, opts.customRecipes).label,
      styleConfig: {
        ...(opts.cutout ? { cutout: true } : {}),
        copy: {
          brandTag: opts.product,
          hookHeadline: opts.product,
          hookSubline: "Trải nghiệm thực tế một chạm",
          midLabel: "Cảm nhận rõ rệt từng chi tiết",
          midSubline: "Gọn nhẹ & tinh tế",
        },
      },
      voice: opts.voiceFile
        ? { provider: "file", file: opts.voiceFile, language: opts.language ?? "vi", captionScript: opts.voiceScript ?? undefined }
        : opts.voiceScript
          ? { provider: "voicebox", language: opts.language ?? "vi", commercialUse: false, script: opts.voiceScript, captionScript: opts.voiceScript }
          : null,
      shots: fourShots,
    })),
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const cmd = argv[0];

  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(
      [
        "One-Shot Video Studio v2.0 (HyperFrames Pro + Remotion — 10 Built-in Styles + /reverse-style):",
        "  doctor:  node dist/runner.js doctor",
        "  styles:  node dist/runner.js styles",
        "  warmup:  node dist/runner.js warmup",
        "  reverse: node dist/runner.js reverse --ref <viral-video.mp4> --name <my-style-id> [--out <dir>] [--save]",
        "  prepare: node dist/runner.js prepare --input <video.mp4> --out <dir> [--frames 12]",
        "  render:  node dist/runner.js render --plan <plan.json> [--out <dir>] [--only v1,v2] [--resume] [--no-dual-export] [--engine auto|concat|ffmpeg]",
        "  auto:    node dist/runner.js auto --input <video.mp4> --out <dir> --product <name> --styles creator-reel-editorial,high-energy-morph|all [--voice-file <rec.wav>] [--cutout]",
      ].join("\n")
    );
    return;
  }

  if (cmd === "doctor") {
    await runDoctor();
    return;
  }
  if (cmd === "styles") {
    const custom = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
    const all = [
      ...BUILTIN_STYLE_PRESET_IDS.map((id) => STYLE_PRESETS[id]),
      ...[...custom.values()].map((c) => ({
        id: c.id,
        name: c.name,
        vibe: c.description ?? "Custom reverse-engineered style",
        recommendedChannels: c.recommendedChannels ?? ["TikTok", "Instagram Reels"],
        defaultBgmMood: c.audio?.bgmMood ?? "minimal",
        isCustom: true,
      })),
    ];
    console.log(JSON.stringify(all, null, 2));
    return;
  }
  if (cmd === "warmup") {
    const dir = await ensureBundle();
    console.log(JSON.stringify({ ok: true, bundleDir: dir, bundleKey: computeBundleKey() }));
    return;
  }

  const rest = argv.slice(1);
  const getVal = (flag: string): string | undefined => {
    const idx = rest.indexOf(flag);
    return idx >= 0 && rest[idx + 1] && !rest[idx + 1].startsWith("--") ? rest[idx + 1] : undefined;
  };
  const hasFlag = (flag: string) => rest.includes(flag);

  if (cmd === "export-voices") {
    const out = path.resolve(getVal("--out") ?? getVal("-o") ?? path.join(os.homedir(), `oneshot-voices-${Date.now()}.tar.gz`));
    const studioHome = process.env.ONESHOT_STUDIO_HOME ?? path.join(os.homedir(), ".oneshot-studio");
    const voiceHome = process.env.ONESHOT_VOICE_HOME ?? path.join(studioHome, "voice");
    const candidates = [
      process.env.VOICEBOX_DATA_DIR ?? "",
      path.join(voiceHome, "data"),
      path.resolve(PACKAGE_ROOT, "..", "voice-studio", "data"),
    ].filter(Boolean);
    const dataDir = candidates.find((d) => fs.existsSync(path.join(d, "voicebox.db")));
    if (!dataDir) {
      throw new Error("Không tìm thấy dữ liệu Voice Studio (voicebox.db) để xuất bản sao lưu.");
    }
    const items = ["voicebox.db", "profiles", "mimvox"].filter((name) => fs.existsSync(path.join(dataDir, name)));
    if (items.length === 0) throw new Error(`Thư mục ${dataDir} không có hồ sơ giọng nào.`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    // Exclude API tokens & re-downloadable HuggingFace models for security & compact size
    await runCmd("tar", [
      "-czf",
      out,
      "--exclude=*/api/token",
      "--exclude=*/api",
      "--exclude=*/models",
      "--exclude=*.tmp",
      "-C",
      dataDir,
      ...items,
    ]);
    const sizeMB = Number((fs.statSync(out).size / (1024 * 1024)).toFixed(2));
    console.log(JSON.stringify({ ok: true, exportedFrom: dataDir, archivePath: out, sizeMB, included: items }, null, 2));
    return;
  }

  if (cmd === "import-voices") {
    const archive = getVal("--in") ?? getVal("--input") ?? getVal("-i");
    if (!archive) throw new Error("Thiếu --in <oneshot-voices.tar.gz>");
    const absArchive = path.resolve(archive);
    if (!fs.existsSync(absArchive)) throw new Error(`Không tìm thấy file backup: ${absArchive}`);
    // Safety check: reject path traversal entries before extracting
    const listing = await runCmd("tar", ["-tzf", absArchive]);
    const unsafe = listing.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .find((entry) => entry.startsWith("/") || entry.split("/").includes(".."));
    if (unsafe) throw new Error(`Từ chối giải nén vì đường dẫn không an toàn trong archive: ${unsafe}`);

    const studioHome = process.env.ONESHOT_STUDIO_HOME ?? path.join(os.homedir(), ".oneshot-studio");
    const targetDataDir = process.env.VOICEBOX_DATA_DIR ?? path.join(process.env.ONESHOT_VOICE_HOME ?? path.join(studioHome, "voice"), "data");
    fs.mkdirSync(targetDataDir, { recursive: true, mode: 0o700 });
    await runCmd("tar", ["-xzf", absArchive, "-C", targetDataDir]);
    console.log(JSON.stringify({ ok: true, importedTo: targetDataDir, archivePath: absArchive }, null, 2));
    return;
  }

  if (cmd === "reverse") {
    const ref = getVal("--ref") ?? getVal("--input") ?? getVal("-i");
    const name = getVal("--name") ?? getVal("-n");
    if (!ref || !name) throw new Error("Thiếu --ref <video.mp4> hoặc --name <style-id>");
    const absRef = path.resolve(ref);
    if (!fs.existsSync(absRef)) throw new Error(`Không tìm thấy video mẫu: ${absRef}`);
    const out = path.resolve(getVal("--out") ?? getVal("-o") ?? path.join(os.tmpdir(), `reverse-style-${name}`));
    await reverseReferenceStyle({ refPath: absRef, styleName: name, outDir: out, save: hasFlag("--save") });
    return;
  }

  if (cmd === "prepare") {
    const input = getVal("--input") ?? getVal("-i");
    if (!input) throw new Error("Thiếu --input <video.mp4>");
    const absIn = path.resolve(input);
    const out = path.resolve(getVal("--out") ?? getVal("-o") ?? path.join(path.dirname(absIn), `${path.parse(absIn).name}-work`));
    const frames = Number(getVal("--frames") ?? 12);
    const analysis = await prepareSource(absIn, out, frames);
    console.log(JSON.stringify({ ok: true, analysisPath: path.join(out, "analysis.json"), contactSheetPath: analysis.contactSheetPath, duration: analysis.info.duration, resolution: `${analysis.info.width}x${analysis.info.height}`, segments: analysis.segments }, null, 2));
    return;
  }

  if (cmd === "render") {
    const plan = getVal("--plan") ?? getVal("--config");
    if (!plan) throw new Error("Thiếu --plan <plan.json>");
    const engine = (getVal("--engine") ?? "auto") as "auto" | "concat" | "ffmpeg";
    await renderFromPlan(path.resolve(plan), {
      out: getVal("--out") ?? getVal("-o"),
      only: getVal("--only") ?? null,
      resume: hasFlag("--resume"),
      dualExport: hasFlag("--no-dual-export") ? false : undefined,
      engine,
    });
    return;
  }

  if (cmd === "auto") {
    const input = getVal("--input") ?? getVal("-i");
    if (!input) throw new Error("Thiếu --input <video.mp4>");
    const absIn = path.resolve(input);
    const out = path.resolve(getVal("--out") ?? getVal("-o") ?? path.join(path.dirname(absIn), `${path.parse(absIn).name}-styles`));
    const product = getVal("--product") ?? getVal("-p") ?? "Featured Product";
    const customRecipes = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
    const stylesRaw = (getVal("--styles") ?? "creator-reel-editorial,quiet-luxury,real-native-ugc").split(",").map((s) => s.trim()).filter(Boolean);
    const styles = stylesRaw.includes("all") ? [...BUILTIN_STYLE_PRESET_IDS] : stylesRaw.map((s) => validateStylePreset(s, customRecipes));
    const analysis = await prepareSource(absIn, out, 12);
    const plan = buildQuickPlan(analysis, {
      out,
      product,
      styles,
      customRecipes,
      voiceFile: getVal("--voice-file") ? path.resolve(getVal("--voice-file")!) : null,
      voiceScript: getVal("--script") ?? null,
      language: getVal("--lang") ?? "vi",
      dualExport: !hasFlag("--no-dual-export"),
      cutout: hasFlag("--cutout"),
    });
    const planPath = path.join(out, "plan.json");
    fs.writeFileSync(planPath, JSON.stringify(plan, null, 2));
    await renderFromPlan(planPath, { engine: (getVal("--engine") ?? "auto") as "auto" | "concat" | "ffmpeg" });
    return;
  }

  throw new Error(`Không nhận diện được lệnh '${cmd}'. Chạy --help để xem hướng dẫn.`);
}

const isDirect =
  process.argv[1] !== undefined &&
  fs.existsSync(process.argv[1]) &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));

if (isDirect) {
  main().catch((err) => {
    console.error("[oneshot-video-studio] ERROR:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}

// Re-export render helpers for programmatic consumers
export { renderOverlay, renderStyledReel, renderStyledReelStills, STYLE_PRESETS, STYLE_PRESET_IDS };
