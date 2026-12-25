import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const STUDIO_HOME = process.env.ONESHOT_STUDIO_HOME ?? path.join(os.homedir(), ".oneshot-studio");
export const STUDIO_DB_PATH = path.join(STUDIO_HOME, "studio.db");
export const STUDIO_PROJECTS_DIR = path.join(STUDIO_HOME, "projects");
export const STUDIO_SAMPLES_DIR = path.join(STUDIO_HOME, "samples");
export const STUDIO_UPLOADS_DIR = path.join(STUDIO_HOME, "uploads");
export const DAEMON_LOCK_PATH = path.join(STUDIO_HOME, "daemon.json");

export type ClientTag = "claude" | "gemini" | "chatgpt" | "ui" | "cli";
export type JobLane = "ffmpeg" | "voice" | "render" | "concat";
export type JobStatus = "queued" | "running" | "done" | "partial" | "failed" | "cancelled";

export interface StageProgress {
  voice: number;
  visual: number;
  mix: number;
  qc: number;
}

export interface ProjectRow {
  id: string;
  name: string;
  product: string;
  source_path: string;
  out_dir: string;
  client_tag: ClientTag;
  tags_json: string;
  status: string;
  stages_json: string;
  qc_sheet_path: string | null;
  contact_sheet_path: string | null;
  created_at: number;
  updated_at: number;
}

export interface VariantRow {
  id: string;
  project_id: string;
  variant_key: string;
  parent_variant_id: string | null;
  version_num: number;
  swap_tier: string | null;
  style_id: string;
  visual_engine: string;
  assembly_engine: string;
  angle: string;
  status: string;
  duration_sec: number;
  resolution: string;
  size_kb: number;
  lufs_input_i: number | null;
  lufs_output_i: number | null;
  sfx_count: number;
  has_bgm: number;
  voice_used: string | null;
  script_text: string | null;
  caption_script: string | null;
  final_full_path: string | null;
  final_clean_path: string | null;
  visual_master_path: string | null;
  voiceover_path: string | null;
  concat_project_path: string | null;
  cover_path: string | null;
  recipe_path: string | null;
  approved: number;
  note: string | null;
  warnings_json: string;
  created_at: number;
  updated_at: number;
}

export interface JobRow {
  id: string;
  type: string;
  lane: JobLane;
  priority: number;
  status: JobStatus;
  stage: string;
  progress_pct: number;
  message: string;
  project_id: string | null;
  variant_id: string | null;
  client_tag: ClientTag;
  payload_json: string;
  result_json: string | null;
  error_message: string | null;
  idempotency_key: string | null;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

export interface LogRow {
  seq: number;
  job_id: string | null;
  project_id: string | null;
  level: string;
  message: string;
  created_at: number;
}

export interface StyleSampleRow {
  style_id: string;
  sample_video_path: string | null;
  poster_path: string | null;
  reference_video_path: string | null;
  ref_grid_path: string | null;
  status: string;
  duration_sec: number | null;
  updated_at: number;
}

export class StudioStore {
  readonly db: DatabaseSync;

