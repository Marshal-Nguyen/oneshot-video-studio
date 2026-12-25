import fs from "node:fs";
import path from "node:path";
import { resolveVoiceover, type VoiceSpec, type VoiceSynthesisResult } from "../clients/voice-client.js";
import {
  assembleWithFfmpegFallback,
  ffprobeJson,
  linkOrCopySync,
  normalizeKeywordToken,
  renderFromPlan,
  type PlanDoc,
  type PlanVariant,
  type RenderProgressEvent,
} from "../runner.js";
import type { ProjectRow, StudioStore, VariantRow } from "../server/store.js";

export type VoiceSwapMode = "auto" | "fast_remux" | "smart_resync";

export interface VoiceSwapInput {
  project: ProjectRow;
  parentVariant: VariantRow;
  mode?: VoiceSwapMode;
  voice?: string;
  voiceFile?: string;
  language?: string;
  speed?: number;
  script?: string;
  captionScript?: string;
  commercialUse?: boolean;
  instructions?: string;
}

export interface VoiceSwapPreview {
  recommendedTier: "fast_remux" | "smart_resync";
  reason: string;
  hasVisualMaster: boolean;
  scriptChanged: boolean;
  oldDurationSec: number;
  newDurationSec: number | null;
  deltaRatio: number;
  atempoApplied: number;
  tonalThreshold: number;
  estSeconds: number;
}

function isTonalLanguage(lang: string): boolean {
  const l = lang.toLowerCase();
  return l.startsWith("vi") || l.startsWith("zh") || l.startsWith("th");
}

function scriptsEquivalent(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = (a ?? "").trim();
  const nb = (b ?? "").trim();
  if (!nb) return true; // empty means keep old script
  if (!na) return false;
  return normalizeKeywordToken(na) === normalizeKeywordToken(nb);
}

export function evaluateVoiceSwapTier(params: {
  hasVisualMaster: boolean;
  oldScript: string | null;
  newScript: string | null;
  oldDurationSec: number;
  newDurationSec: number | null;
  language: string;
  requestedMode: VoiceSwapMode;
}): VoiceSwapPreview {
  const tonalThreshold = isTonalLanguage(params.language) ? 0.10 : 0.12;
  const scriptChanged = !scriptsEquivalent(params.oldScript, params.newScript);
  const oldDur = Math.max(0.5, params.oldDurationSec);
  const newDur = params.newDurationSec;
  const deltaAbs = newDur !== null ? Math.abs(newDur - oldDur) : 0;
  const deltaRatio = newDur !== null ? deltaAbs / oldDur : 0;
  const rawTempo = newDur !== null ? newDur / oldDur : 1.0;
  const atempoApplied =
    newDur !== null && deltaRatio > 0.045
      ? Number(Math.max(1 - tonalThreshold, Math.min(1 + tonalThreshold, rawTempo)).toFixed(3))
      : 1.0;

  if (!params.hasVisualMaster) {
    return {
      recommendedTier: "smart_resync",
      reason: "Biến thể gốc chưa có visual-master.mp4 nên cần Smart Re-Sync dựng lại hình.",
      hasVisualMaster: false,
      scriptChanged,
      oldDurationSec: oldDur,
      newDurationSec: newDur,
      deltaRatio,
      atempoApplied: 1.0,
      tonalThreshold,
      estSeconds: 28,
    };
  }
  if (params.requestedMode === "smart_resync") {
    return {
      recommendedTier: "smart_resync",
      reason: "Người dùng chọn Smart Re-Sync để căn lại nhịp cắt và phụ đề theo giọng mới.",
      hasVisualMaster: true,
      scriptChanged,
      oldDurationSec: oldDur,
      newDurationSec: newDur,
      deltaRatio,
      atempoApplied: 1.0,
      tonalThreshold,
      estSeconds: 28,
    };
  }
  if (scriptChanged && params.requestedMode === "auto") {
    return {
      recommendedTier: "smart_resync",
      reason: "Kịch bản thoại đã thay đổi → tự chọn Smart Re-Sync để đồng bộ chữ & nhịp cắt.",
      hasVisualMaster: true,
      scriptChanged: true,
      oldDurationSec: oldDur,
      newDurationSec: newDur,
      deltaRatio,
      atempoApplied: 1.0,
      tonalThreshold,
      estSeconds: 28,
    };
  }
  if (newDur !== null && (deltaRatio > tonalThreshold || deltaAbs > 2.0) && params.requestedMode === "auto") {
    return {
      recommendedTier: "smart_resync",
      reason: `Thời lượng giọng mới lệch ${(deltaRatio * 100).toFixed(1)}% (> ngưỡng an toàn thanh điệu ${(tonalThreshold * 100).toFixed(0)}%) → chọn Smart Re-Sync.`,
      hasVisualMaster: true,
      scriptChanged,
      oldDurationSec: oldDur,
      newDurationSec: newDur,
      deltaRatio,
      atempoApplied: 1.0,
      tonalThreshold,
      estSeconds: 28,
    };
  }
  return {
    recommendedTier: "fast_remux",
    reason:
      atempoApplied !== 1.0
        ? `Fast Re-Mux (~3s): giữ nguyên video gốc (-c:v copy), căn nhịp nhẹ atempo=${atempoApplied}x an toàn thanh điệu.`
        : "Fast Re-Mux (~3s): giữ nguyên video gốc (-c:v copy), ghép giọng mới + mix lại -14 LUFS tức thì.",
    hasVisualMaster: true,
    scriptChanged,
    oldDurationSec: oldDur,
    newDurationSec: newDur,
    deltaRatio,
    atempoApplied,
    tonalThreshold,
    estSeconds: 3,
  };
}

