import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { StyledCaptionCue, StyledReelCopy } from "./compositions/StyledReel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, "..");
const FONTS_DIR = path.join(PACKAGE_ROOT, "public/fonts-6styles");
const GSAP_VENDOR_PATH = path.join(PACKAGE_ROOT, "public/vendor/gsap.min.js");

export const HYPERFRAMES_STYLE_IDS = ["creator-reel-editorial", "high-energy-morph"] as const;
export type HyperFramesStyleId = (typeof HYPERFRAMES_STYLE_IDS)[number];

export function isHyperFramesStyle(styleId: string): styleId is HyperFramesStyleId {
  return (HYPERFRAMES_STYLE_IDS as readonly string[]).includes(styleId);
}

export interface HyperFramesCliInfo {
  available: boolean;
  command: string | null;
  argsPrefix: string[];
  version: string | null;
  source: "env" | "bundled-npm" | "antigravity-skill" | "claude-skill" | "global-bin" | null;
}

function runProcess(
  bin: string,
  args: string[],
  opts: { cwd?: string; timeoutMs?: number } = {}
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd: opts.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let killed = false;
    const timer =
      opts.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            killed = true;
            child.kill("SIGKILL");
          }, opts.timeoutMs)
        : null;

    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: `${stderr}\n${err.message}` });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: killed ? 124 : (code ?? 1), stdout, stderr });
    });
  });
}

export function findHyperFramesCli(): HyperFramesCliInfo {
  const home = os.homedir();
  const candidates: Array<{
    path: string;
    isScript: boolean;
    source: HyperFramesCliInfo["source"];
  }> = [
    ...(process.env.HYPERFRAMES_CLI
      ? [{ path: process.env.HYPERFRAMES_CLI, isScript: process.env.HYPERFRAMES_CLI.endsWith(".mjs") || process.env.HYPERFRAMES_CLI.endsWith(".js"), source: "env" as const }]
      : []),
    { path: path.join(PACKAGE_ROOT, "node_modules", ".bin", process.platform === "win32" ? "hyperframes.cmd" : "hyperframes"), isScript: false, source: "bundled-npm" },
    { path: path.join(home, ".gemini/config/skills/hyperframes/scripts/plugin-cli.mjs"), isScript: true, source: "antigravity-skill" },
    { path: path.join(home, ".claude/skills/hyperframes/scripts/plugin-cli.mjs"), isScript: true, source: "claude-skill" },
    { path: path.join(home, ".agents/skills/hyperframes/scripts/plugin-cli.mjs"), isScript: true, source: "antigravity-skill" },
    { path: "/opt/homebrew/bin/hyperframes", isScript: false, source: "global-bin" },
    { path: "/usr/local/bin/hyperframes", isScript: false, source: "global-bin" },
  ];

  for (const c of candidates) {
    if (fs.existsSync(c.path)) {
      return {
        available: true,
        command: c.isScript ? process.execPath : c.path,
        argsPrefix: c.isScript ? [c.path] : [],
        version: null,
        source: c.source,
      };
    }
  }

  return { available: false, command: null, argsPrefix: [], version: null, source: null };
}

export async function getHyperFramesStatus(): Promise<HyperFramesCliInfo> {
  const info = findHyperFramesCli();
  if (!info.available || !info.command) {
    // Also probe PATH for `hyperframes`
    const probe = await runProcess("hyperframes", ["--version"], { timeoutMs: 8000 });
    if (probe.code === 0) {
      const ver = probe.stdout.trim().split(/\s+/).pop() || "unknown";
      return { available: true, command: "hyperframes", argsPrefix: [], version: ver, source: "global-bin" };
    }
    return info;
  }
  const res = await runProcess(info.command, [...info.argsPrefix, "--version"], { timeoutMs: 10000 });
  const ver = res.code === 0 ? res.stdout.trim().split(/\s+/).pop() || null : null;
  return { ...info, version: ver };
}

/**
 * Detect natural speech pauses in a voiceover file via FFmpeg silencedetect,
 * returning 4 sorted cut timestamps (in seconds) that partition the video into 5 editorial beats.
 */