  constructor(dbPath = STUDIO_DB_PATH) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.mkdirSync(STUDIO_PROJECTS_DIR, { recursive: true });
    fs.mkdirSync(STUDIO_SAMPLES_DIR, { recursive: true });
    fs.mkdirSync(STUDIO_UPLOADS_DIR, { recursive: true });

    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        product TEXT NOT NULL DEFAULT '',
        source_path TEXT NOT NULL,
        out_dir TEXT NOT NULL,
        client_tag TEXT NOT NULL DEFAULT 'ui',
        tags_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'queued',
        stages_json TEXT NOT NULL DEFAULT '{"voice":0,"visual":0,"mix":0,"qc":0}',
        qc_sheet_path TEXT,
        contact_sheet_path TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS variants (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        variant_key TEXT NOT NULL,
        parent_variant_id TEXT,
        version_num INTEGER NOT NULL DEFAULT 1,
        swap_tier TEXT,
        style_id TEXT NOT NULL,
        visual_engine TEXT NOT NULL DEFAULT 'hyperframes',
        assembly_engine TEXT NOT NULL DEFAULT 'ffmpeg',
        angle TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'queued',
        duration_sec REAL NOT NULL DEFAULT 0,
        resolution TEXT NOT NULL DEFAULT '1080x1920',
        size_kb INTEGER NOT NULL DEFAULT 0,
        lufs_input_i REAL,
        lufs_output_i REAL,
        sfx_count INTEGER NOT NULL DEFAULT 0,
        has_bgm INTEGER NOT NULL DEFAULT 1,
        voice_used TEXT,
        script_text TEXT,
        caption_script TEXT,
        final_full_path TEXT,
        final_clean_path TEXT,
        visual_master_path TEXT,
        voiceover_path TEXT,
        concat_project_path TEXT,
        cover_path TEXT,
        recipe_path TEXT,
        approved INTEGER NOT NULL DEFAULT 0,
        note TEXT,
        warnings_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(project_id, variant_key)
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        lane TEXT NOT NULL DEFAULT 'render',
        priority INTEGER NOT NULL DEFAULT 50,
        status TEXT NOT NULL DEFAULT 'queued',
        stage TEXT NOT NULL DEFAULT 'queued',
        progress_pct REAL NOT NULL DEFAULT 0,
        message TEXT NOT NULL DEFAULT '',
        project_id TEXT,
        variant_id TEXT,
        client_tag TEXT NOT NULL DEFAULT 'ui',
        payload_json TEXT NOT NULL DEFAULT '{}',
        result_json TEXT,
        error_message TEXT,
        idempotency_key TEXT UNIQUE,
        created_at INTEGER NOT NULL,
        started_at INTEGER,
        finished_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT,
        project_id TEXT,
        level TEXT NOT NULL DEFAULT 'info',
        message TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS style_samples (
        style_id TEXT PRIMARY KEY,
        sample_video_path TEXT,
        poster_path TEXT,
        reference_video_path TEXT,
        ref_grid_path TEXT,
        status TEXT NOT NULL DEFAULT 'ready',
        duration_sec REAL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS api_tokens (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        scopes_json TEXT NOT NULL DEFAULT '["read","generate"]',
        revoked_at INTEGER,
        last_used_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_variants_proj ON variants(project_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, lane, priority DESC, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_logs_seq ON activity_logs(seq DESC);
    `);
  }

  close(): void {
    this.db.close();
  }

  recoverCrashedJobs(): number {
    const now = Date.now();
    const running = this.db.prepare("SELECT id, project_id FROM jobs WHERE status = 'running'").all() as Array<{ id: string; project_id: string | null }>;
    for (const r of running) {
      this.db
        .prepare("UPDATE jobs SET status = 'failed', stage = 'failed', error_message = ?, finished_at = ? WHERE id = ?")
        .run("Studio daemon restarted while job was running", now, r.id);
      if (r.project_id) {
        this.db.prepare("UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'running'").run(now, r.project_id);
      }
    }
    return running.length;
  }

  // ── Projects ──
  createProject(input: {
    id?: string;
    name: string;
    product: string;
    sourcePath: string;
    outDir: string;
    clientTag: ClientTag;
    tags?: string[];
    status?: string;
  }): ProjectRow {
    const now = Date.now();
    const id = input.id ?? `proj_${crypto.randomBytes(5).toString("hex")}`;
    const tagsJson = JSON.stringify(input.tags ?? ["Vertical", "9:16"]);
    this.db
      .prepare(
        `INSERT INTO projects (id, name, product, source_path, out_dir, client_tag, tags_json, status, stages_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{"voice":0,"visual":0,"mix":0,"qc":0}', ?, ?)`
      )
      .run(id, input.name, input.product, input.sourcePath, input.outDir, input.clientTag, tagsJson, input.status ?? "queued", now, now);
    return this.getProject(id)!;
  }

  getProject(id: string): ProjectRow | null {
    return (this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as ProjectRow | undefined) ?? null;
  }

  listProjects(filter?: { status?: string; clientTag?: string; q?: string; limit?: number }): ProjectRow[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (filter?.status && filter.status !== "all") {
      if (filter.status === "rendering") clauses.push("status IN ('queued','running')");
      else clauses.push("status = ?");
      if (filter.status !== "rendering") params.push(filter.status);
    }
    if (filter?.clientTag && filter.clientTag !== "all") {
      clauses.push("client_tag = ?");
      params.push(filter.clientTag);
    }
    if (filter?.q && filter.q.trim()) {
      clauses.push("(name LIKE ? OR product LIKE ? OR tags_json LIKE ?)");
      const like = `%${filter.q.trim()}%`;
      params.push(like, like, like);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, filter?.limit ?? 50));
    params.push(limit);
    return this.db.prepare(`SELECT * FROM projects ${where} ORDER BY updated_at DESC LIMIT ?`).all(...params) as unknown as ProjectRow[];
  }

  updateProject(
    id: string,
    patch: Partial<{ status: string; stages: StageProgress; qcSheetPath: string | null; contactSheetPath: string | null; tags: string[] }>
  ): void {
    const cur = this.getProject(id);
    if (!cur) return;
    const now = Date.now();
    this.db
      .prepare(
        `UPDATE projects SET status = ?, stages_json = ?, qc_sheet_path = ?, contact_sheet_path = ?, tags_json = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        patch.status ?? cur.status,
        patch.stages ? JSON.stringify(patch.stages) : cur.stages_json,
        patch.qcSheetPath !== undefined ? patch.qcSheetPath : cur.qc_sheet_path,
        patch.contactSheetPath !== undefined ? patch.contactSheetPath : cur.contact_sheet_path,
        patch.tags ? JSON.stringify(patch.tags) : cur.tags_json,
        now,
        id
      );
  }

  deleteProject(id: string): boolean {
    const res = this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  // ── Variants ──
  upsertVariant(v: {
    id?: string;
    projectId: string;
    variantKey: string;
    parentVariantId?: string | null;
    versionNum?: number;
    swapTier?: string | null;
    styleId: string;
    visualEngine?: string;
    assemblyEngine?: string;
    angle?: string;
    status: string;
    durationSec?: number;
    resolution?: string;
    sizeKb?: number;
    lufsInputI?: number | null;
    lufsOutputI?: number | null;
    sfxCount?: number;
    hasBgm?: boolean;
    voiceUsed?: string | null;
    scriptText?: string | null;
    captionScript?: string | null;
    finalFullPath?: string | null;
    finalCleanPath?: string | null;
    visualMasterPath?: string | null;
    voiceoverPath?: string | null;
    concatProjectPath?: string | null;
    coverPath?: string | null;
    recipePath?: string | null;
    warnings?: string[];
  }): VariantRow {
    const now = Date.now();
    const existing = this.db
      .prepare("SELECT * FROM variants WHERE project_id = ? AND variant_key = ?")
      .get(v.projectId, v.variantKey) as VariantRow | undefined;
    const id = existing?.id ?? v.id ?? `var_${crypto.randomBytes(5).toString("hex")}`;

    if (existing) {
      this.db
        .prepare(
          `UPDATE variants SET
            style_id = ?, visual_engine = ?, assembly_engine = ?, angle = ?, status = ?,
            duration_sec = ?, resolution = ?, size_kb = ?, lufs_input_i = ?, lufs_output_i = ?,
            sfx_count = ?, has_bgm = ?, voice_used = ?, script_text = ?, caption_script = ?,
            final_full_path = ?, final_clean_path = ?, visual_master_path = ?, voiceover_path = ?,
            concat_project_path = ?, cover_path = ?, recipe_path = ?, warnings_json = ?,
            swap_tier = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          v.styleId,
          v.visualEngine ?? existing.visual_engine,
          v.assemblyEngine ?? existing.assembly_engine,
          v.angle ?? existing.angle,
          v.status,
          v.durationSec ?? existing.duration_sec,
          v.resolution ?? existing.resolution,
          v.sizeKb ?? existing.size_kb,
          v.lufsInputI !== undefined ? v.lufsInputI : existing.lufs_input_i,
          v.lufsOutputI !== undefined ? v.lufsOutputI : existing.lufs_output_i,
          v.sfxCount ?? existing.sfx_count,
          v.hasBgm !== undefined ? (v.hasBgm ? 1 : 0) : existing.has_bgm,
          v.voiceUsed !== undefined ? v.voiceUsed : existing.voice_used,
          v.scriptText !== undefined ? v.scriptText : existing.script_text,
          v.captionScript !== undefined ? v.captionScript : existing.caption_script,
          v.finalFullPath !== undefined ? v.finalFullPath : existing.final_full_path,
          v.finalCleanPath !== undefined ? v.finalCleanPath : existing.final_clean_path,
          v.visualMasterPath !== undefined ? v.visualMasterPath : existing.visual_master_path,
          v.voiceoverPath !== undefined ? v.voiceoverPath : existing.voiceover_path,
          v.concatProjectPath !== undefined ? v.concatProjectPath : existing.concat_project_path,
          v.coverPath !== undefined ? v.coverPath : existing.cover_path,
          v.recipePath !== undefined ? v.recipePath : existing.recipe_path,
          v.warnings ? JSON.stringify(v.warnings) : existing.warnings_json,
          v.swapTier !== undefined ? v.swapTier : existing.swap_tier,
          now,
          id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO variants (
            id, project_id, variant_key, parent_variant_id, version_num, swap_tier,
            style_id, visual_engine, assembly_engine, angle, status, duration_sec, resolution, size_kb,
            lufs_input_i, lufs_output_i, sfx_count, has_bgm, voice_used, script_text, caption_script,
            final_full_path, final_clean_path, visual_master_path, voiceover_path, concat_project_path,
            cover_path, recipe_path, warnings_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          v.projectId,
          v.variantKey,
          v.parentVariantId ?? null,
          v.versionNum ?? 1,
          v.swapTier ?? null,
          v.styleId,
          v.visualEngine ?? "hyperframes",
          v.assemblyEngine ?? "ffmpeg",
          v.angle ?? "",
          v.status,
          v.durationSec ?? 0,
          v.resolution ?? "1080x1920",
          v.sizeKb ?? 0,
          v.lufsInputI ?? null,
          v.lufsOutputI ?? null,
          v.sfxCount ?? 0,
          v.hasBgm === false ? 0 : 1,
          v.voiceUsed ?? null,
          v.scriptText ?? null,
          v.captionScript ?? null,
          v.finalFullPath ?? null,
          v.finalCleanPath ?? null,
          v.visualMasterPath ?? null,
          v.voiceoverPath ?? null,
          v.concatProjectPath ?? null,
          v.coverPath ?? null,
          v.recipePath ?? null,
          JSON.stringify(v.warnings ?? []),
          now,
          now
        );
    }
    return this.getVariant(id)!;
  }

  getVariant(id: string): VariantRow | null {
    return (this.db.prepare("SELECT * FROM variants WHERE id = ?").get(id) as VariantRow | undefined) ?? null;
  }

  getVariantByKey(projectId: string, variantKey: string): VariantRow | null {
    return (
      (this.db.prepare("SELECT * FROM variants WHERE project_id = ? AND variant_key = ?").get(projectId, variantKey) as VariantRow | undefined) ??
      null
    );
  }

  listVariants(projectId: string): VariantRow[] {
    return this.db.prepare("SELECT * FROM variants WHERE project_id = ? ORDER BY created_at ASC").all(projectId) as unknown as VariantRow[];
  }

  setVariantApproval(variantId: string, approved: boolean, note?: string): VariantRow | null {
    const cur = this.getVariant(variantId);
    if (!cur) return null;
    this.db
      .prepare("UPDATE variants SET approved = ?, note = ?, updated_at = ? WHERE id = ?")
      .run(approved ? 1 : 0, note !== undefined ? note : cur.note, Date.now(), variantId);
    return this.getVariant(variantId);
  }

  // ── Jobs ──
  createJob(input: {
    type: string;
    lane: JobLane;
    priority?: number;
    projectId?: string | null;
    variantId?: string | null;
    clientTag: ClientTag;
    payload: unknown;
    idempotencyKey?: string | null;
  }): JobRow {
    if (input.idempotencyKey) {
      const prev = this.db.prepare("SELECT * FROM jobs WHERE idempotency_key = ?").get(input.idempotencyKey) as JobRow | undefined;
      if (prev) return prev;
    }
    const id = `job_${crypto.randomBytes(5).toString("hex")}`;
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO jobs (id, type, lane, priority, status, stage, progress_pct, message, project_id, variant_id, client_tag, payload_json, idempotency_key, created_at)
         VALUES (?, ?, ?, ?, 'queued', 'queued', 0, 'Queued', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.type,
        input.lane,
        input.priority ?? 50,
        input.projectId ?? null,
        input.variantId ?? null,
        input.clientTag,
        JSON.stringify(input.payload),
        input.idempotencyKey ?? null,
        now
      );
    return this.getJob(id)!;
  }

  getJob(id: string): JobRow | null {
    return (this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as JobRow | undefined) ?? null;
  }

  listJobs(limit = 40): JobRow[] {
    return this.db.prepare("SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?").all(limit) as unknown as JobRow[];
  }

  updateJob(
    id: string,
    patch: Partial<{ status: JobStatus; stage: string; progressPct: number; message: string; result: unknown; errorMessage: string | null; startedAt: number; finishedAt: number }>
  ): JobRow | null {
    const cur = this.getJob(id);
    if (!cur) return null;
    this.db
      .prepare(
        `UPDATE jobs SET status = ?, stage = ?, progress_pct = ?, message = ?, result_json = ?, error_message = ?, started_at = ?, finished_at = ? WHERE id = ?`
      )
      .run(
        patch.status ?? cur.status,
        patch.stage ?? cur.stage,
        patch.progressPct !== undefined ? patch.progressPct : cur.progress_pct,
        patch.message ?? cur.message,
        patch.result !== undefined ? JSON.stringify(patch.result) : cur.result_json,
        patch.errorMessage !== undefined ? patch.errorMessage : cur.error_message,
        patch.startedAt !== undefined ? patch.startedAt : cur.started_at,
        patch.finishedAt !== undefined ? patch.finishedAt : cur.finished_at,
        id
      );
    return this.getJob(id);
  }

  // ── Activity Logs ──
  appendLog(entry: { jobId?: string | null; projectId?: string | null; level?: string; message: string }): LogRow {
    const now = Date.now();
    const res = this.db
      .prepare("INSERT INTO activity_logs (job_id, project_id, level, message, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(entry.jobId ?? null, entry.projectId ?? null, entry.level ?? "info", entry.message, now);
    // Keep ring buffer lean (last 1000 rows)
    const seq = Number(res.lastInsertRowid);
    if (seq % 100 === 0) {
      this.db.prepare("DELETE FROM activity_logs WHERE seq < ?").run(seq - 1000);
    }
    return { seq, job_id: entry.jobId ?? null, project_id: entry.projectId ?? null, level: entry.level ?? "info", message: entry.message, created_at: now };
  }

  listLogs(limit = 80, afterSeq = 0): LogRow[] {
    if (afterSeq > 0) {
      return this.db.prepare("SELECT * FROM activity_logs WHERE seq > ? ORDER BY seq ASC LIMIT ?").all(afterSeq, limit) as unknown as LogRow[];
    }
    const rows = this.db.prepare("SELECT * FROM activity_logs ORDER BY seq DESC LIMIT ?").all(limit) as unknown as LogRow[];
    return rows.reverse();
  }

  clearLogs(): void {
    this.db.exec("DELETE FROM activity_logs");
  }

  // ── Style Samples ──
  upsertStyleSample(s: {
    styleId: string;
    sampleVideoPath?: string | null;
    posterPath?: string | null;
    referenceVideoPath?: string | null;
    refGridPath?: string | null;
    status?: string;
    durationSec?: number | null;
  }): StyleSampleRow {
    const now = Date.now();
    const cur = this.getStyleSample(s.styleId);
    if (cur) {
      this.db
        .prepare(
          `UPDATE style_samples SET sample_video_path = ?, poster_path = ?, reference_video_path = ?, ref_grid_path = ?, status = ?, duration_sec = ?, updated_at = ? WHERE style_id = ?`
        )
        .run(
          s.sampleVideoPath !== undefined ? s.sampleVideoPath : cur.sample_video_path,
          s.posterPath !== undefined ? s.posterPath : cur.poster_path,
          s.referenceVideoPath !== undefined ? s.referenceVideoPath : cur.reference_video_path,
          s.refGridPath !== undefined ? s.refGridPath : cur.ref_grid_path,
          s.status ?? cur.status,
          s.durationSec !== undefined ? s.durationSec : cur.duration_sec,
          now,
          s.styleId
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO style_samples (style_id, sample_video_path, poster_path, reference_video_path, ref_grid_path, status, duration_sec, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          s.styleId,
          s.sampleVideoPath ?? null,
          s.posterPath ?? null,
          s.referenceVideoPath ?? null,
          s.refGridPath ?? null,
          s.status ?? "ready",
          s.durationSec ?? null,
          now
        );
    }
    return this.getStyleSample(s.styleId)!;
  }

  getStyleSample(styleId: string): StyleSampleRow | null {
    return (this.db.prepare("SELECT * FROM style_samples WHERE style_id = ?").get(styleId) as StyleSampleRow | undefined) ?? null;
  }

  listStyleSamples(): Map<string, StyleSampleRow> {
    const rows = this.db.prepare("SELECT * FROM style_samples").all() as unknown as StyleSampleRow[];
    return new Map(rows.map((r) => [r.style_id, r]));
  }

  // ── API Tokens (SHA-256 hashed for Remote / ChatGPT MCP) ──
  createApiToken(label: string, scopes = ["read", "generate"]): { id: string; label: string; token: string; scopes: string[]; createdAt: number } {
    const id = `tok_${crypto.randomBytes(4).toString("hex")}`;
    const raw = `osvs_${crypto.randomBytes(24).toString("hex")}`;
    const hash = crypto.createHash("sha256").update(raw).digest("hex");
    const now = Date.now();
    this.db
      .prepare("INSERT INTO api_tokens (id, label, token_hash, scopes_json, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, label, hash, JSON.stringify(scopes), now);
    return { id, label, token: raw, scopes, createdAt: now };
  }

  verifyApiToken(rawToken: string): { id: string; label: string; scopes: string[] } | null {
    const hash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const row = this.db
      .prepare("SELECT id, label, scopes_json FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL")
      .get(hash) as { id: string; label: string; scopes_json: string } | undefined;
    if (!row) return null;
    this.db.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(Date.now(), row.id);
    return { id: row.id, label: row.label, scopes: JSON.parse(row.scopes_json) as string[] };
  }

  listApiTokens(): Array<{ id: string; label: string; scopes: string[]; lastUsedAt: number | null; createdAt: number }> {
    const rows = this.db
      .prepare("SELECT id, label, scopes_json, last_used_at, created_at FROM api_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC")
      .all() as Array<{ id: string; label: string; scopes_json: string; last_used_at: number | null; created_at: number }>;
    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      scopes: JSON.parse(r.scopes_json) as string[],
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    }));
  }

  revokeApiToken(id: string): boolean {
    const res = this.db.prepare("UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(Date.now(), id);
    return Number(res.changes) > 0;
  }

  // ── KPI Summary for Studio Header ──
  getStats(): { totalProjects: number; renderingCount: number; completedCount: number; failedCount: number; successRate: number; avgRenderSeconds: number } {
    const projects = this.db.prepare("SELECT status FROM projects").all() as Array<{ status: string }>;
    const totalProjects = projects.length;
    const renderingCount = projects.filter((p) => p.status === "queued" || p.status === "running").length;
    const completedCount = projects.filter((p) => p.status === "done" || p.status === "completed").length;
    const failedCount = projects.filter((p) => p.status === "failed").length;
    const finished = completedCount + failedCount;
    const successRate = finished > 0 ? Number(((completedCount / finished) * 100).toFixed(1)) : 100;

    const doneJobs = this.db
      .prepare("SELECT started_at, finished_at FROM jobs WHERE status = 'done' AND started_at IS NOT NULL AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 30")
      .all() as Array<{ started_at: number; finished_at: number }>;
    const avgRenderSeconds =
      doneJobs.length > 0
        ? Number((doneJobs.reduce((acc, j) => acc + Math.max(0.5, (j.finished_at - j.started_at) / 1000), 0) / doneJobs.length).toFixed(1))
        : 28.5;

    return { totalProjects, renderingCount, completedCount, failedCount, successRate, avgRenderSeconds };
  }
}
