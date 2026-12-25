import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { executeVoiceSwap, type VoiceSwapMode } from "../core/voice-swap.js";
import {
  buildQuickPlan,
  CUSTOM_STYLES_DIR,
  ffprobeJson,
  prepareSource,
  renderFromPlan,
  validateStylePreset,
  type PlanDoc,
  type PlanVariant,
} from "../runner.js";
import { BUILTIN_STYLE_PRESET_IDS, loadCustomStyleRecipes, type StylePresetId } from "../styles/presets.js";
import {
  STUDIO_PROJECTS_DIR,
  STUDIO_SAMPLES_DIR,
  type ClientTag,
  type JobLane,
  type JobRow,
  type StageProgress,
  type StudioStore,
} from "./store.js";

export interface StudioEvent {
  type: "job_updated" | "project_updated" | "variant_updated" | "log" | "style_updated";
  data: unknown;
  ts: number;
}

const LANE_LIMITS: Record<JobLane, number> = {
  ffmpeg: 2,
  voice: 1,
  render: 1,
  concat: 1,
};

interface QueuedTask {
  jobId: string;
  lane: JobLane;
  priority: number;
  run: () => Promise<unknown>;
}

export class StudioQueue {
  readonly bus = new EventEmitter();
  private runningByLane: Record<JobLane, number> = { ffmpeg: 0, voice: 0, render: 0, concat: 0 };
  private waiting: QueuedTask[] = [];
  private cancelled = new Set<string>();

  constructor(readonly store: StudioStore) {
    this.bus.setMaxListeners(100);
  }

  emit(type: StudioEvent["type"], data: unknown): void {
    this.bus.emit("event", { type, data, ts: Date.now() } satisfies StudioEvent);
  }

  log(message: string, opts: { jobId?: string | null; projectId?: string | null; level?: "info" | "warn" | "success" | "error" } = {}): void {
    const row = this.store.appendLog({
      jobId: opts.jobId ?? null,
      projectId: opts.projectId ?? null,
      level: opts.level ?? "info",
      message,
    });
    this.emit("log", row);
  }

  getActiveCount(): number {
    return Object.values(this.runningByLane).reduce((a, b) => a + b, 0);
  }

  cancelJob(jobId: string): boolean {
    const job = this.store.getJob(jobId);
    if (!job || job.status === "done" || job.status === "failed" || job.status === "cancelled") return false;
    this.cancelled.add(jobId);
    this.waiting = this.waiting.filter((w) => w.jobId !== jobId);
    const updated = this.store.updateJob(jobId, {
      status: "cancelled",
      stage: "cancelled",
      message: "Job cancelled by user",
      finishedAt: Date.now(),
    });
    if (job.project_id) {
      this.store.updateProject(job.project_id, { status: "failed" });
      this.emit("project_updated", this.store.getProject(job.project_id));
    }
    this.emit("job_updated", updated);
    this.log(`Cancelled job ${jobId}`, { jobId, projectId: job.project_id, level: "warn" });
    return true;
  }

  private schedule(): void {
    this.waiting.sort((a, b) => b.priority - a.priority);
    for (let i = 0; i < this.waiting.length; ) {
      const task = this.waiting[i];
      if (this.runningByLane[task.lane] >= LANE_LIMITS[task.lane]) {
        i++;
        continue;
      }
      this.waiting.splice(i, 1);
      if (this.cancelled.has(task.jobId)) continue;
      this.runningByLane[task.lane]++;
      const started = this.store.updateJob(task.jobId, { status: "running", startedAt: Date.now() });
      this.emit("job_updated", started);

      task
        .run()
        .then((result) => {
          if (this.cancelled.has(task.jobId)) return;
          const done = this.store.updateJob(task.jobId, {
            status: "done",
            stage: "done",
            progressPct: 100,
            message: "Completed",
            result,
            finishedAt: Date.now(),
          });
          this.emit("job_updated", done);
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          const failed = this.store.updateJob(task.jobId, {
            status: "failed",
            stage: "failed",
            errorMessage: msg,
            message: msg,
            finishedAt: Date.now(),
          });
          this.emit("job_updated", failed);
          const cur = this.store.getJob(task.jobId);
          if (cur?.project_id) {
            this.store.updateProject(cur.project_id, { status: "failed" });
            this.emit("project_updated", this.store.getProject(cur.project_id));
          }
          this.log(`Job ${task.jobId} failed: ${msg}`, { jobId: task.jobId, projectId: cur?.project_id, level: "error" });
        })
        .finally(() => {
          this.runningByLane[task.lane] = Math.max(0, this.runningByLane[task.lane] - 1);
          this.schedule();
        });
    }
  }