export async function detectVoiceBeatCuts(voicePath: string | null, durationSeconds: number): Promise<number[]> {
  const dur = Math.max(5.0, durationSeconds);
  const fallbackRatios = [0.205, 0.355, 0.528, 0.732];
  const fallback = fallbackRatios.map((r) => Number((dur * r).toFixed(3)));

  if (!voicePath || !fs.existsSync(voicePath)) return fallback;

  const res = await runProcess(
    "ffmpeg",
    ["-hide_banner", "-i", voicePath, "-af", "silencedetect=n=-32dB:d=0.16", "-f", "null", "-"],
    { timeoutMs: 15000 }
  );
  const log = `${res.stdout}\n${res.stderr}`;
  const pauses: Array<{ mid: number; len: number }> = [];
  let lastStart: number | null = null;
  for (const line of log.split(/\r?\n/)) {
    const ms = /silence_start:\s*([0-9.]+)/.exec(line);
    if (ms) {
      lastStart = Number(ms[1]);
      continue;
    }
    const me = /silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/.exec(line);
    if (me && lastStart !== null) {
      const end = Number(me[1]);
      const len = Number(me[2]);
      const mid = (lastStart + end) / 2;
      if (mid > 1.2 && mid < dur - 1.4) {
        pauses.push({ mid, len });
      }
      lastStart = null;
    }
  }

  if (pauses.length < 2) return fallback;

  // Pick the closest natural pause to each ideal editorial beat anchor, ensuring monotonic separation >= 1.2s
  const chosen: number[] = [];
  for (let i = 0; i < fallback.length; i++) {
    const target = fallback[i];
    const minAllowed = i === 0 ? 1.4 : chosen[i - 1] + 1.25;
    const maxAllowed = dur - (fallback.length - i) * 1.2;
    let best = Math.max(minAllowed, Math.min(maxAllowed, target));
    let bestDist = Infinity;
    for (const p of pauses) {
      if (p.mid < minAllowed || p.mid > maxAllowed) continue;
      const dist = Math.abs(p.mid - target);
      if (dist < bestDist && dist < dur * 0.14) {
        bestDist = dist;
        best = p.mid;
      }
    }
    chosen.push(Number(best.toFixed(3)));
  }
  return chosen;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function splitLeadAndPunch(phrase: string, fallbackLead: string, fallbackPunch: string): { lead: string; punch: string } {
  const clean = phrase.replace(/\s+/g, " ").trim();
  if (!clean) return { lead: fallbackLead, punch: fallbackPunch };
  const words = clean.split(" ");
  if (words.length <= 2) return { lead: fallbackLead, punch: clean };
  if (words.length <= 4) {
    return { lead: words.slice(0, 1).join(" "), punch: words.slice(1).join(" ") };
  }
  const punchCount = words.length >= 7 ? 3 : 2;
  return {
    lead: words.slice(0, words.length - punchCount).join(" "),
    punch: words.slice(words.length - punchCount).join(" "),
  };
}

function extractBeatPhrases(
  cuts: number[],
  durationSeconds: number,
  captions: StyledCaptionCue[],
  script: string | null | undefined,
  copy: StyledReelCopy,
  productName: string
): [string, string, string, string, string] {
  const boundaries = [0, ...cuts, durationSeconds];
  const fromCaptions: string[] = [];

  if (captions.length > 0) {
    for (let i = 0; i < 5; i++) {
      const a = boundaries[i];
      const b = boundaries[i + 1];
      const matched = captions.filter((c) => {
        const mid = (c.startSec + c.endSec) / 2;
        return mid >= a - 0.15 && mid < b + 0.15;
      });
      const joined = matched.map((m) => m.text.trim()).join(" ").trim();
      fromCaptions.push(joined);
    }
  } else if (script && script.trim()) {
    const parts = script
      .split(/[.!?,;:\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = 0; i < 5; i++) {
      fromCaptions.push(parts[i] ?? "");
    }
  }

  const p0 = fromCaptions[0] || copy.hookHeadline || productName || "Trải nghiệm thực tế";
  const p1 = fromCaptions[1] || copy.hookSubline || "Nhẹ tênh, không khó chịu";
  const p2 = fromCaptions[2] || copy.midLabel || "Chỉ cần một lượng nhỏ";
  const p3 = fromCaptions[3] || copy.midSubline || "Thấm ráo tức thì.";
  const p4 = fromCaptions[4] || copy.closingSub || "Gọn nhẹ dùng mỗi ngày";
  return [p0, p1, p2, p3, p4];
}

async function probeDuration(filePath: string): Promise<number> {
  const r = await runProcess("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);
  const val = Number(r.stdout.trim());
  return Number.isFinite(val) && val > 0 ? val : 15;
}

/**
 * Assemble a crisp 30fps CFR 1080x1920 multi-cut A-roll synced to the 5 voiceover beats,
 * alternating wide -> 1.24x punch-in -> wide -> 1.26x close-up -> 1.12x radiant eye-contact close-up.
 */
async function assembleBeatSyncedAroll(
  sourceVideoPath: string,
  outArollPath: string,
  cuts: number[],
  durationSeconds: number,
  cardsDir: string
): Promise<void> {
  const srcDur = await probeDuration(sourceVideoPath);
  const segBounds = [0, ...cuts, durationSeconds];
  const segLens = [0, 1, 2, 3, 4].map((i) => Math.max(0.6, segBounds[i + 1] - segBounds[i]));

  // Distribute source start offsets proportionally across the source clip so every beat shows fresh action
  const startRatios = [0.02, 0.22, 0.40, 0.56, 0.74];
  const framings = [
    { w: 1080, h: 1920, x: 0, y: 0 }, // Beat 1: natural wide
    { w: 1340, h: 2382, x: 130, y: 180 }, // Beat 2: 1.24x punch-in
    { w: 1080, h: 1920, x: 0, y: 0 }, // Beat 3: wide reveal
    { w: 1360, h: 2418, x: 140, y: 180 }, // Beat 4: 1.26x close-up
    { w: 1200, h: 2134, x: 60, y: 110 }, // Beat 5: 1.12x radiant payoff
  ];

  const filterParts: string[] = [];
  for (let i = 0; i < 5; i++) {
    const len = segLens[i];
    const maxStart = Math.max(0, srcDur - len - 0.15);
    const st = Math.min(maxStart, srcDur * startRatios[i]);
    const f = framings[i];
    // If source clip is shorter than segment length, tpad/loop safely via trim within srcDur
    const safeLen = Math.min(len, Math.max(0.5, srcDur - st));
    const speedFactor = safeLen < len - 0.05 ? len / safeLen : 1.0;
    const ptsExpr = speedFactor > 1.01 ? `(PTS-STARTPTS)*${speedFactor.toFixed(4)}` : "PTS-STARTPTS";
    filterParts.push(
      `[0:v]trim=start=${st.toFixed(3)}:duration=${safeLen.toFixed(3)},setpts=${ptsExpr},fps=30,scale=${f.w}:${f.h}:force_original_aspect_ratio=increase,crop=1080:1920:${f.x}:${f.y},setsar=1[v${i}]`
    );
  }
  filterParts.push(`[v0][v1][v2][v3][v4]concat=n=5:v=1:a=0,format=yuv420p[vout]`);

  const r = await runProcess("ffmpeg", [
    "-hide_banner",
    "-nostdin",
    "-y",
    "-i",
    sourceVideoPath,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    "-an",
    "-r",
    "30",
    "-fps_mode",
    "cfr",
    "-g",
    "30",
    "-keyint_min",
    "30",
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "16",
    outArollPath,
  ]);
  if (r.code !== 0) {
    throw new Error(`Không tạo được A-roll cắt nhịp HyperFrames: ${r.stderr.slice(-300)}`);
  }

  // Extract 2 short macro preview clips for floating tilted creator cards
  fs.mkdirSync(cardsDir, { recursive: true });
  const c1Start = Math.min(Math.max(0, srcDur - 3.6), srcDur * 0.18);
  const c2Start = Math.min(Math.max(0, srcDur - 3.6), srcDur * 0.58);
  for (const [idx, st] of [
    [1, c1Start],
    [2, c2Start],
  ] as const) {
    await runProcess("ffmpeg", [
      "-hide_banner",
      "-nostdin",
      "-y",
      "-ss",
      st.toFixed(2),
      "-t",
      Math.min(3.8, Math.max(1.2, srcDur - st)).toFixed(2),
      "-i",
      sourceVideoPath,
      "-an",
      "-r",
      "30",
      "-g",
      "30",
      "-vf",
      "scale=480:854:force_original_aspect_ratio=increase,crop=480:854",
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "20",
      path.join(cardsDir, `card${idx}.mp4`),
    ]);
  }
}

function buildCreatorReelEditorialHtml(params: {
  durationSeconds: number;
  cuts: number[];
  phrases: [string, string, string, string, string];
  productName: string;
  copy: StyledReelCopy;
  hasCutout: boolean;
}): string {
  const { durationSeconds: DUR, cuts, phrases, productName, copy, hasCutout } = params;
  const YEL = "#FAE67A";
  const productUpper = escapeHtml((copy.brandTag ?? productName ?? "CREATOR REVIEW").toUpperCase());

  const b1 = splitLeadAndPunch(phrases[0], "thật ra hồi đầu", "ngại dùng thử.");
  const b2Words = phrases[1].replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const b2Top = b2Words.length >= 4 ? b2Words.slice(0, Math.floor(b2Words.length / 3)).join(" ") : "nhưng mà";
  const b2Mid = b2Words.length >= 4 ? b2Words.slice(Math.floor(b2Words.length / 3), Math.ceil((b2Words.length * 2) / 3)).join(" ") : phrases[1] || "khác hẳn";
  const b2Bot = b2Words.length >= 4 ? b2Words.slice(Math.ceil((b2Words.length * 2) / 3)).join(" ") : "không khó chịu.";

  const b3 = splitLeadAndPunch(phrases[2], "nhưng em này chỉ cần", "một chạm nhẹ");
  const b4 = splitLeadAndPunch(phrases[3], "VỖ NHẸ VÀI GIÂY LÀ", "thấm ráo luôn.");

  const b3LeadTokens = b3.lead.split(" ").filter(Boolean);
  const b3PunchTokens = b3.punch.split(" ").filter(Boolean);
  const b4TrackTokens = b4.lead.toUpperCase().split(" ").filter(Boolean).slice(0, 6);
  const b4Serif = b4.punch;

  const ritualSpecs =
    copy.specs && copy.specs.length >= 3
      ? copy.specs.slice(0, 3).map((s) => (s.sub ? `${s.title} — ${s.sub}` : s.title))
      : [
          copy.specs?.[0]?.title ?? copy.hookSubline ?? "Gọn nhẹ, dùng cực tiết kiệm",
          copy.specs?.[1]?.title ?? copy.midLabel ?? "Cảm nhận rõ rệt chỉ sau vài giây",
          copy.specs?.[2]?.title ?? copy.midSubline ?? "Êm dịu • Phù hợp dùng mỗi ngày",
        ];

  const card1Label = escapeHtml((copy.hookEyebrow ?? "TEXTURE TEST").slice(0, 18).toUpperCase());
  const card2Label = escapeHtml((copy.badge ?? "REAL DETAIL").slice(0, 18).toUpperCase());

  const htmlParts: string[] = [];
  const tw: string[] = [];

  // ── Grades + Camera Punches + Blur-to-Focus Flash (tenfoldmarc looks.md) ──
  const BOLD_F = "contrast(1.07) saturate(.94) brightness(.98)";
  const GIRL_F = "sepia(.16) saturate(.94) contrast(.96) brightness(1.04) hue-rotate(-4deg)";
  const DUDE_F = "contrast(1.13) saturate(.86) brightness(.88) hue-rotate(-3deg)";
  const DUDE_SUBJ_F = "contrast(1.06) saturate(.90) brightness(1.0)";
  const FINAL_F = "contrast(1.06) saturate(1.03) brightness(1.01)";

  tw.push(`gsap.set('.g',{filter:'${BOLD_F}'});`);
  tw.push(`gsap.set(['.girlfx','.darkfx'],{autoAlpha:0});`);
  // Beat 2 punch-in
  tw.push(`tl.fromTo('#stage',{scale:1.07},{scale:1,duration:.34,ease:'power2.out',immediateRender:false},${(cuts[0] - 0.002).toFixed(3)});`);
  // Beat 3 Cool Girl warm grade + punch
  tw.push(`tl.set('.g',{filter:'${GIRL_F}'},${(cuts[1] - 0.002).toFixed(3)});`);
  tw.push(`tl.set('.dudefx',{autoAlpha:0},${(cuts[1] - 0.002).toFixed(3)});`);
  tw.push(`tl.set('.girlfx',{autoAlpha:1},${(cuts[1] - 0.002).toFixed(3)});`);
  tw.push(`tl.fromTo('#stage',{scale:1.06},{scale:1,duration:.34,ease:'power2.out',immediateRender:false},${(cuts[1] - 0.002).toFixed(3)});`);
  // Beat 4 Cool Dude studio grade + blur-to-focus flash + slow push-in
  tw.push(`tl.set('.g',{filter:'${DUDE_F}'},${(cuts[2] - 0.002).toFixed(3)});`);
  if (hasCutout) {
    tw.push(`tl.set('#cut',{filter:'${DUDE_SUBJ_F}'},${(cuts[2] - 0.002).toFixed(3)});`);
  }
  tw.push(`tl.set('.girlfx',{autoAlpha:0},${(cuts[2] - 0.002).toFixed(3)});`);
  tw.push(`tl.set('.darkfx',{autoAlpha:1},${(cuts[2] - 0.002).toFixed(3)});`);
  tw.push(
    `tl.fromTo('#stage',{filter:'blur(18px) brightness(1.32)'},{filter:'blur(0px) brightness(1)',duration:.44,ease:'power3.out',immediateRender:false},${(cuts[2] - 0.002).toFixed(3)});`
  );
  tw.push(`tl.set('#stage',{filter:'none'},${(cuts[2] + 0.45).toFixed(3)});`);
  tw.push(
    `tl.fromTo('#stage',{scale:1},{scale:1.055,duration:${Math.max(0.5, cuts[3] - cuts[2]).toFixed(3)},ease:'none',immediateRender:false},${cuts[2].toFixed(3)});`
  );
  // Beat 5 Radiant payoff + slow push-in
  tw.push(`tl.set('.g',{filter:'${FINAL_F}'},${(cuts[3] - 0.002).toFixed(3)});`);
  tw.push(`tl.set('.darkfx',{autoAlpha:0},${(cuts[3] - 0.002).toFixed(3)});`);
  tw.push(`tl.set('.dudefx',{autoAlpha:1},${(cuts[3] - 0.002).toFixed(3)});`);
  tw.push(`tl.fromTo('#stage',{scale:1.05},{scale:1,duration:.30,ease:'power2.out',immediateRender:false},${(cuts[3] - 0.002).toFixed(3)});`);
  tw.push(
    `tl.fromTo('#stage',{scale:1},{scale:1.045,duration:${Math.max(0.5, DUR - cuts[3] - 0.32).toFixed(3)},ease:'none',immediateRender:false},${(cuts[3] + 0.3).toFixed(3)});`
  );

  // ── Beat 1 & 2: Bold Kinetic Blur-Pop Words (zero ugly boxes) ──
  const C = "left:0;right:0;text-align:center;";
  const backHtml: string[] = [];
  const boldGroups: Array<{ a: number; b: number; words: Array<{ t: number; txt: string; cls: string; st: string }> }> = [
    {
      a: 0.05,
      b: cuts[0],
      words: [
        { t: 0.08, txt: b1.lead.toLowerCase(), cls: "sm", st: C + "top:1100px" },
        {
          t: Math.min(cuts[0] - 0.8, 0.95),
          txt: b1.punch.toLowerCase(),
          cls: hasCutout ? "big y back" : "big y",
          st: hasCutout ? C + "top:270px" : C + "top:1192px",
        },
      ],
    },
    {
      a: cuts[0],
      b: cuts[1],
      words: [
        { t: cuts[0] + 0.08, txt: b2Top.toLowerCase(), cls: "sm", st: C + "top:1060px" },
        { t: cuts[0] + Math.max(0.45, (cuts[1] - cuts[0]) * 0.28), txt: b2Mid.toLowerCase(), cls: "big y", st: C + "top:1145px" },
        { t: cuts[0] + Math.max(0.95, (cuts[1] - cuts[0]) * 0.58), txt: b2Bot.toLowerCase(), cls: "sm", st: C + "top:1318px" },
      ],
    },
  ];
  boldGroups.forEach((grp, g) => {
    grp.words.forEach((w, k) => {
      const wid = `w${g}-${k}`;
      const sizeClass = w.cls.includes("big") && w.txt.length > 14 ? w.cls.replace("big", "md") : w.cls;
      const el = `<div id="${wid}" class="dw ${sizeClass}" style="${w.st}">${escapeHtml(w.txt)}</div>`;
      if (sizeClass.includes("back")) backHtml.push(el);
      else htmlParts.push(el);
      tw.push(`gsap.set('#${wid}',{autoAlpha:0});`);
      tw.push(
        `tl.fromTo('#${wid}',{autoAlpha:0,scale:1.22,filter:'blur(20px)'},{autoAlpha:1,scale:1,filter:'blur(0px)',duration:.22,ease:'power3.out',immediateRender:false},${Math.max(grp.a, w.t - 0.04).toFixed(3)});`
      );
      tw.push(`tl.to('#${wid}',{autoAlpha:0,scale:.95,filter:'blur(14px)',duration:.13,ease:'power2.in'},${(grp.b - 0.13).toFixed(3)});`);
      tw.push(`tl.set('#${wid}',{autoAlpha:0},${grp.b.toFixed(3)});`);
    });
  });

  // ── Floating Tilted Macro Video Cards ──
  const cards = [
    { cid: "ccard1", file: "card1.mp4", label: card1Label, a: 0.42, b: cuts[0] - 0.06, x: 56, y: 645, rot: -6, track: 20 },
    { cid: "ccard2", file: "card2.mp4", label: card2Label, a: cuts[1] + 0.12, b: cuts[2] - 0.06, x: 748, y: 605, rot: 6, track: 21 },
  ];
  for (const c of cards) {
    const durCard = Math.max(0.5, c.b - c.a + 0.1);
    htmlParts.push(
      `<div id="${c.cid}" class="ccard" style="left:${c.x}px;top:${c.y}px"><div class="ctile"><video id="v${c.cid}" src="assets/cards/${c.file}" muted playsinline data-start="${Math.max(0, c.a - 0.05).toFixed(3)}" data-media-start="0" data-duration="${durCard.toFixed(3)}" data-track-index="${c.track}"></video></div><div class="chandle">${c.label}</div></div>`
    );
    tw.push(`gsap.set('#${c.cid}',{autoAlpha:0,rotation:${c.rot},scale:.42,y:55});`);
    tw.push(`tl.to('#${c.cid}',{autoAlpha:1,scale:1,y:0,duration:.42,ease:'back.out(1.6)'},${c.a.toFixed(3)});`);
    tw.push(`tl.to('#${c.cid}',{autoAlpha:0,scale:.72,y:-36,rotation:${(c.rot * 1.8).toFixed(1)},duration:.18,ease:'power2.in'},${(c.b - 0.18).toFixed(3)});`);
    tw.push(`tl.set('#${c.cid}',{autoAlpha:0},${c.b.toFixed(3)});`);
  }

  // ── Beat 3: Cool Girl Warm Editorial + Cormorant Italic Butter Yellow + Sparkles ✦ ──
  const girlA = cuts[1];
  const girlB = cuts[2];
  const girlSpan = Math.max(1.2, girlB - girlA);
  const gLeadSpans = b3LeadTokens
    .map((tok, k) => {
      const gid = `g0-0-${k}`;
      const t = girlA + 0.08 + k * Math.min(0.18, (girlSpan * 0.34) / Math.max(1, b3LeadTokens.length));
      tw.push(`tl.fromTo('#${gid}',{autoAlpha:0,y:16},{autoAlpha:1,y:0,duration:.26,ease:'power2.out',immediateRender:false},${t.toFixed(3)});`);
      return `<span id="${gid}" class="gw">${escapeHtml(tok.toLowerCase())}</span>`;
    })
    .join(" ");
  const gPunchStart = girlA + girlSpan * 0.36;
  const gPunchSpans = b3PunchTokens
    .map((tok, k) => {
      const gid = `g0-1-${k}`;
      const t = gPunchStart + k * Math.min(0.24, (girlSpan * 0.32) / Math.max(1, b3PunchTokens.length));
      tw.push(`tl.fromTo('#${gid}',{autoAlpha:0,y:24,scale:.9},{autoAlpha:1,y:0,scale:1,duration:.40,ease:'power3.out',immediateRender:false},${t.toFixed(3)});`);
      return `<span id="${gid}" class="gw">${escapeHtml(tok.toLowerCase())}</span>`;
    })
    .join(" ");
  const gPunchSize = b3.punch.length > 15 ? 114 : 142;
  htmlParts.push(`<div id="gblock" class="gcap" style="top:1065px"><div class="s">${gLeadSpans}</div><div class="e" style="font-size:${gPunchSize}px">${gPunchSpans}</div></div>`);
  tw.push(`gsap.set('#gblock .gw',{autoAlpha:0});`);
  tw.push(`tl.to('#gblock',{autoAlpha:0,duration:.14},${(girlB - 0.14).toFixed(3)});`);
  tw.push(`tl.set('#gblock',{autoAlpha:0},${girlB.toFixed(3)});`);

  const sparkles = [
    { x: 128, y: 1140, sz: 56, t: gPunchStart + 0.04 },
    { x: 908, y: 1185, sz: 44, t: gPunchStart + 0.22 },
    { x: 225, y: 1042, sz: 34, t: gPunchStart + 0.44 },
  ];
  sparkles.forEach((sp, k) => {
    htmlParts.push(`<div id="sp${k}" class="spark" style="left:${sp.x}px;top:${sp.y}px;font-size:${sp.sz}px">&#10022;</div>`);
    tw.push(`gsap.set('#sp${k}',{autoAlpha:0,scale:0});`);
    tw.push(`tl.to('#sp${k}',{autoAlpha:1,scale:1,duration:.30,ease:'back.out(2.5)'},${sp.t.toFixed(3)});`);
    tw.push(`tl.to('#sp${k}',{scale:.68,duration:.38,yoyo:true,repeat:1,ease:'sine.inOut'},${(sp.t + 0.3).toFixed(3)});`);
    tw.push(`tl.to('#sp${k}',{autoAlpha:0,duration:.14},${(girlB - 0.14).toFixed(3)});`);
    tw.push(`tl.set('#sp${k}',{autoAlpha:0},${girlB.toFixed(3)});`);
  });

  // ── Beat 4: Cool Dude Studio Editorial + scaleX Tracked Caps + Masked Char-by-Char Serif + Light Sweep ──
  const dudeA = cuts[2];
  const dudeB = cuts[3];
  const dudeSpan = Math.max(1.2, dudeB - dudeA);
  const trackSpans = b4TrackTokens
    .map((w, k) => {
      const t = dudeA + 0.12 + k * Math.min(0.16, (dudeSpan * 0.28) / Math.max(1, b4TrackTokens.length));
      tw.push(`gsap.set('#tw-${k}',{autoAlpha:0});`);
      tw.push(
        `tl.fromTo('#tw-${k}',{autoAlpha:0,scaleX:1.45,filter:'blur(8px)'},{autoAlpha:1,scaleX:1,filter:'blur(0px)',duration:.44,ease:'power3.out',immediateRender:false},${t.toFixed(3)});`
      );
      return `<span id="tw-${k}" class="tw">${escapeHtml(w)}</span>`;
    })
    .join("");
  htmlParts.push(`<div id="tline" class="track${b4TrackTokens.length >= 3 ? " spread" : ""}" style="top:1095px">${trackSpans}</div>`);
  tw.push(`tl.to('#tline',{autoAlpha:0,filter:'blur(6px)',duration:.16},${(dudeB - 0.16).toFixed(3)});`);
  tw.push(`tl.set('#tline',{autoAlpha:0},${dudeB.toFixed(3)});`);

  const serifStart = dudeA + Math.min(0.95, dudeSpan * 0.34);
  const serifChars = [...b4Serif.toLowerCase()]
    .map((ch) => `<span class="mk"><span class="ch">${ch === " " ? "&nbsp;" : escapeHtml(ch)}</span></span>`)
    .join("");
  const serifSize = b4Serif.length > 16 ? 112 : 138;
  htmlParts.push(`<div id="smain" class="serif it" style="top:1165px;font-size:${serifSize}px">${serifChars}</div>`);
  tw.push(`gsap.set('#smain',{autoAlpha:0});`);
  tw.push(`tl.set('#smain',{autoAlpha:1},${serifStart.toFixed(3)});`);
  tw.push(`tl.fromTo('#smain .ch',{yPercent:115},{yPercent:0,duration:.58,ease:'expo.out',stagger:.024,immediateRender:false},${serifStart.toFixed(3)});`);
  tw.push(`tl.fromTo('#smain',{scale:1.06,filter:'blur(6px)'},{scale:1,filter:'blur(0px)',duration:.40,ease:'power3.out',immediateRender:false},${serifStart.toFixed(3)});`);
  tw.push(`tl.to('#smain',{autoAlpha:0,y:-14,filter:'blur(10px)',duration:.16,ease:'power2.in'},${(dudeB - 0.16).toFixed(3)});`);
  tw.push(`tl.set('#smain',{autoAlpha:0},${dudeB.toFixed(3)});`);

  htmlParts.push(`<div id="sweep" class="fx"></div>`);
  tw.push(`gsap.set('#sweep',{autoAlpha:0});`);
  tw.push(`tl.set('#sweep',{autoAlpha:1},${(dudeA + 0.12).toFixed(3)});`);
  tw.push(`tl.fromTo('#sweep',{backgroundPosition:'130% 0%'},{backgroundPosition:'-30% 0%',duration:1.35,ease:'power2.inOut',immediateRender:false},${(dudeA + 0.12).toFixed(3)});`);
  tw.push(`tl.set('#sweep',{autoAlpha:0},${(dudeA + 1.5).toFixed(3)});`);

  // ── Beat 5: Radiant Payoff + Staggered Frosted Ritual Card (strictly above y=1470 safe line) ──
  const finA = cuts[3];
  htmlParts.push(`
  <div id="ritual">
    <div class="rkicker">${productUpper}</div>
    <div class="rrow" id="rr0"><span class="rnum">01</span><span>${escapeHtml(ritualSpecs[0])}</span></div>
    <div class="rrow" id="rr1"><span class="rnum">02</span><span>${escapeHtml(ritualSpecs[1])}</span></div>
    <div class="rrow" id="rr2"><span class="rnum">03</span><span>${escapeHtml(ritualSpecs[2])}</span></div>
  </div>`);
  tw.push(`gsap.set('#ritual',{autoAlpha:0,y:34,scale:.94});`);
  tw.push(`gsap.set('.rrow',{autoAlpha:0,x:-24});`);
  tw.push(`tl.to('#ritual',{autoAlpha:1,y:0,scale:1,duration:.42,ease:'power3.out'},${(finA + 0.12).toFixed(3)});`);
  tw.push(`tl.to('#rr0',{autoAlpha:1,x:0,duration:.34,ease:'power3.out'},${(finA + 0.34).toFixed(3)});`);
  tw.push(`tl.to('#rr1',{autoAlpha:1,x:0,duration:.34,ease:'power3.out'},${(finA + 0.88).toFixed(3)});`);
  tw.push(`tl.to('#rr2',{autoAlpha:1,x:0,duration:.34,ease:'power3.out'},${(finA + 1.42).toFixed(3)});`);

  const cutoutTag = hasCutout
    ? `<div id="cutwrap"><video id="cut" class="full g" src="assets/subject.webm" muted playsinline data-start="0" data-media-start="0" data-duration="${DUR.toFixed(3)}" data-track-index="1"></video></div>`
    : "";

  return `<!doctype html>
<html lang="vi" data-resolution="portrait">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<link rel="stylesheet" href="assets/fonts/fonts.css" />
<script src="assets/vendor/gsap.min.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#09090B}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:#09090B}
#stage{position:absolute;inset:0;transform-origin:50% 42%}
.full{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#bgv{z-index:0}
.dw.back{z-index:3}
#cutwrap{position:absolute;inset:0;z-index:4}
.fx{position:absolute;inset:0;pointer-events:none}
#dtone{z-index:7;background:linear-gradient(180deg,rgba(20,50,70,.12),rgba(55,35,20,.08));mix-blend-mode:soft-light}
#dvig{z-index:7;background:radial-gradient(95% 62% at 50% 44%,rgba(0,0,0,0) 56%,rgba(0,0,0,.38) 100%)}
#dgrad{z-index:7;background:linear-gradient(180deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,0) 20%,rgba(0,0,0,0) 52%,rgba(0,0,0,.62) 100%)}
#gwarm{z-index:7;background:linear-gradient(180deg,rgba(255,224,196,.12),rgba(255,190,160,.18));mix-blend-mode:soft-light}
#gvig{z-index:7;background:radial-gradient(115% 68% at 50% 44%,rgba(255,255,255,0) 50%,rgba(62,34,20,.36) 100%)}
#ggrad{z-index:7;background:linear-gradient(180deg,rgba(50,28,18,.22) 0%,rgba(50,28,18,0) 25%,rgba(50,28,18,0) 54%,rgba(38,20,12,.68) 100%)}
#ktone{z-index:7;background:linear-gradient(180deg,rgba(14,44,68,.28),rgba(10,18,32,.30));mix-blend-mode:soft-light}
#kvig{z-index:7;background:radial-gradient(84% 58% at 50% 42%,rgba(0,0,0,0) 42%,rgba(0,0,0,.52) 100%)}
#kgrad{z-index:7;background:linear-gradient(180deg,rgba(0,0,0,0) 52%,rgba(0,0,0,.70) 100%)}
.ccard{position:absolute;z-index:8;width:255px}
.ctile{width:255px;height:390px;border-radius:26px;overflow:hidden;background:#111;border:4px solid rgba(255,252,245,.94);box-shadow:0 28px 65px rgba(0,0,0,.46)}
.ctile video{width:100%;height:100%;object-fit:cover;display:block}
.chandle{margin:12px auto 0;width:max-content;padding:7px 16px;border-radius:999px;background:rgba(12,12,16,.82);color:#FFFDF8;font:700 20px 'Plus Jakarta Sans',sans-serif;letter-spacing:.04em}
.dw{position:absolute;z-index:9;color:#FFFFFF;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;letter-spacing:-.045em;line-height:.96;text-shadow:0 10px 38px rgba(0,0,0,.62),0 2px 10px rgba(0,0,0,.42);transform-origin:50% 55%;white-space:nowrap}
.sm{font-size:62px;font-weight:700;letter-spacing:-.03em}
.md{font-size:102px;font-weight:800;letter-spacing:-.04em}
.big{font-size:134px;font-weight:800;letter-spacing:-.045em}
.y{color:${YEL}}
.gcap{position:absolute;left:0;right:0;z-index:9;text-align:center;color:#FFF8EF;text-shadow:0 4px 28px rgba(45,22,12,.68)}
.gcap .s{font:500 52px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.02em;line-height:1.18}
.gcap .e{font:italic 600 142px 'Cormorant Garamond',serif;line-height:.94;color:${YEL};margin:6px 0 8px}
.gw{display:inline-block}
.spark{position:absolute;z-index:9;color:${YEL};line-height:1;text-shadow:0 0 22px rgba(250,230,122,.7)}
.track{position:absolute;left:76px;right:105px;z-index:9;text-align:center;color:#F2EFE9;font:600 30px 'Plus Jakarta Sans',sans-serif;text-shadow:0 3px 16px rgba(0,0,0,.7);white-space:nowrap}
.track.spread{display:flex;justify-content:space-between}
.track .tw{display:inline-block;letter-spacing:.26em;transform-origin:50% 50%}
.serif{position:absolute;left:0;right:0;z-index:9;text-align:center;color:#F7F4EE;font-family:'Cormorant Garamond',serif;font-weight:600;line-height:1.12;letter-spacing:-.015em;white-space:nowrap;text-shadow:0 12px 42px rgba(0,0,0,.58)}
.serif.it{font-style:italic}
.serif .mk{display:inline-block;overflow:hidden;padding:0 .02em .16em;margin-bottom:-.16em;vertical-align:bottom}
.serif .ch{display:inline-block}
#sweep{z-index:8;mix-blend-mode:screen;background:linear-gradient(108deg,rgba(255,244,226,0) 36%,rgba(255,244,226,.28) 50%,rgba(255,244,226,0) 64%);background-size:260% 100%;background-repeat:no-repeat}
#ritual{position:absolute;left:58px;right:112px;top:1100px;z-index:9;background:rgba(16,15,14,.68);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,248,236,.28);border-radius:26px;padding:28px 32px;box-shadow:0 24px 60px rgba(0,0,0,.38)}
.rkicker{font:700 22px 'Plus Jakarta Sans',sans-serif;letter-spacing:.22em;color:${YEL};margin-bottom:18px}
.rrow{display:flex;align-items:center;gap:18px;font:600 31px 'Plus Jakarta Sans',sans-serif;color:#FFFDF8;padding:11px 0;border-top:1px solid rgba(255,248,236,.14)}
.rrow:first-of-type{border-top:none}
.rnum{font:700 22px 'Plus Jakarta Sans',sans-serif;color:${YEL};opacity:.9;min-width:34px}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${DUR.toFixed(3)}" data-width="1080" data-height="1920">
  <div id="stage">
    <video id="bgv" class="full g" src="assets/aroll.mp4" muted playsinline data-start="0" data-media-start="0" data-duration="${DUR.toFixed(3)}" data-track-index="0"></video>
    ${backHtml.join("\n")}
    ${cutoutTag}
  </div>
  <div id="dtone" class="fx dudefx"></div><div id="dvig" class="fx dudefx"></div><div id="dgrad" class="fx dudefx"></div>
  <div id="gwarm" class="fx girlfx"></div><div id="gvig" class="fx girlfx"></div><div id="ggrad" class="fx girlfx"></div>
  <div id="ktone" class="fx darkfx"></div><div id="kvig" class="fx darkfx"></div><div id="kgrad" class="fx darkfx"></div>
  ${htmlParts.join("\n")}
</div>
<script>
const tl = gsap.timeline({ paused: true });
${tw.join("\n")}
tl.set({}, {}, ${DUR.toFixed(3)});
window.__timelines["main"] = tl;
</script>
</body>
</html>`;
}

function buildHighEnergyMorphHtml(params: {
  durationSeconds: number;
  cuts: number[];
  phrases: [string, string, string, string, string];
  productName: string;
  copy: StyledReelCopy;
}): string {
  const { durationSeconds: DUR, cuts, phrases, productName, copy } = params;
  const endCardAt = Math.max(cuts[3] + 1.8, DUR - 1.68);
  const brand = escapeHtml((copy.brandTag ?? productName ?? "PRODUCT LAUNCH").toUpperCase());
  const hookMain = escapeHtml((copy.hookHeadline ?? phrases[0] ?? productName).toUpperCase().slice(0, 26));
  const hookSub = escapeHtml((copy.hookSubline ?? phrases[1] ?? "Trải nghiệm khác biệt ngay lập tức.").slice(0, 38));
  const tripATxt = escapeHtml((copy.specs?.[0]?.title ?? "NHẸ TÊNH").toUpperCase().slice(0, 18));
  const tripBTxt = escapeHtml((copy.specs?.[1]?.title ?? "HIỆU QUẢ NGAY").toUpperCase().slice(0, 18));
  const tripBSub = escapeHtml((copy.midSubline ?? "tinh gọn đến từng chi tiết").slice(0, 32));
  const liveTag = escapeHtml((copy.badge ?? "REAL TEST · LIVE").toUpperCase().slice(0, 24));

  const pillShort = escapeHtml((productName.split(" ").slice(0, 2).join(" ") || "DEMO").toUpperCase());
  const morphTitle = escapeHtml((copy.midLabel ?? "Kiểm chứng hiệu quả thực tế").slice(0, 32));
  const morphSub = escapeHtml((copy.hookEyebrow ?? "REAL-TIME PERFORMANCE").toUpperCase().slice(0, 30));
  const morphFoot = escapeHtml((copy.metric?.label ?? "HOÀN TẤT TRONG VÀI GIÂY").toUpperCase().slice(0, 28));

  const stack = [
    {
      num: "01",
      tit: escapeHtml((copy.specs?.[0]?.title ?? "Thiết kế gọn").slice(0, 18)),
      sub: escapeHtml((copy.specs?.[0]?.sub ?? "Dễ dùng mỗi ngày").slice(0, 24)),
    },
    {
      num: "02",
      tit: escapeHtml((copy.specs?.[1]?.title ?? "Hiệu quả nhanh").slice(0, 18)),
      sub: escapeHtml((copy.specs?.[1]?.sub ?? "Cảm nhận tức thì").slice(0, 24)),
    },
    {
      num: "03",
      tit: escapeHtml((copy.specs?.[2]?.title ?? "An toàn êm dịu").slice(0, 18)),
      sub: escapeHtml((copy.specs?.[2]?.sub ?? "Không gây khó chịu").slice(0, 24)),
    },
  ];

  const tw: string[] = [
    "gsap.set('#stage',{scale:1.06});",
    `tl.to('#stage',{scale:1.0,duration:${Math.max(0.8, cuts[0] - 0.25).toFixed(3)},ease:'power2.out'},0.15);`,
    `tl.fromTo('#stage',{scale:1.12,filter:'blur(12px)'},{scale:1.0,filter:'blur(0px)',duration:.32,ease:'power3.out',immediateRender:false},${(cuts[0] + (cuts[1] - cuts[0]) * 0.64).toFixed(3)});`,
    `tl.set('#stage',{filter:'none'},${(cuts[0] + (cuts[1] - cuts[0]) * 0.64 + 0.34).toFixed(3)});`,
    `tl.fromTo('#stage',{scale:1.08},{scale:1.0,duration:.28,ease:'power2.out',immediateRender:false},${(cuts[1] - 0.002).toFixed(3)});`,
    `tl.fromTo('#stage',{scale:1.10,x:38,filter:'blur(14px)'},{scale:1.0,x:0,filter:'blur(0px)',duration:.30,ease:'power3.out',immediateRender:false},${(cuts[2] - 0.002).toFixed(3)});`,
    `tl.set('#stage',{filter:'none'},${(cuts[2] + 0.32).toFixed(3)});`,
    `tl.fromTo('#stage',{scale:1.07},{scale:1.0,duration:.28,ease:'power2.out',immediateRender:false},${(cuts[3] - 0.002).toFixed(3)});`,
    `tl.to('#stage',{scale:1.05,duration:${Math.max(0.5, endCardAt - cuts[3] - 0.3).toFixed(3)},ease:'none'},${(cuts[3] + 0.3).toFixed(3)});`,
  ];

  const slatsHtml: string[] = [];
  for (let i = 0; i < 7; i++) {
    slatsHtml.push(`<div id="slat${i}" class="slat" style="left:${(i * (1080 / 7)).toFixed(2)}px;width:${(1080 / 7 + 1.5).toFixed(2)}px"></div>`);
    tw.push(`tl.to('#slat${i}',{scaleX:0,duration:.42,ease:'power3.inOut'},${(0.22 + i * 0.065).toFixed(3)});`);
  }
  tw.push(
    "gsap.set('#sparkline',{scaleX:0,autoAlpha:1});",
    "tl.to('#sparkline',{scaleX:1,duration:.18,ease:'power3.out'},0.02);",
    "tl.to('#sparkline',{scaleY:0,autoAlpha:0,duration:.16,ease:'power2.in'},0.26);",
    "tl.set('#shutters',{autoAlpha:0},1.15);",
    "gsap.set(['#h1','#h2','#hchip'],{autoAlpha:0});",
    "tl.fromTo('#hchip',{autoAlpha:0,y:24,scale:.88},{autoAlpha:1,y:0,scale:1,duration:.26,ease:'back.out(1.6)'},0.62);",
    "tl.fromTo('#h1',{autoAlpha:0,y:40,scale:1.12},{autoAlpha:1,y:0,scale:1,duration:.28,ease:'power3.out'},0.78);",
    "tl.fromTo('#h2',{autoAlpha:0,y:40,scale:1.14},{autoAlpha:1,y:0,scale:1,duration:.28,ease:'back.out(1.5)'},1.24);",
    `tl.to(['#hchip','#h1','#h2'],{autoAlpha:0,y:-24,duration:.16,ease:'power2.in'},${(cuts[0] - 0.2).toFixed(3)});`,
    `tl.set(['#hchip','#h1','#h2'],{autoAlpha:0},${(cuts[0] - 0.02).toFixed(3)});`
  );

  // Scene 2: Colour Flood -> Kinetic Triplet -> Iris Wipe
  const s2Span = Math.max(1.6, cuts[1] - cuts[0]);
  const t2B = cuts[0] + s2Span * 0.33;
  const t2C = cuts[0] + s2Span * 0.65;
  tw.push(
    "gsap.set('#flood',{autoAlpha:0,scaleY:0.015,transformOrigin:'50% 50%'});",
    `tl.set('#flood',{autoAlpha:1},${(cuts[0] - 0.13).toFixed(3)});`,
    `tl.to('#flood',{scaleY:1,duration:.18,ease:'power3.inOut'},${(cuts[0] - 0.13).toFixed(3)});`,
    `tl.set('#flood',{autoAlpha:0},${(cuts[0] + 0.09).toFixed(3)});`,
    "gsap.set('#tripA',{autoAlpha:0});",
    "gsap.set('#tripA-txt',{scale:1.18,y:32});",
    `tl.set('#tripA',{autoAlpha:1},${cuts[0].toFixed(3)});`,
    `tl.to('#tripA-txt',{scale:1,y:0,duration:.24,ease:'back.out(1.6)'},${(cuts[0] + 0.01).toFixed(3)});`,
    `tl.set('#tripA',{autoAlpha:0},${t2B.toFixed(3)});`,
    "gsap.set('#tripB',{autoAlpha:0});",
    "gsap.set('#tripB-txt',{scale:1.22,y:26});",
    `tl.set('#tripB',{autoAlpha:1},${t2B.toFixed(3)});`,
    `tl.to('#tripB-txt',{scale:1,y:0,duration:.24,ease:'back.out(1.7)'},${(t2B + 0.01).toFixed(3)});`,
    `tl.to('#tripB-bg',{y:-48,duration:${(t2C - t2B).toFixed(3)},ease:'none'},${t2B.toFixed(3)});`,
    `tl.to('#tripB',{clipPath:'circle(0% at 50% 50%)',duration:.26,ease:'power3.in'},${(t2C - 0.12).toFixed(3)});`,
    `tl.set('#tripB',{autoAlpha:0},${(t2C + 0.16).toFixed(3)});`,
    "gsap.set('#liveTag',{autoAlpha:0,y:22});",
    `tl.to('#liveTag',{autoAlpha:1,y:0,duration:.22,ease:'power3.out'},${(t2C + 0.04).toFixed(3)});`,
    `tl.set('#liveTag',{autoAlpha:0},${(cuts[1] - 0.02).toFixed(3)});`
  );

  // Scene 3: One-Shape Morphing Pill -> Meter Card
  const s3A = cuts[1];
  const s3B = cuts[2];
  tw.push(
    "gsap.set('#morphWrap',{autoAlpha:0,y:36,scale:.88});",
    "gsap.set('#morphGhost',{autoAlpha:0});",
    "gsap.set('#morphContent',{autoAlpha:0});",
    "gsap.set('#mbarFill',{scaleX:0,transformOrigin:'0% 50%'});",
    "gsap.set('#mDone',{autoAlpha:0,scale:.75});",
    "gsap.set('#cursor',{autoAlpha:0,x:320,y:260});",
    `tl.to('#morphWrap',{autoAlpha:1,y:0,scale:1,duration:.30,ease:'back.out(1.5)'},${(s3A + 0.06).toFixed(3)});`,
    `tl.to('#cursor',{autoAlpha:1,x:130,y:40,duration:.36,ease:'power3.out'},${(s3A + 0.27).toFixed(3)});`,
    `tl.to('#cursor',{scale:.82,duration:.08,yoyo:true,repeat:1,ease:'power2.inOut'},${(s3A + 0.64).toFixed(3)});`,
    `tl.to('#morphShell',{scale:.95,duration:.08,yoyo:true,repeat:1,ease:'power2.inOut'},${(s3A + 0.64).toFixed(3)});`,
    `tl.to('#morphGhost',{autoAlpha:1,duration:.18},${(s3A + 0.74).toFixed(3)});`,
    `tl.to('#pillLabel',{autoAlpha:0,duration:.14},${(s3A + 0.72).toFixed(3)});`,
    `tl.to('#morphShell',{width:905,height:248,borderRadius:28,backgroundColor:'rgba(11,11,16,0.92)',duration:.44,ease:'power3.inOut'},${(s3A + 0.74).toFixed(3)});`,
    `tl.to('#cursor',{autoAlpha:0,x:420,y:140,duration:.30,ease:'power2.in'},${(s3A + 0.84).toFixed(3)});`,
    `tl.to('#morphContent',{autoAlpha:1,duration:.24,ease:'power2.out'},${(s3A + 1.06).toFixed(3)});`,
    `tl.to('#mbarFill',{scaleX:1,duration:.88,ease:'power2.inOut'},${(s3A + 1.2).toFixed(3)});`,
    `tl.to('#mDone',{autoAlpha:1,scale:1,duration:.26,ease:'back.out(2.0)'},${Math.min(s3B - 0.45, s3A + 1.92).toFixed(3)});`,
    `tl.to(['#morphWrap','#morphGhost'],{autoAlpha:0,y:28,scale:.92,duration:.16,ease:'power2.in'},${(s3B - 0.18).toFixed(3)});`,
    `tl.set(['#morphWrap','#morphGhost'],{autoAlpha:0},${(s3B - 0.01).toFixed(3)});`
  );

  // Scene 4: Stretching Tab Pill Comparison
  const s4A = cuts[2];
  const s4B = cuts[3];
  const tabFlip = s4A + Math.min(1.05, (s4B - s4A) * 0.36);
  tw.push(
    "gsap.set('#tabPanel',{autoAlpha:0,y:44});",
    "gsap.set('#tabRowsB',{autoAlpha:0,x:24});",
    "gsap.set('#tabPill',{x:0,scaleX:1});",
    `tl.to('#tabPanel',{autoAlpha:1,y:0,duration:.32,ease:'power3.out'},${(s4A + 0.08).toFixed(3)});`,
    `tl.to('#tabPill',{scaleX:1.24,duration:.18,ease:'power2.in'},${tabFlip.toFixed(3)});`,
    `tl.to('#tabPill',{x:434,duration:.36,ease:'power3.inOut'},${tabFlip.toFixed(3)});`,
    `tl.to('#tabPill',{scaleX:1.0,duration:.18,ease:'power2.out'},${(tabFlip + 0.2).toFixed(3)});`,
    `tl.to('#tabLblA',{color:'#94A3B8',duration:.20},${(tabFlip + 0.07).toFixed(3)});`,
    `tl.to('#tabLblB',{color:'#FFFFFF',duration:.20},${(tabFlip + 0.13).toFixed(3)});`,
    `tl.to('#tabRowsA',{autoAlpha:0,x:-24,duration:.18,ease:'power2.in'},${(tabFlip + 0.07).toFixed(3)});`,
    `tl.to('#tabRowsB',{autoAlpha:1,x:0,duration:.28,ease:'power3.out'},${(tabFlip + 0.21).toFixed(3)});`,
    `tl.to('#tabPanel',{autoAlpha:0,y:32,duration:.16,ease:'power2.in'},${(s4B - 0.18).toFixed(3)});`,
    `tl.set('#tabPanel',{autoAlpha:0},${(s4B - 0.01).toFixed(3)});`
  );

  // Scene 5: Spring Stack Fan-Out -> Dot Flood -> Launch End Card
  const s5A = cuts[3];
  tw.push(
    "gsap.set('#stackWrap',{autoAlpha:0});",
    "gsap.set(['#sc0','#sc1','#sc2'],{x:0,y:40,rotation:0,scale:.9});",
    `tl.set('#stackWrap',{autoAlpha:1},${(s5A + 0.06).toFixed(3)});`,
    `tl.to('#sc2',{x:-286,y:18,rotation:-7,scale:1,duration:.52,ease:'back.out(1.2)'},${(s5A + 0.1).toFixed(3)});`,
    `tl.to('#sc1',{x:0,y:-18,rotation:0,scale:1.03,duration:.52,ease:'back.out(1.7)'},${(s5A + 0.2).toFixed(3)});`,
    `tl.to('#sc0',{x:286,y:20,rotation:7,scale:1,duration:.52,ease:'back.out(2.3)'},${(s5A + 0.3).toFixed(3)});`,
    "gsap.set('#endDot',{autoAlpha:0,scale:0.05});",
    "gsap.set('#endCard',{autoAlpha:0});",
    "gsap.set(['#ecTitle','#ecSub','#ecRule','#ecCta'],{autoAlpha:0,y:26});",
    `tl.set('#endDot',{autoAlpha:1},${(endCardAt - 0.15).toFixed(3)});`,
    `tl.to('#endDot',{scale:42,duration:.30,ease:'power3.in'},${(endCardAt - 0.15).toFixed(3)});`,
    `tl.set('#stackWrap',{autoAlpha:0},${(endCardAt + 0.04).toFixed(3)});`,
    `tl.set('#endCard',{autoAlpha:1},${(endCardAt + 0.04).toFixed(3)});`,
    `tl.to('#endDot',{autoAlpha:0,duration:.16},${(endCardAt + 0.08).toFixed(3)});`,
    `tl.to('#ecTitle',{autoAlpha:1,y:0,duration:.34,ease:'power3.out'},${(endCardAt + 0.12).toFixed(3)});`,
    `tl.to('#ecSub',{autoAlpha:1,y:0,duration:.32,ease:'power3.out'},${(endCardAt + 0.28).toFixed(3)});`,
    `tl.to('#ecRule',{autoAlpha:1,y:0,scaleX:1,duration:.28,ease:'power2.out'},${(endCardAt + 0.4).toFixed(3)});`,
    `tl.to('#ecCta',{autoAlpha:1,y:0,duration:.28,ease:'back.out(1.5)'},${(endCardAt + 0.5).toFixed(3)});`,
    "gsap.set(['#hud2','#hud3','#hud4','#hud5'],{autoAlpha:0});",
    `tl.set('#hud1',{autoAlpha:0},${cuts[0].toFixed(3)}); tl.set('#hud2',{autoAlpha:1},${cuts[0].toFixed(3)});`,
    `tl.set('#hud2',{autoAlpha:0},${cuts[1].toFixed(3)}); tl.set('#hud3',{autoAlpha:1},${cuts[1].toFixed(3)});`,
    `tl.set('#hud3',{autoAlpha:0},${cuts[2].toFixed(3)}); tl.set('#hud4',{autoAlpha:1},${cuts[2].toFixed(3)});`,
    `tl.set('#hud4',{autoAlpha:0},${cuts[3].toFixed(3)}); tl.set('#hud5',{autoAlpha:1},${cuts[3].toFixed(3)});`
  );

  return `<!doctype html>
<html lang="vi" data-resolution="portrait">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<link rel="stylesheet" href="assets/fonts/fonts.css" />
<script src="assets/vendor/gsap.min.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0B0B10}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:#0B0B10;font-family:'Plus Jakarta Sans',sans-serif}
#stage{position:absolute;inset:0;transform-origin:50% 44%}
#bgv{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.08) saturate(1.04)}
#scrim{position:absolute;inset:0;pointer-events:none;z-index:4;background:linear-gradient(180deg,rgba(11,11,16,.38) 0%,rgba(11,11,16,0) 22%,rgba(11,11,16,0) 52%,rgba(11,11,16,.72) 100%)}
#hud{position:absolute;left:46px;right:46px;top:236px;z-index:30;display:flex;justify-content:space-between;align-items:center;font:700 18px 'Plus Jakarta Sans',monospace;letter-spacing:.14em;color:rgba(255,255,255,.76);pointer-events:none;text-shadow:0 2px 10px rgba(0,0,0,.55)}
.hudpill{background:rgba(11,11,16,.55);border:1px solid rgba(255,255,255,.22);padding:7px 14px;border-radius:8px;display:flex;align-items:center;gap:10px;white-space:nowrap}
.recdot{width:10px;height:10px;border-radius:50%;background:#FF4F1A;box-shadow:0 0 12px #FF4F1A}
.hudsc{position:absolute;right:0;top:0}
#shutters{position:absolute;inset:0;z-index:40;pointer-events:none}
.slat{position:absolute;top:0;bottom:0;background:#0B0B10;border-right:1.5px solid rgba(255,255,255,.16);transform-origin:50% 50%}
#sparkline{position:absolute;left:0;right:0;top:957px;height:6px;background:#FF4F1A;box-shadow:0 0 32px #FF4F1A;z-index:45;transform-origin:50% 50%}
#hchip{position:absolute;left:64px;top:1058px;z-index:18;background:#FF4F1A;color:#FFFFFF;font:800 22px 'Plus Jakarta Sans',monospace;letter-spacing:.12em;padding:9px 18px;border-radius:8px}
#h1{position:absolute;left:64px;right:100px;top:1122px;z-index:18;color:#FFFFFF;font:800 84px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.045em;line-height:1.02;text-shadow:0 10px 36px rgba(0,0,0,.6)}
#h2{position:absolute;left:64px;right:100px;top:1232px;z-index:18;color:#EDEBE4;font:italic 600 78px 'Cormorant Garamond',serif;line-height:1.05;text-shadow:0 10px 36px rgba(0,0,0,.6)}
#flood{position:absolute;inset:0;background:#FF4F1A;z-index:38}
#tripA{position:absolute;inset:0;background:#EDEBE4;z-index:34;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 64px}
#tripA-kicker{font:700 24px 'Plus Jakarta Sans',monospace;letter-spacing:.22em;color:#FF4F1A;margin-bottom:20px}
#tripA-txt{font:800 120px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.05em;line-height:.98;color:#0B0B10;text-align:center}
#tripB{position:absolute;inset:0;background:#0B0B10;z-index:35;display:flex;flex-direction:column;justify-content:center;align-items:center;overflow:hidden;clip-path:circle(85% at 50% 50%)}
#tripB-bg{position:absolute;inset:-120px -40px;display:flex;flex-direction:column;justify-content:center;gap:14px;opacity:.16;pointer-events:none}
.outrow{font:800 132px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.05em;line-height:.92;color:transparent;-webkit-text-stroke:2px #FFFFFF;white-space:nowrap;text-align:center}
#tripB-txt{position:relative;z-index:2;font:800 118px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.05em;line-height:.98;color:#FF4F1A;text-align:center;padding:0 48px}
#tripB-sub{position:relative;z-index:2;font:italic 600 54px 'Cormorant Garamond',serif;color:#EDEBE4;margin-top:20px}
#liveTag{position:absolute;left:64px;top:1240px;z-index:20;display:inline-flex;align-items:center;gap:14px;background:rgba(47,71,255,.92);color:#FFFFFF;padding:16px 26px;border-radius:14px;font:800 30px 'Plus Jakarta Sans',sans-serif;box-shadow:0 20px 50px rgba(47,71,255,.4)}
#morphGhost{position:absolute;left:64px;top:1140px;width:270px;height:78px;border-radius:999px;border:2px dashed rgba(255,255,255,.42);z-index:16;pointer-events:none}
#morphWrap{position:absolute;left:64px;top:1140px;z-index:20}
#morphShell{position:relative;width:270px;height:78px;border-radius:999px;background:#FF4F1A;overflow:hidden;border:1.5px solid rgba(255,255,255,.22);box-shadow:0 24px 60px rgba(0,0,0,.45)}
#pillLabel{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;color:#FFFFFF;font:800 24px 'Plus Jakarta Sans',sans-serif;white-space:nowrap}
#morphContent{position:absolute;inset:0;padding:28px 34px;display:flex;flex-direction:column;justify-content:space-between}
.mtop{display:flex;justify-content:space-between;align-items:center}
.mtitle{font:800 34px 'Plus Jakarta Sans',sans-serif;color:#FFFFFF;letter-spacing:-.02em}
.msub{font:600 20px 'Plus Jakarta Sans',monospace;color:#94A3B8;margin-top:4px}
#mDone{background:#22C55E;color:#052E16;font:800 24px 'Plus Jakarta Sans',sans-serif;padding:10px 20px;border-radius:999px}
.mbarTrack{width:100%;height:18px;background:rgba(255,255,255,.14);border-radius:999px;overflow:hidden}
#mbarFill{width:100%;height:100%;background:linear-gradient(90deg,#FF4F1A,#FB923C);border-radius:999px}
.mfoot{display:flex;justify-content:space-between;font:700 20px 'Plus Jakarta Sans',monospace;color:#EDEBE4}
#cursor{position:absolute;left:0;top:0;z-index:35;pointer-events:none;filter:drop-shadow(0 8px 16px rgba(0,0,0,.5))}
#tabPanel{position:absolute;left:64px;right:108px;top:1075px;z-index:20;background:rgba(11,11,16,.88);backdrop-filter:blur(16px);border:1.5px solid rgba(255,255,255,.18);border-radius:28px;padding:24px;box-shadow:0 28px 70px rgba(0,0,0,.5)}
.tabBar{position:relative;display:grid;grid-template-columns:1fr 1fr;background:rgba(255,255,255,.08);border-radius:16px;padding:6px;margin-bottom:22px}
#tabPill{position:absolute;left:6px;top:6px;bottom:6px;width:calc(50% - 6px);background:#FF4F1A;border-radius:12px;transform-origin:50% 50%}
.tabLbl{position:relative;z-index:2;text-align:center;padding:14px 10px;font:800 23px 'Plus Jakarta Sans',sans-serif}
#tabLblA{color:#FFFFFF}
#tabLblB{color:#94A3B8}
.tabBody{position:relative;height:165px}
.trows{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:14px}
.trow{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-radius:14px;background:rgba(255,255,255,.06);font:700 26px 'Plus Jakarta Sans',sans-serif;color:#F8FAFC}
.tbad{color:#FDA4AF;font-size:22px}
.tgood{color:#4ADE80;font-size:22px}
#stackWrap{position:absolute;left:0;right:0;top:1095px;height:310px;z-index:20;display:flex;justify-content:center;align-items:center}
.scard{position:absolute;width:254px;height:242px;border-radius:24px;padding:22px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 22px 50px rgba(0,0,0,.45);border:1.5px solid rgba(255,255,255,.22)}
#sc2{background:#18181B;color:#EDEBE4}
#sc1{background:#FF4F1A;color:#FFFFFF;z-index:3}
#sc0{background:#EDEBE4;color:#0B0B10;z-index:2;text-align:right}
.snum{font:800 20px 'Plus Jakarta Sans',monospace;opacity:.8}
.stit{font:800 32px 'Plus Jakarta Sans',sans-serif;line-height:1.12;letter-spacing:-.03em}
.ssub{font:600 20px 'Plus Jakarta Sans',sans-serif;opacity:.85}
#endDot{position:absolute;left:515px;top:935px;width:50px;height:50px;border-radius:50%;background:#0B0B10;z-index:42}
#endCard{position:absolute;inset:0;background:#0B0B10;z-index:44;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 72px;text-align:center}
#ecTitle{font:800 92px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.05em;color:#FFFFFF;line-height:1.02}
.ecDot{color:#FF4F1A}
#ecSub{font:italic 600 54px 'Cormorant Garamond',serif;color:#EDEBE4;margin-top:20px}
#ecRule{width:120px;height:3px;background:#FF4F1A;margin:34px 0;transform-origin:50% 50%}
#ecCta{font:700 25px 'Plus Jakarta Sans',monospace;letter-spacing:.2em;color:#FFFFFF;background:rgba(255,79,26,.16);border:1.5px solid #FF4F1A;padding:14px 32px;border-radius:999px}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${DUR.toFixed(3)}" data-width="1080" data-height="1920">
  <div id="stage">
    <video id="bgv" src="assets/aroll.mp4" muted playsinline data-start="0" data-media-start="0" data-duration="${DUR.toFixed(3)}" data-track-index="0"></video>
  </div>
  <div id="scrim"></div>
  <div id="hud">
    <div class="hudpill"><span class="recdot"></span>${brand.slice(0, 18)} · 128 BPM</div>
    <div style="position:relative;width:250px;height:36px">
      <div id="hud1" class="hudpill hudsc">SCENE 01 / 05</div>
      <div id="hud2" class="hudpill hudsc">SCENE 02 / 05</div>
      <div id="hud3" class="hudpill hudsc">SCENE 03 / 05</div>
      <div id="hud4" class="hudpill hudsc">SCENE 04 / 05</div>
      <div id="hud5" class="hudpill hudsc">SCENE 05 / 05</div>
    </div>
  </div>
  <div id="shutters">${slatsHtml.join("")}</div>
  <div id="sparkline"></div>
  <div id="hchip">REAL REVIEW // ${Math.round(DUR)}S</div>
  <div id="h1">${hookMain}</div>
  <div id="h2">${hookSub}</div>
  <div id="flood"></div>
  <div id="tripA"><div id="tripA-kicker">01 // HIGHLIGHT</div><div id="tripA-txt">${tripATxt}.</div></div>
  <div id="tripB">
    <div id="tripB-bg">
      <div class="outrow">${tripBTxt} ${tripBTxt}</div>
      <div class="outrow">${brand} ${brand}</div>
      <div class="outrow">${tripBTxt} ${tripBTxt}</div>
      <div class="outrow">${brand} ${brand}</div>
    </div>
    <div id="tripB-txt">${tripBTxt}.</div>
    <div id="tripB-sub">${tripBSub}</div>
  </div>
  <div id="liveTag">● ${liveTag}</div>
  <div id="morphGhost"></div>
  <div id="morphWrap">
    <div id="morphShell">
      <div id="pillLabel"><span>▶</span><span>${pillShort}</span></div>
      <div id="morphContent">
        <div class="mtop">
          <div><div class="mtitle">${morphTitle}</div><div class="msub">${morphSub}</div></div>
          <div id="mDone">DONE ✓</div>
        </div>
        <div class="mbarTrack"><div id="mbarFill"></div></div>
        <div class="mfoot"><span>0.0s</span><span>${morphFoot}</span></div>
      </div>
    </div>
    <svg id="cursor" width="48" height="48" viewBox="0 0 32 32">
      <path d="M5 3 L5 26 L11.5 20.5 L16 29 L20 27 L15.5 18.5 L24 18.5 Z" fill="#FFFFFF" stroke="#0B0B10" stroke-width="2.2" stroke-linejoin="round"/>
    </svg>
  </div>
  <div id="tabPanel">
    <div class="tabBar">
      <div id="tabPill"></div>
      <div id="tabLblA" class="tabLbl">CÁCH CŨ</div>
      <div id="tabLblB" class="tabLbl">${pillShort}</div>
    </div>
    <div class="tabBody">
      <div id="tabRowsA" class="trows">
        <div class="trow"><span>Trải nghiệm cũ</span><span class="tbad">Nặng nề · bất tiện</span></div>
        <div class="trow"><span>Cảm giác sử dụng</span><span class="tbad">Khó chịu · mất thời gian</span></div>
      </div>
      <div id="tabRowsB" class="trows">
        <div class="trow"><span>Điểm nâng cấp</span><span class="tgood">${stack[0].tit} ✓</span></div>
        <div class="trow"><span>Kết quả thực tế</span><span class="tgood">${stack[1].tit} ✓</span></div>
      </div>
    </div>
  </div>
  <div id="stackWrap">
    <div id="sc2" class="scard"><div class="snum">${stack[0].num}</div><div class="stit">${stack[0].tit}</div><div class="ssub">${stack[0].sub}</div></div>
    <div id="sc1" class="scard"><div class="snum">${stack[1].num}</div><div class="stit">${stack[1].tit}</div><div class="ssub">${stack[1].sub}</div></div>
    <div id="sc0" class="scard"><div class="snum">${stack[2].num}</div><div class="stit">${stack[2].tit}</div><div class="ssub">${stack[2].sub}</div></div>
  </div>
  <div id="endDot"></div>
  <div id="endCard">
    <div id="ecTitle">${brand}<span class="ecDot">.</span></div>
    <div id="ecSub">${escapeHtml(copy.closingSub ?? phrases[3] ?? "Trải nghiệm ngay hôm nay.")}</div>
    <div id="ecRule"></div>
    <div id="ecCta">XEM CHI TIẾT →</div>
  </div>
</div>
<script>
const tl = gsap.timeline({ paused: true });
${tw.join("\n")}
tl.set({}, {}, ${DUR.toFixed(3)});
window.__timelines["main"] = tl;
</script>
</body>
</html>`;
}

export async function renderHyperFramesReel(options: {
  styleId: HyperFramesStyleId;
  durationSeconds: number;
  sourceVideoPath: string;
  voiceAudioPath?: string | null;
  productName?: string;
  script?: string | null;
  copy?: StyledReelCopy;
  captions?: StyledCaptionCue[];
  cutout?: boolean;
  outputPath: string;
}): Promise<{ outputPath: string; styleId: HyperFramesStyleId; durationSeconds: number; cuts: number[]; width: number; height: number; engine: "hyperframes" }> {
  const cli = await getHyperFramesStatus();
  if (!cli.available || !cli.command) {
    throw new Error(
      `Style '${options.styleId}' dùng lõi dựng HyperFrames nhưng máy chưa cài HyperFrames CLI. Cài nhanh bằng: npx skills add heygen-com/hyperframes (hoặc npm i -g hyperframes).`
    );
  }
  if (!fs.existsSync(GSAP_VENDOR_PATH)) {
    throw new Error(`Thiếu file GSAP offline tại ${GSAP_VENDOR_PATH}`);
  }

  const dur = Number(Math.max(5.0, options.durationSeconds).toFixed(3));
  const cuts = await detectVoiceBeatCuts(options.voiceAudioPath ?? null, dur);
  const projDir = path.join(os.tmpdir(), `oneshot-hf-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
  const outDir = path.dirname(options.outputPath);
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(projDir, "assets/fonts"), { recursive: true });
  fs.mkdirSync(path.join(projDir, "assets/vendor"), { recursive: true });

  try {
    // Copy offline Vietnamese fonts + offline GSAP 3.14.2
    if (fs.existsSync(FONTS_DIR)) {
      for (const f of fs.readdirSync(FONTS_DIR)) {
        fs.copyFileSync(path.join(FONTS_DIR, f), path.join(projDir, "assets/fonts", f));
      }
    }
    fs.copyFileSync(GSAP_VENDOR_PATH, path.join(projDir, "assets/vendor/gsap.min.js"));

    // Assemble 5 voice-beat-synced framing cuts + 2 floating macro cards
    await assembleBeatSyncedAroll(
      options.sourceVideoPath,
      path.join(projDir, "assets/aroll.mp4"),
      cuts,
      dur,
      path.join(projDir, "assets/cards")
    );

    // Optional AI subject cutout (for wide talking-head shots putting punch words behind head)
    let hasCutout = false;
    if (options.cutout && options.styleId === "creator-reel-editorial") {
      const cutRes = await runProcess(
        cli.command,
        [...cli.argsPrefix, "remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best"],
        { cwd: projDir, timeoutMs: 300_000 }
      );
      if (cutRes.code === 0 && fs.existsSync(path.join(projDir, "assets/subject.webm"))) {
        hasCutout = true;
      }
    }

    const phrases = extractBeatPhrases(cuts, dur, options.captions ?? [], options.script, options.copy ?? {}, options.productName ?? "");
    const html =
      options.styleId === "creator-reel-editorial"
        ? buildCreatorReelEditorialHtml({
            durationSeconds: dur,
            cuts,
            phrases,
            productName: options.productName ?? "",
            copy: options.copy ?? {},
            hasCutout,
          })
        : buildHighEnergyMorphHtml({
            durationSeconds: dur,
            cuts,
            phrases,
            productName: options.productName ?? "",
            copy: options.copy ?? {},
          });

    fs.writeFileSync(
      path.join(projDir, "hyperframes.json"),
      JSON.stringify({ version: cli.version ?? "0.10.70", entry: "index.html", width: 1080, height: 1920, fps: 30 }, null, 2)
    );
    fs.writeFileSync(path.join(projDir, "index.html"), html, "utf8");

    const tempOut = path.join(outDir, `.hf-${process.pid}-${crypto.randomBytes(4).toString("hex")}.mp4`);
    const renderRes = await runProcess(cli.command, [...cli.argsPrefix, "render", "-o", tempOut], {
      cwd: projDir,
      timeoutMs: 240_000,
    });
    if (renderRes.code !== 0 || !fs.existsSync(tempOut)) {
      fs.rmSync(tempOut, { force: true });
      throw new Error(`HyperFrames render thất bại (exit ${renderRes.code}): ${(renderRes.stderr || renderRes.stdout).slice(-400)}`);
    }

    fs.renameSync(tempOut, options.outputPath);
    return {
      outputPath: options.outputPath,
      styleId: options.styleId,
      durationSeconds: dur,
      cuts,
      width: 1080,
      height: 1920,
      engine: "hyperframes",
    };
  } finally {
    fs.rmSync(projDir, { recursive: true, force: true });
  }
}