function nextVoiceVariantKey(existingKeys: string[], parentKey: string): { variantKey: string; versionNum: number } {
  const base = parentKey.replace(/-voice-\d+$/, "").slice(0, 52);
  let maxN = 1;
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-voice-(\\d+)$`);
  for (const k of existingKeys) {
    const m = re.exec(k);
    if (m) maxN = Math.max(maxN, Number(m[1]));
  }
  const next = maxN + 1;
  return { variantKey: `${base}-voice-${next}`, versionNum: next };
}

export async function executeVoiceSwap(
  store: StudioStore,
  input: VoiceSwapInput,
  onProgress?: (ev: RenderProgressEvent) => void
): Promise<{ variant: VariantRow; tier: "fast_remux" | "smart_resync"; decision: VoiceSwapPreview }> {
  const emit = (ev: RenderProgressEvent) => onProgress?.(ev);
  const { project, parentVariant } = input;
  const language = input.language ?? "vi";
  const effectiveScript = (input.script && input.script.trim()) || parentVariant.script_text || "";
  const effectiveCaption = (input.captionScript && input.captionScript.trim()) || effectiveScript || parentVariant.caption_script || "";

  const existingVariants = store.listVariants(project.id);
  const { variantKey, versionNum } = nextVoiceVariantKey(
    existingVariants.map((v) => v.variant_key),
    parentVariant.variant_key
  );

  const newDir = path.join(project.out_dir, variantKey);
  fs.mkdirSync(newDir, { recursive: true });

  // 1. Resolve new voice audio (Voice Studio TTS or uploaded file)
  emit({ variantId: variantKey, stage: "voice", progressPct: 20, message: `Đang tạo giọng mới cho ${variantKey}...` });
  const voiceSpec: VoiceSpec = input.voiceFile
    ? { provider: "file", file: input.voiceFile, language, script: effectiveScript, captionScript: effectiveCaption }
    : {
        provider: "voicebox",
        voice: input.voice,
        language,
        speed: input.speed ?? 1.0,
        instructions: input.instructions,
        script: effectiveScript,
        captionScript: effectiveCaption,
        commercialUse: input.commercialUse ?? false,
      };

  const newVoiceWav = path.join(newDir, "voiceover.wav");
  const voiceRes: VoiceSynthesisResult = await resolveVoiceover(voiceSpec, newVoiceWav, project.out_dir);
  emit({
    variantId: variantKey,
    stage: "voice",
    progressPct: 45,
    message: `✓ Giọng mới sẵn sàng (${voiceRes.durationSeconds.toFixed(2)}s · ${voiceRes.voiceUsed ?? input.voice ?? "custom"})`,
    level: "success",
  });

  // 2. Load parent recipe.json (for BGM, SFX, visual master, original voice duration)
  const parentRecipePath = parentVariant.recipe_path ?? path.join(project.out_dir, parentVariant.variant_key, "recipe.json");
  let parentRecipe: {
    variant?: PlanVariant;
    resolvedBgm?: { file: string; volume: number } | null;
    resolvedSfx?: Array<{ file: string; sound: string; at: number; volume: number }>;
    voiceInfo?: { durationSeconds?: number };
    cuts?: number[];
  } = {};
  if (fs.existsSync(parentRecipePath)) {
    try {
      parentRecipe = JSON.parse(fs.readFileSync(parentRecipePath, "utf8"));
    } catch {
      parentRecipe = {};
    }
  }

  const visualMaster = parentVariant.visual_master_path;
  const hasVisualMaster = Boolean(visualMaster && fs.existsSync(visualMaster));
  const oldDur = parentRecipe.voiceInfo?.durationSeconds ?? parentVariant.duration_sec;

  const decision = evaluateVoiceSwapTier({
    hasVisualMaster,
    oldScript: parentVariant.script_text,
    newScript: input.script ?? null,
    oldDurationSec: oldDur,
    newDurationSec: voiceRes.durationSeconds,
    language,
    requestedMode: input.mode ?? "auto",
  });

  // ── TIER 1: FAST RE-MUX (~3s, zero video re-encode) ──
  if (decision.recommendedTier === "fast_remux" && visualMaster) {
    emit({
      variantId: variantKey,
      stage: "mix",
      progressPct: 70,
      message: `⚡ Fast Re-Mux (~3s): giữ nguyên hình gốc, ghép giọng mới & chuẩn hóa -14 LUFS...`,
    });
    const visualCopy = path.join(newDir, "visual-master.mp4");
    linkOrCopySync(visualMaster, visualCopy);
    const visMeta = await ffprobeJson(visualCopy);

    const mixRes = await assembleWithFfmpegFallback({
      visualMp4: visualCopy,
      durationSec: visMeta.duration,
      vDir: newDir,
      voicePath: newVoiceWav,
      voiceAtempo: decision.atempoApplied,
      bgmSpec: parentRecipe.resolvedBgm ?? null,
      sfxCues: parentRecipe.resolvedSfx ?? [],
      dualExport: true,
    });
    const finalMeta = await ffprobeJson(mixRes.finalFull);
    const newRecipePath = path.join(newDir, "recipe.json");
    fs.writeFileSync(
      newRecipePath,
      JSON.stringify(
        {
          ...parentRecipe,
          swappedFrom: parentVariant.variant_key,
          swapTier: "fast_remux",
          voiceInfo: voiceRes,
        },
        null,
        2
      )
    );

    const saved = store.upsertVariant({
      projectId: project.id,
      variantKey,
      parentVariantId: parentVariant.id,
      versionNum,
      swapTier: "fast_remux",
      styleId: parentVariant.style_id,
      visualEngine: parentVariant.visual_engine,
      assemblyEngine: "ffmpeg",
      angle: `${parentVariant.angle} · Voice ${versionNum}`,
      status: "done",
      durationSec: finalMeta.duration,
      resolution: `${finalMeta.width}x${finalMeta.height}`,
      sizeKb: Math.round(finalMeta.sizeBytes / 1024),
      lufsInputI: mixRes.lufs?.inputI ?? null,
      lufsOutputI: mixRes.lufs?.outputI ?? null,
      sfxCount: (parentRecipe.resolvedSfx ?? []).length,
      hasBgm: Boolean(parentRecipe.resolvedBgm),
      voiceUsed: voiceRes.voiceUsed ?? input.voice ?? "swapped-voice",
      scriptText: effectiveScript,
      captionScript: effectiveCaption,
      finalFullPath: mixRes.finalFull,
      finalCleanPath: mixRes.finalClean,
      visualMasterPath: visualCopy,
      voiceoverPath: newVoiceWav,
      concatProjectPath: null,
      coverPath: mixRes.coverPath,
      recipePath: newRecipePath,
      warnings: voiceRes.warnings,
    });

    emit({
      variantId: variantKey,
      stage: "done",
      progressPct: 100,
      message: `✓ Fast Re-Mux hoàn tất ${variantKey} (${mixRes.lufs?.outputI ?? -14} LUFS)`,
      level: "success",
    });
    return { variant: saved, tier: "fast_remux", decision };
  }

  // ── TIER 2: SMART RE-SYNC (~25s, full variant re-cut & re-render) ──
  emit({
    variantId: variantKey,
    stage: "visual",
    progressPct: 55,
    message: `🔄 Smart Re-Sync: đang dựng lại nhịp cắt & đồ họa khớp với giọng mới...`,
  });

  const baseVariantSpec: PlanVariant = parentRecipe.variant
    ? { ...parentRecipe.variant, id: variantKey, voice: { provider: "file", file: newVoiceWav, language, script: effectiveScript, captionScript: effectiveCaption } }
    : {
        id: variantKey,
        stylePreset: parentVariant.style_id,
        angle: `${parentVariant.angle} · Voice ${versionNum}`,
        voice: { provider: "file", file: newVoiceWav, language, script: effectiveScript, captionScript: effectiveCaption },
      };

  const swapPlanPath = path.join(project.out_dir, `plan-${variantKey}.json`);
  const swapPlan: PlanDoc = {
    schemaVersion: 1,
    source: project.source_path,
    outDir: project.out_dir,
    product: project.product,
    dualExport: true,
    variants: [baseVariantSpec],
  };
  fs.writeFileSync(swapPlanPath, JSON.stringify(swapPlan, null, 2));

  const manifest = await renderFromPlan(swapPlanPath, {
    out: project.out_dir,
    only: variantKey,
    engine: "ffmpeg",
    setExitCodeOnFail: false,
    onProgress: (ev) => emit({ ...ev, variantId: variantKey }),
  });

  const renderedVariants = (manifest.variants as Array<Record<string, unknown>>) ?? [];
  const resEntry = renderedVariants.find((r) => r.id === variantKey);
  if (!resEntry || resEntry.status !== "done") {
    throw new Error(`Smart Re-Sync thất bại cho ${variantKey}: ${String(resEntry?.error ?? "unknown")}`);
  }

  const lufs = resEntry.lufs as { inputI?: number | null; outputI?: number | null } | null;
  const saved = store.upsertVariant({
    projectId: project.id,
    variantKey,
    parentVariantId: parentVariant.id,
    versionNum,
    swapTier: "smart_resync",
    styleId: parentVariant.style_id,
    visualEngine: String(resEntry.visualEngine ?? parentVariant.visual_engine),
    assemblyEngine: String(resEntry.engine ?? "ffmpeg"),
    angle: `${parentVariant.angle} · Voice ${versionNum} (Re-Sync)`,
    status: "done",
    durationSec: Number(resEntry.durationSeconds ?? 0),
    resolution: String(resEntry.resolution ?? "1080x1920"),
    sizeKb: Number(resEntry.sizeKB ?? 0),
    lufsInputI: lufs?.inputI ?? null,
    lufsOutputI: lufs?.outputI ?? null,
    sfxCount: Number(resEntry.sfxCount ?? 0),
    hasBgm: Boolean(resEntry.hasBgm),
    voiceUsed: voiceRes.voiceUsed ?? input.voice ?? "swapped-voice",
    scriptText: effectiveScript,
    captionScript: effectiveCaption,
    finalFullPath: (resEntry.finalFull as string) ?? null,
    finalCleanPath: (resEntry.finalClean as string) ?? null,
    visualMasterPath: (resEntry.visualMaster as string) ?? null,
    voiceoverPath: newVoiceWav,
    concatProjectPath: (resEntry.concatProject as string) ?? null,
    coverPath: (resEntry.cover as string) ?? null,
    recipePath: path.join(newDir, "recipe.json"),
    warnings: [...voiceRes.warnings, ...((resEntry.warnings as string[]) ?? [])],
  });

  return { variant: saved, tier: "smart_resync", decision };
}