  /**
   * Wait up to `timeoutMs` (capped at 25_000ms for MCP HTTP safety) for a job to finish.
   */
  async waitForJob(jobId: string, timeoutMs = 25_000): Promise<JobRow | null> {
    const cap = Math.min(25_000, Math.max(500, timeoutMs));
    const current = this.store.getJob(jobId);
    if (!current || ["done", "failed", "cancelled", "partial"].includes(current.status)) {
      return current;
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.bus.off("event", onEv);
        resolve(this.store.getJob(jobId));
      }, cap);
      const onEv = (ev: StudioEvent) => {
        if (ev.type === "job_updated" && (ev.data as JobRow | null)?.id === jobId) {
          const j = ev.data as JobRow;
          if (["done", "failed", "cancelled", "partial"].includes(j.status)) {
            clearTimeout(timer);
            this.bus.off("event", onEv);
            resolve(j);
          }
        }
      };
      this.bus.on("event", onEv);
    });
  }

  /**
   * Enqueue a full multi-variant video batch (from MCP or Studio UI).
   */
  enqueueBatch(input: {
    projectName?: string;
    product: string;
    sourcePath: string;
    styles?: StylePresetId[];
    variants?: PlanVariant[];
    voiceFile?: string | null;
    voiceScript?: string | null;
    voiceId?: string | null;
    language?: string;
    commercialUse?: boolean;
    dualExport?: boolean;
    engine?: "auto" | "concat" | "ffmpeg";
    cutout?: boolean;
    clientTag: ClientTag;
    tags?: string[];
    idempotencyKey?: string | null;
  }): { projectId: string; jobId: string; status: string } {
    if (!fs.existsSync(input.sourcePath)) {
      throw new Error(`Không tìm thấy video nguồn: ${input.sourcePath}`);
    }
    const customRecipes = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
    const chosenStyles: StylePresetId[] =
      input.variants && input.variants.length > 0
        ? input.variants.map((v) => validateStylePreset(v.stylePreset ?? "creator-reel-editorial", customRecipes))
        : (input.styles && input.styles.length > 0 ? input.styles : (["creator-reel-editorial"] as StylePresetId[])).map((s) =>
            validateStylePreset(s, customRecipes)
          );

    const projectName = input.projectName?.trim() || `${input.product} — ${chosenStyles[0]}`;
    const tempProject = this.store.createProject({
      name: projectName,
      product: input.product,
      sourcePath: input.sourcePath,
      outDir: path.join(STUDIO_PROJECTS_DIR, `pending-${Date.now()}`),
      clientTag: input.clientTag,
      tags: input.tags ?? [input.product.split(" ")[0] || "Product", "Vertical", ...chosenStyles.slice(0, 2)],
      status: "queued",
    });
    const outDir = path.join(STUDIO_PROJECTS_DIR, tempProject.id);
    fs.mkdirSync(outDir, { recursive: true });
    this.store.db.prepare("UPDATE projects SET out_dir = ? WHERE id = ?").run(outDir, tempProject.id);

    const job = this.store.createJob({
      type: "batch",
      lane: "render",
      priority: 60,
      projectId: tempProject.id,
      clientTag: input.clientTag,
      payload: { ...input, outDir },
      idempotencyKey: input.idempotencyKey ?? null,
    });

    // Pre-register placeholder variants so UI shows them immediately
    const variantKeys =
      input.variants && input.variants.length > 0
        ? input.variants.map((v, i) => v.id || `v${i + 1}-${v.stylePreset ?? "creator-reel-editorial"}`)
        : chosenStyles.map((st, i) => `v${i + 1}-${st}`);
    variantKeys.forEach((vk, i) => {
      this.store.upsertVariant({
        projectId: tempProject.id,
        variantKey: vk,
        styleId: chosenStyles[i] ?? "creator-reel-editorial",
        status: "queued",
      });
    });

    this.emit("project_updated", this.store.getProject(tempProject.id));
    this.log(`Queued project '${projectName}' (${variantKeys.length} variants) via ${input.clientTag.toUpperCase()}`, {
      jobId: job.id,
      projectId: tempProject.id,
      level: "info",
    });

    this.waiting.push({
      jobId: job.id,
      lane: "render",
      priority: 60,
      run: async () => {
        const stages: StageProgress = { voice: 0, visual: 0, mix: 0, qc: 0 };
        this.store.updateProject(tempProject.id, { status: "running", stages });
        this.emit("project_updated", this.store.getProject(tempProject.id));

        const analysis = await prepareSource(input.sourcePath, outDir, 12);
        this.store.updateProject(tempProject.id, { contactSheetPath: analysis.contactSheetPath });

        let plan: PlanDoc;
        if (input.variants && input.variants.length > 0) {
          plan = {
            schemaVersion: 1,
            source: input.sourcePath,
            outDir,
            product: input.product,
            dualExport: input.dualExport !== false,
            variants: input.variants.map((v, idx) => ({
              ...v,
              id: v.id || `v${idx + 1}-${v.stylePreset ?? "creator-reel-editorial"}`,
            })),
          };
        } else {
          plan = buildQuickPlan(analysis, {
            out: outDir,
            product: input.product,
            styles: chosenStyles,
            customRecipes,
            voiceFile: input.voiceFile ?? null,
            voiceScript: input.voiceScript ?? null,
            language: input.language ?? "vi",
            dualExport: input.dualExport !== false,
            cutout: Boolean(input.cutout),
          });
          if (input.voiceId || input.commercialUse !== undefined) {
            for (const v of plan.variants) {
              if (v.voice && v.voice.provider !== "file") {
                if (input.voiceId) v.voice.voice = input.voiceId;
                if (input.commercialUse !== undefined) v.voice.commercialUse = input.commercialUse;
              }
            }
          }
        }

        const planPath = path.join(outDir, "plan.json");
        fs.writeFileSync(planPath, JSON.stringify(plan, null, 2));

        const manifest = await renderFromPlan(planPath, {
          out: outDir,
          engine: input.engine ?? "auto",
          setExitCodeOnFail: false,
          onProgress: (ev) => {
            if (ev.stage === "voice") stages.voice = Math.max(stages.voice, ev.progressPct >= 25 ? 100 : 50);
            if (ev.stage === "visual") {
              stages.voice = 100;
              stages.visual = Math.max(stages.visual, ev.progressPct >= 65 ? 100 : 55);
            }
            if (ev.stage === "mix") {
              stages.voice = 100;
              stages.visual = 100;
              stages.mix = Math.max(stages.mix, 72);
            }
            if (ev.stage === "qc") {
              stages.voice = 100;
              stages.visual = 100;
              stages.mix = 100;
              stages.qc = 95;
            }
            if (ev.stage === "done") {
              stages.voice = 100;
              stages.visual = 100;
              stages.mix = 100;
              stages.qc = 100;
            }
            this.store.updateProject(tempProject.id, { stages });
            this.store.updateJob(job.id, { stage: ev.stage, progressPct: ev.progressPct, message: ev.message });
            this.emit("project_updated", this.store.getProject(tempProject.id));
            this.emit("job_updated", this.store.getJob(job.id));
            this.log(ev.message, { jobId: job.id, projectId: tempProject.id, level: ev.level ?? "info" });
          },
        });

        const rendered = (manifest.variants as Array<Record<string, unknown>>) ?? [];
        for (const r of rendered) {
          const lufs = r.lufs as { inputI?: number | null; outputI?: number | null } | null;
          const saved = this.store.upsertVariant({
            projectId: tempProject.id,
            variantKey: String(r.id),
            styleId: String(r.stylePreset ?? "creator-reel-editorial"),
            visualEngine: String(r.visualEngine ?? "hyperframes"),
            assemblyEngine: String(r.engine ?? "ffmpeg"),
            angle: String(r.angle ?? ""),
            status: String(r.status ?? "done"),
            durationSec: Number(r.durationSeconds ?? 0),
            resolution: String(r.resolution ?? "1080x1920"),
            sizeKb: Number(r.sizeKB ?? 0),
            lufsInputI: lufs?.inputI ?? null,
            lufsOutputI: lufs?.outputI ?? null,
            sfxCount: Number(r.sfxCount ?? 0),
            hasBgm: Boolean(r.hasBgm),
            voiceUsed: (r.voiceUsed as string) ?? null,
            scriptText: (r.script as string) ?? null,
            captionScript: (r.captionScript as string) ?? null,
            finalFullPath: (r.finalFull as string) ?? null,
            finalCleanPath: (r.finalClean as string) ?? null,
            visualMasterPath: (r.visualMaster as string) ?? null,
            voiceoverPath: (r.voiceoverPath as string) ?? null,
            concatProjectPath: (r.concatProject as string) ?? null,
            coverPath: (r.cover as string) ?? null,
            recipePath: path.join(outDir, String(r.id), "recipe.json"),
            warnings: (r.warnings as string[]) ?? [],
          });
          this.emit("variant_updated", saved);
        }

        const failedCount = Number(manifest.failed ?? 0);
        const succeededCount = Number(manifest.succeeded ?? 0);
        const finalStatus = succeededCount > 0 ? "completed" : "failed";
        this.store.updateProject(tempProject.id, {
          status: finalStatus,
          stages: finalStatus === "completed" ? { voice: 100, visual: 100, mix: 100, qc: 100 } : stages,
          qcSheetPath: (manifest.qcSheet as string) ?? null,
        });
        this.emit("project_updated", this.store.getProject(tempProject.id));
        this.log(`Project '${projectName}' completed! (${succeededCount}/${rendered.length} variants)`, {
          jobId: job.id,
          projectId: tempProject.id,
          level: failedCount > 0 ? "warn" : "success",
        });
        return { projectId: tempProject.id, succeeded: succeededCount, failed: failedCount };
      },
    });

    this.schedule();
    return { projectId: tempProject.id, jobId: job.id, status: "queued" };
  }

  /**
   * Enqueue a 2-Tier Voice Swap (Fast Re-Mux runs on high-priority `ffmpeg` lane ~3s!).
   */
  enqueueVoiceSwap(input: {
    projectId: string;
    variantId: string;
    mode?: VoiceSwapMode;
    voice?: string;
    voiceFile?: string;
    language?: string;
    speed?: number;
    script?: string;
    captionScript?: string;
    commercialUse?: boolean;
    instructions?: string;
    clientTag: ClientTag;
  }): { jobId: string; lane: JobLane; status: string } {
    const project = this.store.getProject(input.projectId);
    if (!project) throw new Error(`Không tìm thấy project: ${input.projectId}`);
    const parentVariant = this.store.getVariant(input.variantId) ?? this.store.getVariantByKey(input.projectId, input.variantId);
    if (!parentVariant) throw new Error(`Không tìm thấy variant: ${input.variantId}`);

    const lane: JobLane = input.mode === "smart_resync" ? "render" : "ffmpeg";
    const priority = lane === "ffmpeg" ? 100 : 75;
    const job = this.store.createJob({
      type: "voice_swap",
      lane,
      priority,
      projectId: project.id,
      variantId: parentVariant.id,
      clientTag: input.clientTag,
      payload: input,
    });

    this.log(`Voice swap requested on ${parentVariant.variant_key} (${input.mode ?? "auto"})`, {
      jobId: job.id,
      projectId: project.id,
      level: "info",
    });

    this.waiting.push({
      jobId: job.id,
      lane,
      priority,
      run: async () => {
        const res = await executeVoiceSwap(
          this.store,
          {
            project,
            parentVariant,
            mode: input.mode ?? "auto",
            voice: input.voice,
            voiceFile: input.voiceFile,
            language: input.language,
            speed: input.speed,
            script: input.script,
            captionScript: input.captionScript,
            commercialUse: input.commercialUse,
            instructions: input.instructions,
          },
          (ev) => {
            this.store.updateJob(job.id, { stage: ev.stage, progressPct: ev.progressPct, message: ev.message });
            this.emit("job_updated", this.store.getJob(job.id));
            this.log(ev.message, { jobId: job.id, projectId: project.id, level: ev.level ?? "info" });
          }
        );
        this.emit("variant_updated", res.variant);
        this.emit("project_updated", this.store.getProject(project.id));
        return { variantId: res.variant.id, variantKey: res.variant.variant_key, tier: res.tier };
      },
    });

    this.schedule();
    return { jobId: job.id, lane, status: "queued" };
  }

  /**
   * Generate sample video(s) for Style Library from a demo source clip (low priority).
   */
  enqueueStyleSamples(input: {
    sourcePath: string;
    voiceFile?: string | null;
    script?: string;
    product?: string;
    styleIds?: string[];
    clientTag: ClientTag;
  }): { jobId: string; styles: string[] } {
    const customRecipes = loadCustomStyleRecipes(CUSTOM_STYLES_DIR);
    const targets =
      input.styleIds && input.styleIds.length > 0
        ? input.styleIds.map((s) => validateStylePreset(s, customRecipes))
        : ([...BUILTIN_STYLE_PRESET_IDS] as StylePresetId[]);

    const job = this.store.createJob({
      type: "generate_samples",
      lane: "render",
      priority: 15,
      clientTag: input.clientTag,
      payload: { sourcePath: input.sourcePath, styles: targets },
    });

    this.waiting.push({
      jobId: job.id,
      lane: "render",
      priority: 15,
      run: async () => {
        const workDir = path.join(STUDIO_SAMPLES_DIR, "_build");
        fs.mkdirSync(workDir, { recursive: true });
        const analysis = await prepareSource(input.sourcePath, workDir, 8);
        const plan = buildQuickPlan(analysis, {
          out: workDir,
          product: input.product ?? "Studio Sample",
          styles: targets,
          customRecipes,
          voiceFile: input.voiceFile ?? null,
          voiceScript: input.script ?? "Thật ra hồi đầu mình hơi ngại dùng thử, nhưng chỉ một chạm nhẹ vài giây là thấy khác hẳn luôn.",
          language: "vi",
          dualExport: false,
        });
        const planPath = path.join(workDir, "plan-samples.json");
        fs.writeFileSync(planPath, JSON.stringify(plan, null, 2));

        const manifest = await renderFromPlan(planPath, {
          out: workDir,
          engine: "ffmpeg",
          dualExport: false,
          setExitCodeOnFail: false,
          onProgress: (ev) => {
            this.store.updateJob(job.id, { stage: ev.stage, progressPct: ev.progressPct, message: ev.message });
            this.emit("job_updated", this.store.getJob(job.id));
            this.log(`[Sample] ${ev.message}`, { jobId: job.id, level: ev.level ?? "info" });
          },
        });

        const rendered = (manifest.variants as Array<Record<string, unknown>>) ?? [];
        let readyCount = 0;
        for (const r of rendered) {
          if (r.status !== "done" || typeof r.finalFull !== "string") continue;
          const sid = String(r.stylePreset);
          const sDir = path.join(STUDIO_SAMPLES_DIR, sid);
          fs.mkdirSync(sDir, { recursive: true });
          const sampleMp4 = path.join(sDir, "sample.mp4");
          const posterPng = path.join(sDir, "poster.png");
          fs.copyFileSync(r.finalFull, sampleMp4);
          if (typeof r.cover === "string" && fs.existsSync(r.cover)) fs.copyFileSync(r.cover, posterPng);
          const meta = await ffprobeJson(sampleMp4);
          const row = this.store.upsertStyleSample({
            styleId: sid,
            sampleVideoPath: sampleMp4,
            posterPath: fs.existsSync(posterPng) ? posterPng : null,
            status: "ready",
            durationSec: meta.duration,
          });
          this.emit("style_updated", row);
          readyCount++;
        }
        return { readyCount, total: targets.length };
      },
    });

    this.schedule();
    return { jobId: job.id, styles: targets };
  }
}
