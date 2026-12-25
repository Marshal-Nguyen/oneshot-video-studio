import fs from "node:fs";
import path from "node:path";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { checkVoiceStudioHealth, isMimvoxVoice, resolveVoiceover } from "../clients/voice-client.js";
import { evaluateVoiceSwapTier } from "../core/voice-swap.js";
import {
  CUSTOM_STYLES_DIR,
  getDoctorReport,
  prepareSource,
  reverseReferenceStyle,
  STYLE_AUDIO_PROFILES,
  STYLE_PRESETS,
  validateStylePreset,
} from "../runner.js";
import { BUILTIN_STYLE_PRESET_IDS, loadCustomStyleRecipes, normalizeStyleMeta } from "../styles/presets.js";
import type { StudioQueue } from "../server/queue.js";
import { STUDIO_HOME, STUDIO_SAMPLES_DIR, type ClientTag, type StudioStore } from "../server/store.js";

export interface McpRuntimeContext {
  store: StudioStore;
  queue: StudioQueue;
  baseUrl: string;
  clientTag?: ClientTag;
  isRemote?: boolean;
}

function okJson(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errText(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

export function buildStylesList(ctx: McpRuntimeContext, filter?: { engine?: string; channel?: string; niche?: string; includeCustom?: boolean }) {
  const samples = ctx.store.listStyleSamples();
  const customMap = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
  const builtins = BUILTIN_STYLE_PRESET_IDS.map((id) => {
    const meta = normalizeStyleMeta(STYLE_PRESETS[id]);
    const sample = samples.get(id);
    const hasSample = Boolean(sample?.sample_video_path && fs.existsSync(sample.sample_video_path));
    return {
      ...meta,
      isCustom: false,
      sampleStatus: hasSample ? "ready" : "missing",
      sampleVideoUrl: hasSample ? `${ctx.baseUrl}/media/styles/${id}/sample.mp4` : null,
      samplePosterUrl: sample?.poster_path && fs.existsSync(sample.poster_path) ? `${ctx.baseUrl}/media/styles/${id}/poster.png` : null,
      sampleDurationSec: sample?.duration_sec ?? null,
    };
  });

  const customs =
    filter?.includeCustom === false
      ? []
      : [...customMap.values()].map((c) => {
          const sample = samples.get(c.id);
          const hasSample = Boolean(sample?.sample_video_path && fs.existsSync(sample.sample_video_path));
          return {
            id: c.id,
            name: c.name,
            vibe: c.description ?? "Custom style learned via /reverse-style",
            engine: "remotion" as const,
            footageToMotionRatio: "Custom Recipe",
            recommendedChannels: c.recommendedChannels ?? ["TikTok", "Instagram Reels"],
            recommendedNiches: ["Custom"],
            defaultBgmMood: c.audio?.bgmMood ?? "minimal",
            defaultSfxMode: c.audio?.sfxMode ?? "minimal",
            supportsStickerAsset: false,
            isCustom: true,
            recipe: c,
            sampleStatus: hasSample ? "ready" : "missing",
            sampleVideoUrl: hasSample ? `${ctx.baseUrl}/media/styles/${c.id}/sample.mp4` : null,
            samplePosterUrl: sample?.poster_path && fs.existsSync(sample.poster_path) ? `${ctx.baseUrl}/media/styles/${c.id}/poster.png` : null,
            refGridUrl: sample?.ref_grid_path && fs.existsSync(sample.ref_grid_path) ? `${ctx.baseUrl}/media/styles/${c.id}/ref_grid.jpg` : null,
            sampleDurationSec: sample?.duration_sec ?? null,
          };
        });

  let all = [...builtins, ...customs];
  if (filter?.engine) all = all.filter((s) => s.engine === filter.engine);
  if (filter?.channel) {
    const q = filter.channel.toLowerCase();
    all = all.filter((s) => s.recommendedChannels.some((c) => c.toLowerCase().includes(q)));
  }
  if (filter?.niche) {
    const q = filter.niche.toLowerCase();
    all = all.filter((s) => s.recommendedNiches.some((n) => n.toLowerCase().includes(q)) || s.vibe.toLowerCase().includes(q));
  }
  return all;
}

export function formatVariantDto(v: ReturnType<StudioStore["getVariant"]> & {}, baseUrl: string) {
  return {
    id: v.id,
    projectId: v.project_id,
    variantKey: v.variant_key,
    parentVariantId: v.parent_variant_id,
    versionNum: v.version_num,
    swapTier: v.swap_tier,
    styleId: v.style_id,
    visualEngine: v.visual_engine,
    assemblyEngine: v.assembly_engine,
    angle: v.angle,
    status: v.status,
    durationSeconds: v.duration_sec,
    resolution: v.resolution,
    sizeKB: v.size_kb,
    lufs: v.lufs_output_i !== null ? { inputI: v.lufs_input_i, outputI: v.lufs_output_i, targetI: -14 } : null,
    sfxCount: v.sfx_count,
    hasBgm: Boolean(v.has_bgm),
    voiceUsed: v.voice_used,
    script: v.script_text,
    captionScript: v.caption_script,
    approved: Boolean(v.approved),
    note: v.note,
    warnings: JSON.parse(v.warnings_json || "[]") as string[],
    hasVisualMaster: Boolean(v.visual_master_path && fs.existsSync(v.visual_master_path)),
    hasConcatProject: Boolean(v.concat_project_path && fs.existsSync(v.concat_project_path)),
    urls: {
      finalFull: v.final_full_path && fs.existsSync(v.final_full_path) ? `${baseUrl}/media/variants/${v.id}/final-full.mp4` : null,
      finalClean: v.final_clean_path && fs.existsSync(v.final_clean_path) ? `${baseUrl}/media/variants/${v.id}/final-clean.mp4` : null,
      cover: v.cover_path && fs.existsSync(v.cover_path) ? `${baseUrl}/media/variants/${v.id}/cover.png` : null,
      voiceover: v.voiceover_path && fs.existsSync(v.voiceover_path) ? `${baseUrl}/media/variants/${v.id}/voiceover.wav` : null,
      concatZip: v.concat_project_path && fs.existsSync(v.concat_project_path) ? `${baseUrl}/media/variants/${v.id}/concat-project.zip` : null,
    },
    createdAt: v.created_at,
    updatedAt: v.updated_at,
  };
}

export function createStudioMcpServer(ctx: McpRuntimeContext): McpServer {
  const server = new McpServer({
    name: "oneshot-video-studio",
    version: "3.0.0",
  });

  const guardLocalPath = (p: string | undefined): string | null => {
    if (!p) return null;
    if (ctx.isRemote) {
      throw new Error("Remote MCP clients cannot pass raw local filesystem paths. Upload via Studio UI or signed upload URL first.");
    }
    return path.resolve(p);
  };

  // 1. studio_doctor
  server.tool("studio_doctor", "Check local video studio health (HyperFrames Pro, Remotion, Voice Studio, Concat, FFmpeg, active queue)", {}, async () => {
    const doc = await getDoctorReport();
    return okJson({
      ...doc,
      studioUrl: ctx.baseUrl,
      activeJobs: ctx.queue.getActiveCount(),
      stats: ctx.store.getStats(),
    });
  });

  // 2. list_styles
  server.tool(
    "list_styles",
    "List all 10 built-in editing styles (HyperFrames Pro & Remotion) plus custom /reverse-style presets with sample video preview URLs",
    {
      engine: z.enum(["hyperframes", "remotion"]).optional(),
      channel: z.string().optional(),
      niche: z.string().optional(),
      includeCustom: z.boolean().optional(),
    },
    async (args) => {
      const styles = buildStylesList(ctx, args);
      return okJson({ count: styles.length, studioLibraryUrl: `${ctx.baseUrl}/styles`, styles });
    }
  );

  // 3. get_style_sample
  server.tool(
    "get_style_sample",
    "Get detailed sample video URL, visual vibe, audio profile, and copy fields for a specific editing style",
    { styleId: z.string() },
    async ({ styleId }) => {
      const found = buildStylesList(ctx, { includeCustom: true }).find((s) => s.id === styleId);
      if (!found) return errText(`Style '${styleId}' không tồn tại. Gọi list_styles để xem danh sách.`);
      const audio = (BUILTIN_STYLE_PRESET_IDS as readonly string[]).includes(styleId)
        ? STYLE_AUDIO_PROFILES[styleId as (typeof BUILTIN_STYLE_PRESET_IDS)[number]]
        : null;
      return okJson({
        ...found,
        audioProfile: audio ? { label: audio.label, hasBgm: Boolean(audio.bgmFile), bgmVolume: audio.bgmVolume } : null,
        recommendedCopyFields: ["brandTag", "hookEyebrow", "hookHeadline", "hookSubline", "midLabel", "midSubline", "specs", "closingSub"],
      });
    }
  );

  // 4. list_voices
  server.tool(
    "list_voices",
    "List available voices from local Voice Studio (Mimvox / Kokoro / Voicebox) with language & commercial license flags",
    { language: z.string().optional(), commercialOnly: z.boolean().optional() },
    async ({ language, commercialOnly }) => {
      const health = await checkVoiceStudioHealth();
      let voices = health.voices.map((v) => {
        const mimvox = isMimvoxVoice(v, v.language ?? "vi", v.id);
        return {
          id: v.id,
          name: v.name ?? v.id,
          language: v.language ?? "vi",
          engine: v.engine ?? (mimvox ? "mimvox" : "unknown"),
          isMimvox: mimvox,
          commercialSafe: !mimvox,
        };
      });
      if (language) voices = voices.filter((v) => v.language.toLowerCase().startsWith(language.toLowerCase()));
      if (commercialOnly) voices = voices.filter((v) => v.commercialSafe);
      return okJson({ online: health.ok, url: health.url, error: health.error, count: voices.length, voices });
    }
  );

  // 5. prepare_source
  server.tool(
    "prepare_source",
    "Inspect a one-shot source video (duration, resolution, silences, cuts, 4-segment breakdown, contact sheet)",
    {
      inputPath: z.string(),
      frameCount: z.number().int().min(4).max(24).optional(),
    },
    async ({ inputPath, frameCount }) => {
      try {
        const abs = guardLocalPath(inputPath)!;
        if (!fs.existsSync(abs)) return errText(`Không tìm thấy video nguồn: ${abs}`);
        const workDir = path.join(STUDIO_HOME, "cache", "prepare", path.parse(abs).name);
        const analysis = await prepareSource(abs, workDir, frameCount ?? 12);
        return okJson({
          source: analysis.input,
          duration: analysis.info.duration,
          resolution: `${analysis.info.width}x${analysis.info.height}`,
          hasAudio: analysis.info.hasAudio,
          segments: analysis.segments,
          silencesCount: analysis.silences.length,
          sceneCutsCount: analysis.sceneCuts.length,
          contactSheetPath: analysis.contactSheetPath,
        });
      } catch (err) {
        return errText(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 6. generate_voice
  server.tool(
    "generate_voice",
    "Synthesize a Vietnamese/English voiceover via Voice Studio or ingest a local audio file with Whisper word alignment",
    {
      script: z.string().optional(),
      captionScript: z.string().optional(),
      voice: z.string().optional(),
      file: z.string().optional(),
      language: z.string().optional(),
      speed: z.number().min(0.75).max(1.4).optional(),
      commercialUse: z.boolean().optional(),
    },
    async (args) => {
      try {
        const localFile = args.file ? guardLocalPath(args.file)! : undefined;
        const outDir = path.join(STUDIO_HOME, "cache", "voices");
        fs.mkdirSync(outDir, { recursive: true });
        const outWav = path.join(outDir, `voice-${Date.now()}.wav`);
        const res = await resolveVoiceover(
          {
            provider: localFile ? "file" : "voicebox",
            file: localFile,
            voice: args.voice,
            script: args.script,
            captionScript: args.captionScript ?? args.script,
            language: args.language ?? "vi",
            speed: args.speed ?? 1.0,
            commercialUse: args.commercialUse ?? false,
          },
          outWav,
          STUDIO_HOME
        );
        return okJson(res);
      } catch (err) {
        return errText(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 7. create_video_batch (Async)
  server.tool(
    "create_video_batch",
    "Queue 1..N styled vertical 9:16 video variants from a one-shot source video. Results appear live in Studio UI for review, download, and 1-click voice swap.",
    {
      sourcePath: z.string(),
      product: z.string(),
      projectName: z.string().optional(),
      styles: z.array(z.string()).optional(),
      voiceFile: z.string().optional(),
      voiceId: z.string().optional(),
      script: z.string().optional(),
      language: z.string().optional(),
      commercialUse: z.boolean().optional(),
      dualExport: z.boolean().optional(),
      engine: z.enum(["auto", "concat", "ffmpeg"]).optional(),
      cutout: z.boolean().optional(),
      clientTag: z.enum(["claude", "gemini", "chatgpt", "ui", "cli"]).optional(),
      idempotencyKey: z.string().optional(),
    },
    async (args) => {
      try {
        const absSource = guardLocalPath(args.sourcePath)!;
        const absVoice = args.voiceFile ? guardLocalPath(args.voiceFile)! : null;
        const queued = ctx.queue.enqueueBatch({
          projectName: args.projectName,
          product: args.product,
          sourcePath: absSource,
          styles: args.styles,
          voiceFile: absVoice,
          voiceId: args.voiceId ?? null,
          voiceScript: args.script ?? null,
          language: args.language ?? "vi",
          commercialUse: args.commercialUse ?? false,
          dualExport: args.dualExport ?? true,
          engine: args.engine ?? "auto",
          cutout: args.cutout ?? false,
          clientTag: args.clientTag ?? ctx.clientTag ?? "claude",
          idempotencyKey: args.idempotencyKey ?? null,
        });
        return okJson({
          ...queued,
          studioUrl: `${ctx.baseUrl}/?project=${queued.projectId}`,
          nextAction: "Call wait_for_job or get_job_status to track render progress, or open studioUrl to watch live.",
        });
      } catch (err) {
        return errText(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 8. get_job_status
  server.tool(
    "get_job_status",
    "Check live progress, stage, logs, and outputs of a queued/running render or voice-swap job",
    { jobId: z.string() },
    async ({ jobId }) => {
      const job = ctx.store.getJob(jobId);
      if (!job) return errText(`Không tìm thấy job: ${jobId}`);
      const project = job.project_id ? ctx.store.getProject(job.project_id) : null;
      const variants = job.project_id ? ctx.store.listVariants(job.project_id).map((v) => formatVariantDto(v, ctx.baseUrl)) : [];
      return okJson({
        job,
        project,
        variants,
        studioUrl: job.project_id ? `${ctx.baseUrl}/?project=${job.project_id}` : ctx.baseUrl,
      });
    }
  );

  // 9. wait_for_job (long-poll capped at 25s)
  server.tool(
    "wait_for_job",
    "Wait up to 25 seconds for a render or voice-swap job to complete, returning current progress or finished downloadable outputs",
    {
      jobId: z.string(),
      timeoutSeconds: z.number().min(1).max(25).optional(),
    },
    async ({ jobId, timeoutSeconds }) => {
      const job = await ctx.queue.waitForJob(jobId, (timeoutSeconds ?? 20) * 1000);
      if (!job) return errText(`Không tìm thấy job: ${jobId}`);
      const variants = job.project_id ? ctx.store.listVariants(job.project_id).map((v) => formatVariantDto(v, ctx.baseUrl)) : [];
      return okJson({
        job,
        completed: ["done", "failed", "cancelled"].includes(job.status),
        variants,
        studioUrl: job.project_id ? `${ctx.baseUrl}/?project=${job.project_id}` : ctx.baseUrl,
      });
    }
  );

  // 10. cancel_job
  server.tool("cancel_job", "Cancel a queued or running job", { jobId: z.string() }, async ({ jobId }) => {
    const ok = ctx.queue.cancelJob(jobId);
    return okJson({ jobId, cancelled: ok });
  });

  // 11. list_projects
  server.tool(
    "list_projects",
    "List video studio projects and their status, AI client origin, and variant counts",
    {
      status: z.enum(["all", "rendering", "completed", "failed"]).optional(),
      clientTag: z.enum(["all", "claude", "gemini", "chatgpt", "ui", "cli"]).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    async (args) => {
      const rows = ctx.store.listProjects({ status: args.status, clientTag: args.clientTag, limit: args.limit ?? 25 });
      const projects = rows.map((p) => {
        const vars = ctx.store.listVariants(p.id);
        return {
          id: p.id,
          name: p.name,
          product: p.product,
          clientTag: p.client_tag,
          status: p.status,
          stages: JSON.parse(p.stages_json),
          variantCount: vars.length,
          approvedCount: vars.filter((v) => v.approved).length,
          studioUrl: `${ctx.baseUrl}/?project=${p.id}`,
          createdAt: p.created_at,
          updatedAt: p.updated_at,
        };
      });
      return okJson({ count: projects.length, projects });
    }
  );

  // 12. get_project_outputs
  server.tool(
    "get_project_outputs",
    "Get all rendered variants, download URLs (final-full.mp4, final-clean.mp4, concat-project.zip), LUFS metrics, and scripts for a project",
    { projectId: z.string() },
    async ({ projectId }) => {
      const p = ctx.store.getProject(projectId);
      if (!p) return errText(`Không tìm thấy project: ${projectId}`);
      const variants = ctx.store.listVariants(projectId).map((v) => formatVariantDto(v, ctx.baseUrl));
      return okJson({
        project: {
          id: p.id,
          name: p.name,
          product: p.product,
          clientTag: p.client_tag,
          status: p.status,
          stages: JSON.parse(p.stages_json),
          studioUrl: `${ctx.baseUrl}/?project=${p.id}`,
          qcSheetUrl: p.qc_sheet_path && fs.existsSync(p.qc_sheet_path) ? `${ctx.baseUrl}/media/projects/${p.id}/qc_sheet.png` : null,
        },
        variants,
      });
    }
  );

  // 13. swap_variant_voice (2-Tier Voice Swap: ~3s Fast Re-Mux vs ~25s Smart Re-Sync)
  server.tool(
    "swap_variant_voice",
    "Swap voice on an existing rendered variant while keeping the old script (or tweaking it). Uses Fast Re-Mux (~3s, -c:v copy) when duration delta is within tonal safety limits, or Smart Re-Sync (~25s) when script/timing changes. Never overwrites the original variant.",
    {
      projectId: z.string(),
      variantId: z.string(),
      mode: z.enum(["auto", "fast_remux", "smart_resync"]).optional(),
      voice: z.string().optional(),
      voiceFile: z.string().optional(),
      language: z.string().optional(),
      speed: z.number().min(0.8).max(1.25).optional(),
      script: z.string().optional(),
      captionScript: z.string().optional(),
      commercialUse: z.boolean().optional(),
    },
    async (args) => {
      try {
        const absVoiceFile = args.voiceFile ? guardLocalPath(args.voiceFile)! : undefined;
        const parent = ctx.store.getVariant(args.variantId) ?? ctx.store.getVariantByKey(args.projectId, args.variantId);
        if (!parent) return errText(`Không tìm thấy variant '${args.variantId}' trong project '${args.projectId}'.`);
        const preview = evaluateVoiceSwapTier({
          hasVisualMaster: Boolean(parent.visual_master_path && fs.existsSync(parent.visual_master_path)),
          oldScript: parent.script_text,
          newScript: args.script ?? null,
          oldDurationSec: parent.duration_sec,
          newDurationSec: null,
          language: args.language ?? "vi",
          requestedMode: args.mode ?? "auto",
        });
        const queued = ctx.queue.enqueueVoiceSwap({
          projectId: args.projectId,
          variantId: parent.id,
          mode: args.mode ?? "auto",
          voice: args.voice,
          voiceFile: absVoiceFile,
          language: args.language ?? "vi",
          speed: args.speed ?? 1.0,
          script: args.script,
          captionScript: args.captionScript,
          commercialUse: args.commercialUse ?? false,
          clientTag: ctx.clientTag ?? "claude",
        });
        return okJson({
          ...queued,
          estimatedTier: preview.recommendedTier,
          estimatedSeconds: preview.estSeconds,
          studioUrl: `${ctx.baseUrl}/?project=${args.projectId}`,
        });
      } catch (err) {
        return errText(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 14. reverse_style + set_variant_approval
  server.tool(
    "reverse_style",
    "Reverse-engineer pacing, palette, cuts, and loudness from any viral reference video and save as a reusable custom style in Style Library",
    {
      refPath: z.string(),
      styleName: z.string(),
      save: z.boolean().optional(),
    },
    async ({ refPath, styleName, save }) => {
      try {
        const abs = guardLocalPath(refPath)!;
        if (!fs.existsSync(abs)) return errText(`Không tìm thấy video mẫu: ${abs}`);
        const cleanId = styleName.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "custom-style";
        const outDir = path.join(STUDIO_SAMPLES_DIR, cleanId);
        fs.mkdirSync(outDir, { recursive: true });
        const analysis = await reverseReferenceStyle({ refPath: abs, styleName: cleanId, outDir, save: save !== false });
        const sampleRow = ctx.store.upsertStyleSample({
          styleId: cleanId,
          referenceVideoPath: abs,
          refGridPath: (analysis.refGridPath as string) ?? null,
          status: "ready",
          durationSec: Number(analysis.durationSeconds ?? 0),
        });
        ctx.queue.emit("style_updated", sampleRow);
        return okJson({ ...analysis, studioLibraryUrl: `${ctx.baseUrl}/styles` });
      } catch (err) {
        return errText(err instanceof Error ? err.message : String(err));
      }
    }
  );

  server.tool(
    "set_variant_approval",
    "Star/approve a favorite rendered variant and optionally attach a review note",
    {
      variantId: z.string(),
      approved: z.boolean(),
      note: z.string().optional(),
    },
    async ({ variantId, approved, note }) => {
      const updated = ctx.store.setVariantApproval(variantId, approved, note);
      if (!updated) return errText(`Không tìm thấy variant: ${variantId}`);
      ctx.queue.emit("variant_updated", updated);
      return okJson(formatVariantDto(updated, ctx.baseUrl));
    }
  );

  // ── MCP Resources (6 read-only context URIs) ──
  server.resource("styles", "studio://styles", async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(buildStylesList(ctx), null, 2) }],
  }));

  server.resource("voices", "studio://voices", async (uri) => {
    const health = await checkVoiceStudioHealth();
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(health, null, 2) }],
    };
  });

  server.resource("projects", "studio://projects", async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(ctx.store.listProjects({ limit: 25 }), null, 2) }],
  }));

  server.resource("style-detail", new ResourceTemplate("studio://styles/{id}", { list: undefined }), async (uri, { id }) => {
    const sid = String(id);
    const found = buildStylesList(ctx).find((s) => s.id === sid) ?? null;
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(found, null, 2) }],
    };
  });

  server.resource("project-detail", new ResourceTemplate("studio://projects/{id}", { list: undefined }), async (uri, { id }) => {
    const pid = String(id);
    const project = ctx.store.getProject(pid);
    const variants = project ? ctx.store.listVariants(pid).map((v) => formatVariantDto(v, ctx.baseUrl)) : [];
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ project, variants }, null, 2) }],
    };
  });

  return server;
}
