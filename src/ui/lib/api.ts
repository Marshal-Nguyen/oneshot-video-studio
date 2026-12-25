export interface StageProgress {
  voice: number;
  visual: number;
  mix: number;
  qc: number;
}

export interface VariantDto {
  id: string;
  projectId: string;
  variantKey: string;
  parentVariantId: string | null;
  versionNum: number;
  swapTier: string | null;
  styleId: string;
  visualEngine: string;
  assemblyEngine: string;
  angle: string;
  status: string;
  durationSeconds: number;
  resolution: string;
  sizeKB: number;
  lufs: { inputI: number | null; outputI: number | null; targetI: number } | null;
  sfxCount: number;
  hasBgm: boolean;
  voiceUsed: string | null;
  script: string | null;
  captionScript: string | null;
  approved: boolean;
  note: string | null;
  warnings: string[];
  hasVisualMaster: boolean;
  hasConcatProject: boolean;
  urls: {
    finalFull: string | null;
    finalClean: string | null;
    cover: string | null;
    voiceover: string | null;
    concatZip: string | null;
  };
  createdAt: number;
  updatedAt: number;
}

export interface ProjectDto {
  id: string;
  name: string;
  product: string;
  sourcePath: string;
  clientTag: "claude" | "gemini" | "chatgpt" | "ui" | "cli";
  tags: string[];
  status: string;
  stages: StageProgress;
  qcSheetUrl: string | null;
  variants: VariantDto[];
  createdAt: number;
  updatedAt: number;
}

export interface StyleDto {
  id: string;
  name: string;
  vibe: string;
  engine: "hyperframes" | "remotion";
  footageToMotionRatio: string;
  recommendedChannels: string[];
  recommendedNiches: string[];
  defaultBgmMood: string;
  defaultSfxMode: string;
  supportsStickerAsset: boolean;
  isCustom: boolean;
  sampleStatus: "ready" | "missing";
  sampleVideoUrl: string | null;
  samplePosterUrl: string | null;
  refGridUrl?: string | null;
  sampleDurationSec: number | null;
  recipe?: {
    palette?: { bg: string; surface: string; text: string; accent: string };
  };
}

export interface VoiceDto {
  id: string;
  name: string;
  language: string;
  engine: string;
  isMimvox: boolean;
  commercialSafe: boolean;
}

export interface LogRow {
  seq: number;
  job_id: string | null;
  project_id: string | null;
  level: string;
  message: string;
  created_at: number;
}

export interface DoctorReport {
  ok: boolean;
  nodeVersion: string;
  ffmpeg: boolean;
  ffprobe: boolean;
  studioUrl: string;
  lanEnabled?: boolean;
  lanUrls?: string[];
  activeJobs: number;
  hyperframes: { installed: boolean; version: string | null; source: string | null; styles: string[] };
  concat: { installed: boolean; path: string | null; mode: string };
  voiceStudio: { running: boolean; url: string; voiceCount: number };
  remotion: { bundleKey: string; builtinStylesCount: number; customStylesCount: number; customStyleIds: string[] };
  stats: StudioStats;
}

export interface StudioStats {
  totalProjects: number;
  renderingCount: number;
  completedCount: number;
  failedCount: number;
  successRate: number;
  avgRenderSeconds: number;
}

export interface McpConfigsDto {
  studioUrl: string;
  httpMcpUrl: string;
  stdioScript: string;
  claudeDesktopJson: string;
  claudeCodeCmd: string;
  geminiAntigravityJson: string;
  chatgptSetup: { tunnelCommand: string; mcpPath: string; authHeader: string };
}

export interface ApiTokenDto {
  id: string;
  label: string;
  scopes: string[];
  lastUsedAt: number | null;
  createdAt: number;
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  getDoctor: () => reqJson<DoctorReport>("/api/v1/doctor"),
  getProjects: (params?: { status?: string; q?: string; client?: string }) => {
    const sp = new URLSearchParams();
    if (params?.status && params.status !== "all") sp.set("status", params.status);
    if (params?.q) sp.set("q", params.q);
    if (params?.client && params.client !== "all") sp.set("client", params.client);
    return reqJson<{ projects: ProjectDto[]; stats: StudioStats }>(`/api/v1/projects?${sp.toString()}`);
  },
  createProject: (body: FormData | Record<string, unknown>) =>
    body instanceof FormData
      ? reqJson<{ projectId: string; jobId: string }>("/api/v1/projects", { method: "POST", body })
      : reqJson<{ projectId: string; jobId: string }>("/api/v1/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  deleteProject: (id: string) => reqJson<{ ok: boolean }>(`/api/v1/projects/${id}`, { method: "DELETE" }),
  setVariantApproval: (id: string, approved: boolean, note?: string) =>
    reqJson<VariantDto>(`/api/v1/variants/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved, note }),
    }),
  previewVoiceSwap: (id: string, body: { mode?: string; script?: string; language?: string }) =>
    reqJson<{
      recommendedTier: "fast_remux" | "smart_resync";
      reason: string;
      hasVisualMaster: boolean;
      scriptChanged: boolean;
      estSeconds: number;
      tonalThreshold: number;
    }>(`/api/v1/variants/${id}/voice-swap/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  swapVoice: (id: string, body: FormData | Record<string, unknown>) =>
    body instanceof FormData
      ? reqJson<{ jobId: string; lane: string }>(`/api/v1/variants/${id}/voice-swap`, { method: "POST", body })
      : reqJson<{ jobId: string; lane: string }>(`/api/v1/variants/${id}/voice-swap`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  openInConcat: (id: string) => reqJson<{ ok: boolean }>(`/api/v1/variants/${id}/open-concat`, { method: "POST" }),
  getStyles: () => reqJson<{ styles: StyleDto[] }>("/api/v1/styles"),
  reverseStyle: (form: FormData) => reqJson<Record<string, unknown>>("/api/v1/styles/reverse", { method: "POST", body: form }),
  deleteStyle: (id: string) => reqJson<{ ok: boolean }>(`/api/v1/styles/${id}`, { method: "DELETE" }),
  generateSamples: (body: { sourcePath: string; voiceFile?: string; styleIds?: string[]; product?: string }) =>
    reqJson<{ jobId: string; styles: string[] }>("/api/v1/styles/generate-samples", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getVoices: () => reqJson<{ online: boolean; url: string; error?: string; canAutoStart?: boolean; voices: VoiceDto[] }>("/api/v1/voices"),
  startVoiceStudio: () =>
    reqJson<{ ok: boolean; online: boolean; voiceCount?: number; message?: string }>("/api/v1/voices/start", { method: "POST" }),
  previewVoice: (body: { voice: string; language?: string; speed?: number; text?: string }) =>
    reqJson<{ ok: boolean; audioUrl: string; cached?: boolean; elapsedMs?: number }>("/api/v1/voices/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getLogs: () => reqJson<{ logs: LogRow[] }>("/api/v1/logs"),
  clearLogs: () => reqJson<{ ok: boolean }>("/api/v1/logs", { method: "DELETE" }),
  getMcpConfigs: () => reqJson<McpConfigsDto>("/api/v1/mcp/configs"),
  getTokens: () => reqJson<{ tokens: ApiTokenDto[] }>("/api/v1/tokens"),
  createToken: (label: string) =>
    reqJson<ApiTokenDto & { token: string }>("/api/v1/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    }),
  revokeToken: (id: string) => reqJson<{ ok: boolean }>(`/api/v1/tokens/${id}`, { method: "DELETE" }),
};
