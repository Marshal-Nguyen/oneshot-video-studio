import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { checkVoiceStudioHealth, isMimvoxVoice, resolveVoiceover } from "../clients/voice-client.js";
import { evaluateVoiceSwapTier } from "../core/voice-swap.js";
import { buildStylesList, createStudioMcpServer, formatVariantDto } from "../mcp/tools.js";
import { CUSTOM_STYLES_DIR, getDoctorReport, PACKAGE_ROOT, reverseReferenceStyle } from "../runner.js";
import { deleteCustomStyleRecipe } from "../styles/presets.js";
import type { StudioEvent, StudioQueue } from "./queue.js";
import {
  STUDIO_HOME,
  STUDIO_SAMPLES_DIR,
  STUDIO_UPLOADS_DIR,
  type ClientTag,
  type StudioStore,
} from "./store.js";
import { findVoiceStudioLauncher, hasVoiceStudioVenv, voiceSupervisor } from "./voice-supervisor.js";

const UI_DIST_DIR = path.join(PACKAGE_ROOT, "dist-ui");
const VOICE_PREVIEW_DIR = path.join(STUDIO_HOME, "cache", "voice-previews");

function mimeForFile(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".zip") return "application/zip";
  if (ext === ".js" || ext === ".mjs") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".json") return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function serveRangeFile(c: Context, filePath: string, downloadName?: string): Response {
  if (!fs.existsSync(filePath)) {
    return c.json({ error: "File not found" }, 404);
  }
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const contentType = mimeForFile(filePath);
  const range = c.req.header("range");
  const baseHeaders: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=60",
  };
  if (downloadName) {
    baseHeaders["Content-Disposition"] = `attachment; filename="${downloadName.replace(/"/g, "")}"`;
  }

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
    if (start > end || start >= total) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    }
    const stream = fs.createReadStream(filePath, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }

  const stream = fs.createReadStream(filePath);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(total),
    },
  });
}

async function createZipFromDir(dirPath: string, zipOutPath: string): Promise<string> {
  if (fs.existsSync(zipOutPath)) {
    const dirMtime = fs.statSync(dirPath).mtimeMs;
    const zipMtime = fs.statSync(zipOutPath).mtimeMs;
    if (zipMtime >= dirMtime) return zipOutPath;
  }
  const tmpZip = `${zipOutPath}.tmp-${process.pid}.zip`;
  await new Promise<void>((resolve, reject) => {
    const child = spawn("zip", ["-rq", tmpZip, path.basename(dirPath)], {
      cwd: path.dirname(dirPath),
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && fs.existsSync(tmpZip)) resolve();
      else reject(new Error(`zip failed (${code}): ${stderr}`));
    });
  });
  fs.renameSync(tmpZip, zipOutPath);
  return zipOutPath;
}

function detectClientTag(headerVal: string | undefined): ClientTag {
  const h = (headerVal ?? "").toLowerCase();
  if (h.includes("chatgpt") || h.includes("openai")) return "chatgpt";
  if (h.includes("gemini") || h.includes("antigravity")) return "gemini";
  if (h.includes("claude")) return "claude";
  if (h.includes("cli")) return "cli";
  return "claude";
}

function extractHostName(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (!h) return "";
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end > 0 ? h.slice(1, end) : h;
  }
  return h.split(":")[0] ?? "";
}

function isLoopbackHost(hostHeader: string): boolean {
  const name = extractHostName(hostHeader);
  return !name || name === "127.0.0.1" || name === "localhost" || name === "::1";
}

function isPrivateLanHost(hostHeader: string): boolean {
  const name = extractHostName(hostHeader);
  if (!name) return false;
  if (name.endsWith(".local")) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(name)) return true;
  const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

export function getLanIPv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const out: string[] = [];
  for (const list of Object.values(nets)) {
    for (const addr of list ?? []) {
      if (addr.family === "IPv4" && !addr.internal && isPrivateLanHost(addr.address)) {
        if (!out.includes(addr.address)) out.push(addr.address);
      }
    }
  }
  return out;
}

function hasProxyHeaders(c: Context): boolean {
  return Boolean(c.req.header("x-forwarded-for") || c.req.header("cf-connecting-ip") || c.req.header("forwarded"));
}

function isDirectLanRequest(c: Context): boolean {
  if (hasProxyHeaders(c)) return false;
  const host = c.req.header("host") ?? "";
  return isPrivateLanHost(host);
}

function isRemoteRequest(c: Context): boolean {
  if (hasProxyHeaders(c)) return true;
  const host = c.req.header("host") ?? "";
  return !isLoopbackHost(host);
}

export function createStudioApp(opts: {
  store: StudioStore;
  queue: StudioQueue;
  port: number;
  localToken: string;
  allowLan?: boolean;
}): Hono {
  const { store, queue, port, localToken, allowLan = false } = opts;
  const defaultBaseUrl = `http://127.0.0.1:${port}`;
  const app = new Hono();

  const getOrigin = (c: Context): string => {
    const host = c.req.header("host")?.trim();
    if (!host) return defaultBaseUrl;
    const protoHeader = (c.req.header("x-forwarded-proto") ?? "").split(",")[0]?.trim().toLowerCase();
    const isHttps = protoHeader === "https" || (!isLoopbackHost(host) && !isPrivateLanHost(host) && hasProxyHeaders(c));
    return `${isHttps ? "https" : "http"}://${host}`;
  };

  // ── Security / Auth Guard for Remote or Tunneled Requests ──
  const verifyAuth = (c: Context): { ok: boolean; isRemote: boolean; isLan: boolean } => {
    const remote = isRemoteRequest(c);
    if (!remote) return { ok: true, isRemote: false, isLan: false };
    const lan = isDirectLanRequest(c);
    if (allowLan && lan) return { ok: true, isRemote: false, isLan: true };
    const auth = c.req.header("authorization") ?? "";
    const raw = auth.startsWith("Bearer ") ? auth.slice(7).trim() : (c.req.query("token") ?? "").trim();
    if (!raw) return { ok: false, isRemote: true, isLan: lan };
    if (raw === localToken || (process.env.STUDIO_AUTH_TOKEN && raw === process.env.STUDIO_AUTH_TOKEN)) {
      return { ok: true, isRemote: true, isLan: lan };
    }
    const verified = store.verifyApiToken(raw);
    return { ok: Boolean(verified), isRemote: true, isLan: lan };
  };

  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/v1/health") return next();
    const { ok } = verifyAuth(c);
    if (!ok) return c.json({ error: "Unauthorized — remote access requires a valid Bearer token" }, 401);
    return next();
  });

  // ── Streamable HTTP MCP Endpoint (/mcp) — Claude Code, Antigravity/Gemini, ChatGPT, and stdio relay ──
  app.all("/mcp", async (c) => {
    if (c.req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, X-Studio-Client",
        },
      });
    }
    if (c.req.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (c.req.method === "GET") {
      const accept = c.req.header("accept") ?? "";
      if (accept.includes("text/event-stream")) {
        return new Response("Method Not Allowed — use POST /mcp for Streamable HTTP requests", {
          status: 405,
          headers: { Allow: "POST, DELETE, OPTIONS" },
        });
      }
      return c.json({
        name: "oneshot-video-studio",
        version: "4.0.0",
        transport: "streamable-http",
        endpoint: "/mcp",
        studioUrl: getOrigin(c),
        lanEnabled: allowLan,
      });
    }

    const { ok, isRemote } = verifyAuth(c);
    if (!ok) return c.json({ error: "Unauthorized MCP request — provide Authorization: Bearer <token>" }, 401);

    const clientTag = detectClientTag(c.req.header("x-studio-client") ?? c.req.header("user-agent"));
    const reqOrigin = getOrigin(c);

    const mcpServer = createStudioMcpServer({
      store,
      queue,
      baseUrl: reqOrigin,
      clientTag,
      isRemote,
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await mcpServer.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      await transport.close().catch(() => {});
      await mcpServer.close().catch(() => {});
    }
  });

  // ── System / Health / Doctor / Stats ──
  app.get("/api/v1/health", (c) =>
    c.json({
      ok: true,
      version: "4.0.0",
      port,
      lanEnabled: allowLan,
      lanUrls: allowLan ? getLanIPv4Addresses().map((ip) => `http://${ip}:${port}`) : [],
      activeJobs: queue.getActiveCount(),
      uptimeSec: Math.round(process.uptime()),
    })
  );

  app.get("/api/v1/doctor", async (c) => {
    const report = await getDoctorReport();
    const lanUrls = allowLan ? getLanIPv4Addresses().map((ip) => `http://${ip}:${port}`) : [];
    return c.json({
      ...report,
      studioUrl: getOrigin(c),
      lanEnabled: allowLan,
      lanUrls,
      activeJobs: queue.getActiveCount(),
      stats: store.getStats(),
    });
  });

  app.get("/api/v1/stats", (c) => c.json(store.getStats()));

  // ── Real-Time SSE Event Stream (/api/v1/events) ──
  app.get("/api/v1/events", (c) => {
    const lastId = Number(c.req.header("last-event-id") ?? c.req.query("after") ?? 0);
    return streamSSE(c, async (stream) => {
      // Catch up missed logs if reconnecting
      const missed = store.listLogs(60, lastId);
      for (const row of missed) {
        await stream.writeSSE({ id: String(row.seq), event: "log", data: JSON.stringify(row) });
      }
      await stream.writeSSE({ event: "connected", data: JSON.stringify({ ok: true, ts: Date.now() }) });

      const onEvent = (ev: StudioEvent) => {
        const id = ev.type === "log" ? String((ev.data as { seq?: number })?.seq ?? ev.ts) : String(ev.ts);
        stream.writeSSE({ id, event: ev.type, data: JSON.stringify(ev.data) }).catch(() => {});
      };
      queue.bus.on("event", onEvent);

      const keepAlive = setInterval(() => {
        stream.writeSSE({ event: "ping", data: String(Date.now()) }).catch(() => {});
      }, 20_000);

      await new Promise<void>((resolve) => {
        c.req.raw.signal.addEventListener("abort", () => resolve());
      });
      clearInterval(keepAlive);
      queue.bus.off("event", onEvent);
    });
  });

  app.get("/api/v1/logs", (c) => c.json({ logs: store.listLogs(Number(c.req.query("limit") ?? 100)) }));
  app.delete("/api/v1/logs", (c) => {
    store.clearLogs();
    return c.json({ ok: true });
  });

  // ── Style Library & /reverse-style ──
  app.get("/api/v1/styles", (c) => {
    const styles = buildStylesList(
      { store, queue, baseUrl: getOrigin(c) },
      {
        engine: c.req.query("engine") || undefined,
        channel: c.req.query("channel") || undefined,
        niche: c.req.query("niche") || undefined,
      }
    );
    return c.json({ styles });
  });

  app.post("/api/v1/styles/reverse", async (c) => {
    try {
      let refPath = "";
      let styleName = "";
      let save = true;
      const ct = c.req.header("content-type") ?? "";
      if (ct.includes("multipart/form-data")) {
        const form = await c.req.formData();
        const file = form.get("file");
        styleName = String(form.get("styleName") ?? form.get("name") ?? "viral-style");
        save = String(form.get("save") ?? "true") !== "false";
        if (file && typeof file !== "string") {
          const ext = path.extname(file.name) || ".mp4";
          refPath = path.join(STUDIO_UPLOADS_DIR, `ref-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`);
          fs.writeFileSync(refPath, Buffer.from(await file.arrayBuffer()));
        } else {
          refPath = String(form.get("refPath") ?? "");
        }
      } else {
        const body = (await c.req.json()) as { refPath?: string; styleName?: string; save?: boolean };
        refPath = body.refPath ?? "";
        styleName = body.styleName ?? "viral-style";
        save = body.save !== false;
      }
      if (!refPath || !fs.existsSync(refPath)) return c.json({ error: "Không tìm thấy video tham chiếu" }, 400);
      const cleanId = styleName.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "custom-style";
      const outDir = path.join(STUDIO_SAMPLES_DIR, cleanId);
      fs.mkdirSync(outDir, { recursive: true });
      const analysis = await reverseReferenceStyle({ refPath, styleName: cleanId, outDir, save });
      const row = store.upsertStyleSample({
        styleId: cleanId,
        referenceVideoPath: refPath,
        refGridPath: (analysis.refGridPath as string) ?? null,
        status: "ready",
        durationSec: Number(analysis.durationSeconds ?? 0),
      });
      queue.emit("style_updated", row);
      queue.log(`Reverse-engineered style '${cleanId}' (${analysis.pacing} pacing)`, { level: "success" });
      return c.json({
        ...analysis,
        refGridUrl: row.ref_grid_path ? `${getOrigin(c)}/media/styles/${cleanId}/ref_grid.jpg` : null,
      });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  app.post("/api/v1/styles/generate-samples", async (c) => {
    try {
      const body = (await c.req.json()) as { sourcePath: string; voiceFile?: string; script?: string; product?: string; styleIds?: string[] };
      if (!body.sourcePath || !fs.existsSync(body.sourcePath)) {
        return c.json({ error: "Cần truyền sourcePath hợp lệ để tự sinh bộ video mẫu" }, 400);
      }
      const queued = queue.enqueueStyleSamples({
        sourcePath: body.sourcePath,
        voiceFile: body.voiceFile ?? null,
        script: body.script,
        product: body.product,
        styleIds: body.styleIds,
        clientTag: "ui",
      });
      return c.json(queued, 202);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete("/api/v1/styles/:id", (c) => {
    const id = c.req.param("id");
    const deleted = deleteCustomStyleRecipe(CUSTOM_STYLES_DIR, id);
    if (!deleted) return c.json({ error: "Không tìm thấy custom style này (không thể xoá style mặc định)" }, 404);
    queue.emit("style_updated", { styleId: id, deleted: true });
    return c.json({ ok: true, id });
  });

  // ── Voice Studio Inventory, 1-Click Auto-Start & Live Audition Preview ──
  app.get("/api/v1/voices", async (c) => {
    const health = await checkVoiceStudioHealth();
    const voices = health.voices.map((v) => {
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
    return c.json({
      online: health.ok,
      url: health.url,
      error: health.error,
      canAutoStart: Boolean(findVoiceStudioLauncher() && hasVoiceStudioVenv()),
      voices,
    });
  });

  app.post("/api/v1/voices/start", async (c) => {
    const res = await voiceSupervisor.ensureStarted({
      detached: true,
      waitMs: 18_000,
      onLog: (msg, level) => queue.log(msg, { level }),
    });
    if (!res.ok) return c.json({ error: res.message ?? "Không thể khởi động Voice Studio." }, 404);
    return c.json(res, res.online ? 200 : 202);
  });

  // In-flight single-flight deduplication so double clicks never choke Mimvox GPU
  const voicePreviewInFlight = new Map<string, Promise<void>>();

  app.post("/api/v1/voices/preview", async (c) => {
    const t0 = Date.now();
    try {
      const body = (await c.req.json()) as { voice: string; language?: string; speed?: number; text?: string };
      if (!body.voice) return c.json({ error: "Thiếu voice ID" }, 400);
      const lang = (body.language ?? "vi").toLowerCase();
      const text =
        body.text?.trim() ||
        (lang.startsWith("vi")
          ? "Xin chào, đây là giọng đọc thử cho video review."
          : lang.startsWith("ja")
            ? "こんにちは、商品レビュー用の音声サンプルです。"
            : lang.startsWith("zh")
              ? "你好，这是产品评测视频的配音试听。"
              : "Hello, this is a quick voice audition for your product video.");
      const speed = Math.max(0.75, Math.min(1.5, Number(body.speed ?? 1.0) || 1.0));
      const key = crypto.createHash("sha256").update(JSON.stringify({ voice: body.voice, lang, speed, text })).digest("hex").slice(0, 14);
      fs.mkdirSync(VOICE_PREVIEW_DIR, { recursive: true });
      const fileName = `preview-${key}.wav`;
      const outPath = path.join(VOICE_PREVIEW_DIR, fileName);
      let cached = fs.existsSync(outPath) && fs.statSync(outPath).size > 256;

      if (!cached) {
        let task = voicePreviewInFlight.get(key);
        if (!task) {
          task = (async () => {
            // Fast-path direct TTS synthesis — skip Whisper STT alignment (+5-22s saved!) & skip FFmpeg re-encode!
            const voiceUrl = (process.env.VOICEBOX_URL ?? "http://127.0.0.1:17493").replace(/\/+$/, "");
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (process.env.VOICEBOX_API_KEY) headers.Authorization = `Bearer ${process.env.VOICEBOX_API_KEY}`;
            const model = body.voice.startsWith("kokoro:")
              ? "kokoro"
              : body.voice.startsWith("qwen_custom_voice:")
                ? "qwen_custom_voice"
                : "mimvox";
            const res = await fetch(`${voiceUrl}/v1/audio/speech`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                model,
                voice: body.voice,
                input: text,
                speed,
                response_format: "wav",
              }),
              signal: AbortSignal.timeout(90_000),
            });
            if (!res.ok) {
              const errTxt = await res.text().catch(() => "");
              throw new Error(`Voice Studio lỗi (${res.status}): ${errTxt.slice(0, 180)}`);
            }
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length < 256) throw new Error("Voice Studio trả về audio rỗng.");
            const tmpPath = `${outPath}.tmp-${process.pid}`;
            fs.writeFileSync(tmpPath, buf);
            fs.renameSync(tmpPath, outPath);
          })().finally(() => {
            voicePreviewInFlight.delete(key);
          });
          voicePreviewInFlight.set(key, task);
        }
        await task;
      }

      return c.json({
        ok: true,
        cached,
        elapsedMs: Date.now() - t0,
        audioUrl: `${getOrigin(c)}/media/voice-previews/${fileName}`,
      });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  // ── Projects & Variants ──
  app.get("/api/v1/projects", (c) => {
    const origin = getOrigin(c);
    const rows = store.listProjects({
      status: c.req.query("status") || "all",
      clientTag: c.req.query("client") || "all",
      q: c.req.query("q") || "",
      limit: Number(c.req.query("limit") ?? 50),
    });
    const projects = rows.map((p) => {
      const variants = store.listVariants(p.id).map((v) => formatVariantDto(v, origin));
      return {
        id: p.id,
        name: p.name,
        product: p.product,
        sourcePath: p.source_path,
        clientTag: p.client_tag,
        tags: JSON.parse(p.tags_json || "[]") as string[],
        status: p.status,
        stages: JSON.parse(p.stages_json || '{"voice":0,"visual":0,"mix":0,"qc":0}'),
        qcSheetUrl: p.qc_sheet_path && fs.existsSync(p.qc_sheet_path) ? `${origin}/media/projects/${p.id}/qc_sheet.png` : null,
        variants,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      };
    });
    return c.json({ projects, stats: store.getStats() });
  });

  app.post("/api/v1/projects", async (c) => {
    try {
      let sourcePath = "";
      let voiceFile: string | null = null;
      let product = "Featured Product";
      let projectName = "";
      let styles: string[] = ["creator-reel-editorial"];
      let script = "";
      let voiceId: string | null = null;
      let language = "vi";
      let commercialUse = false;
      let engine: "auto" | "concat" | "ffmpeg" = "auto";
      let cutout = false;

      const ct = c.req.header("content-type") ?? "";
      if (ct.includes("multipart/form-data")) {
        const form = await c.req.formData();
        const vf = form.get("sourceFile");
        if (vf && typeof vf !== "string") {
          const ext = path.extname(vf.name) || ".mp4";
          sourcePath = path.join(STUDIO_UPLOADS_DIR, `src-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`);
          fs.writeFileSync(sourcePath, Buffer.from(await vf.arrayBuffer()));
        } else {
          sourcePath = String(form.get("sourcePath") ?? "");
        }
        const af = form.get("voiceFileUpload");
        if (af && typeof af !== "string") {
          const ext = path.extname(af.name) || ".wav";
          voiceFile = path.join(STUDIO_UPLOADS_DIR, `vo-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`);
          fs.writeFileSync(voiceFile, Buffer.from(await af.arrayBuffer()));
        } else if (form.get("voiceFile")) {
          voiceFile = String(form.get("voiceFile"));
        }
        product = String(form.get("product") ?? product);
        projectName = String(form.get("projectName") ?? "");
        const stRaw = String(form.get("styles") ?? "creator-reel-editorial");
        styles = stRaw.split(",").map((s) => s.trim()).filter(Boolean);
        script = String(form.get("script") ?? "");
        voiceId = form.get("voiceId") ? String(form.get("voiceId")) : null;
        language = String(form.get("language") ?? "vi");
        commercialUse = String(form.get("commercialUse") ?? "false") === "true";
        cutout = String(form.get("cutout") ?? "false") === "true";
      } else {
        const body = (await c.req.json()) as Record<string, unknown>;
        sourcePath = String(body.sourcePath ?? "");
        voiceFile = body.voiceFile ? String(body.voiceFile) : null;
        product = String(body.product ?? product);
        projectName = String(body.projectName ?? "");
        styles = Array.isArray(body.styles) ? body.styles.map(String) : ["creator-reel-editorial"];
        script = String(body.script ?? "");
        voiceId = body.voiceId ? String(body.voiceId) : null;
        language = String(body.language ?? "vi");
        commercialUse = body.commercialUse === true;
        engine = (body.engine as "auto" | "concat" | "ffmpeg") ?? "auto";
        cutout = body.cutout === true;
      }

      if (!sourcePath || !fs.existsSync(sourcePath)) {
        return c.json({ error: "Cần tải lên hoặc nhập đường dẫn video one-shot hợp lệ" }, 400);
      }

      const queued = queue.enqueueBatch({
        projectName: projectName || undefined,
        product,
        sourcePath,
        styles,
        voiceFile,
        voiceId,
        voiceScript: script || null,
        language,
        commercialUse,
        engine,
        cutout,
        clientTag: "ui",
      });
      return c.json(queued, 202);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/v1/projects/:id", (c) => {
    const origin = getOrigin(c);
    const p = store.getProject(c.req.param("id"));
    if (!p) return c.json({ error: "Project not found" }, 404);
    const variants = store.listVariants(p.id).map((v) => formatVariantDto(v, origin));
    return c.json({
      project: {
        id: p.id,
        name: p.name,
        product: p.product,
        sourcePath: p.source_path,
        clientTag: p.client_tag,
        tags: JSON.parse(p.tags_json || "[]"),
        status: p.status,
        stages: JSON.parse(p.stages_json || "{}"),
        qcSheetUrl: p.qc_sheet_path && fs.existsSync(p.qc_sheet_path) ? `${origin}/media/projects/${p.id}/qc_sheet.png` : null,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      },
      variants,
    });
  });

  app.delete("/api/v1/projects/:id", (c) => {
    const ok = store.deleteProject(c.req.param("id"));
    return ok ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  });

  app.patch("/api/v1/variants/:id", async (c) => {
    const body = (await c.req.json()) as { approved?: boolean; note?: string };
    const updated = store.setVariantApproval(c.req.param("id"), Boolean(body.approved), body.note);
    if (!updated) return c.json({ error: "Variant not found" }, 404);
    queue.emit("variant_updated", updated);
    return c.json(formatVariantDto(updated, getOrigin(c)));
  });

  // ── 2-Tier Voice Swap Endpoints ──
  app.post("/api/v1/variants/:id/voice-swap/preview", async (c) => {
    const v = store.getVariant(c.req.param("id"));
    if (!v) return c.json({ error: "Variant not found" }, 404);
    const body = (await c.req.json()) as { mode?: "auto" | "fast_remux" | "smart_resync"; script?: string; language?: string; estimatedNewDurationSec?: number };
    const preview = evaluateVoiceSwapTier({
      hasVisualMaster: Boolean(v.visual_master_path && fs.existsSync(v.visual_master_path)),
      oldScript: v.script_text,
      newScript: body.script ?? null,
      oldDurationSec: v.duration_sec,
      newDurationSec: body.estimatedNewDurationSec ?? null,
      language: body.language ?? "vi",
      requestedMode: body.mode ?? "auto",
    });
    return c.json(preview);
  });

  app.post("/api/v1/variants/:id/voice-swap", async (c) => {
    try {
      const v = store.getVariant(c.req.param("id"));
      if (!v) return c.json({ error: "Variant not found" }, 404);

      let mode: "auto" | "fast_remux" | "smart_resync" = "auto";
      let voice: string | undefined;
      let voiceFile: string | undefined;
      let language = "vi";
      let speed = 1.0;
      let script: string | undefined;
      let commercialUse = false;

      const ct = c.req.header("content-type") ?? "";
      if (ct.includes("multipart/form-data")) {
        const form = await c.req.formData();
        mode = (String(form.get("mode") ?? "auto") as typeof mode) || "auto";
        voice = form.get("voice") ? String(form.get("voice")) : undefined;
        language = String(form.get("language") ?? "vi");
        speed = Number(form.get("speed") ?? 1.0) || 1.0;
        script = form.get("script") ? String(form.get("script")) : undefined;
        commercialUse = String(form.get("commercialUse") ?? "false") === "true";
        const file = form.get("voiceFileUpload");
        if (file && typeof file !== "string") {
          const ext = path.extname(file.name) || ".wav";
          voiceFile = path.join(STUDIO_UPLOADS_DIR, `swap-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`);
          fs.writeFileSync(voiceFile, Buffer.from(await file.arrayBuffer()));
        }
      } else {
        const body = (await c.req.json()) as Record<string, unknown>;
        mode = (body.mode as typeof mode) ?? "auto";
        voice = body.voice ? String(body.voice) : undefined;
        voiceFile = body.voiceFile ? String(body.voiceFile) : undefined;
        language = String(body.language ?? "vi");
        speed = Number(body.speed ?? 1.0) || 1.0;
        script = body.script ? String(body.script) : undefined;
        commercialUse = body.commercialUse === true;
      }

      const queued = queue.enqueueVoiceSwap({
        projectId: v.project_id,
        variantId: v.id,
        mode,
        voice,
        voiceFile,
        language,
        speed,
        script,
        commercialUse,
        clientTag: "ui",
      });
      return c.json(queued, 202);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/variants/:id/open-concat", (c) => {
    if (isRemoteRequest(c)) return c.json({ error: "Loopback only" }, 403);
    const v = store.getVariant(c.req.param("id"));
    if (!v?.concat_project_path || !fs.existsSync(v.concat_project_path)) {
      return c.json({ error: "Biến thể này chưa có concat-project/" }, 404);
    }
    spawn("open", ["-a", "Concat", v.concat_project_path], { detached: true, stdio: "ignore" }).unref();
    return c.json({ ok: true });
  });

  // ── Jobs ──
  app.get("/api/v1/jobs", (c) => c.json({ jobs: store.listJobs(40) }));
  app.get("/api/v1/jobs/:id", (c) => {
    const j = store.getJob(c.req.param("id"));
    return j ? c.json(j) : c.json({ error: "Job not found" }, 404);
  });
  app.post("/api/v1/jobs/:id/cancel", (c) => c.json({ ok: queue.cancelJob(c.req.param("id")) }));

  // ── API Tokens (for Remote / ChatGPT MCP) ──
  app.get("/api/v1/tokens", (c) => c.json({ tokens: store.listApiTokens() }));
  app.post("/api/v1/tokens", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { label?: string };
    const created = store.createApiToken(body.label?.trim() || "ChatGPT Remote Connector");
    return c.json(created, 201);
  });
  app.delete("/api/v1/tokens/:id", (c) => c.json({ ok: store.revokeApiToken(c.req.param("id")) }));

  // ── MCP 1-Click Setup Config Generator (Claude / Gemini / ChatGPT) ──
  app.get("/api/v1/mcp/configs", (c) => {
    const origin = getOrigin(c);
    const stdioScript = path.join(PACKAGE_ROOT, "dist/mcp/stdio.js");
    const lanUrls = allowLan ? getLanIPv4Addresses().map((ip) => `http://${ip}:${port}`) : [];
    return c.json({
      studioUrl: origin,
      httpMcpUrl: `${origin}/mcp`,
      lanEnabled: allowLan,
      lanUrls,
      stdioScript,
      claudeDesktopJson: JSON.stringify(
        {
          mcpServers: {
            "oneshot-video-studio": {
              command: "node",
              args: [stdioScript, "--client", "claude"],
            },
          },
        },
        null,
        2
      ),
      claudeCodeCmd: `claude mcp add --transport http oneshot-video-studio ${origin}/mcp`,
      geminiAntigravityJson: JSON.stringify(
        {
          mcpServers: {
            "oneshot-video-studio": {
              command: "node",
              args: [stdioScript, "--client", "gemini"],
            },
          },
        },
        null,
        2
      ),
      chatgptSetup: {
        tunnelCommand: `cloudflared tunnel --url ${defaultBaseUrl}`,
        mcpPath: "/mcp",
        authHeader: "Authorization: Bearer <your-generated-token>",
      },
    });
  });

  // ── Safe Range-Capable Media Endpoints (/media/*) ──
  app.get("/media/variants/:id/:file", async (c) => {
    const v = store.getVariant(c.req.param("id"));
    if (!v) return c.json({ error: "Variant not found" }, 404);
    const file = c.req.param("file");
    const dl = c.req.query("download") === "1";

    if (file === "final-full.mp4" && v.final_full_path) {
      return serveRangeFile(c, v.final_full_path, dl ? `${v.variant_key}-full.mp4` : undefined);
    }
    if (file === "final-clean.mp4" && v.final_clean_path) {
      return serveRangeFile(c, v.final_clean_path, dl ? `${v.variant_key}-clean.mp4` : undefined);
    }
    if (file === "cover.png" && v.cover_path) {
      return serveRangeFile(c, v.cover_path);
    }
    if (file === "voiceover.wav" && v.voiceover_path) {
      return serveRangeFile(c, v.voiceover_path, dl ? `${v.variant_key}-voiceover.wav` : undefined);
    }
    if (file === "concat-project.zip" && v.concat_project_path && fs.existsSync(v.concat_project_path)) {
      const zipPath = path.join(path.dirname(v.concat_project_path), "concat-project.zip");
      await createZipFromDir(v.concat_project_path, zipPath);
      return serveRangeFile(c, zipPath, `${v.variant_key}-concat-project.zip`);
    }
    return c.json({ error: "Artifact not found" }, 404);
  });

  app.get("/media/projects/:id/:file", (c) => {
    const p = store.getProject(c.req.param("id"));
    if (!p) return c.json({ error: "Project not found" }, 404);
    const file = c.req.param("file");
    if (file === "qc_sheet.png" && p.qc_sheet_path) return serveRangeFile(c, p.qc_sheet_path);
    if (file === "contact_sheet.jpg" && p.contact_sheet_path) return serveRangeFile(c, p.contact_sheet_path);
    return c.json({ error: "Not found" }, 404);
  });

  app.get("/media/styles/:styleId/:file", (c) => {
    const s = store.getStyleSample(c.req.param("styleId"));
    if (!s) return c.json({ error: "Style sample not found" }, 404);
    const file = c.req.param("file");
    if (file === "sample.mp4" && s.sample_video_path) return serveRangeFile(c, s.sample_video_path);
    if (file === "poster.png" && s.poster_path) return serveRangeFile(c, s.poster_path);
    if (file === "ref_grid.jpg" && s.ref_grid_path) return serveRangeFile(c, s.ref_grid_path);
    return c.json({ error: "Not found" }, 404);
  });

  app.get("/media/voice-previews/:file", (c) => {
    const safe = path.basename(c.req.param("file"));
    return serveRangeFile(c, path.join(VOICE_PREVIEW_DIR, safe));
  });

  // ── Static Studio Web UI (dist-ui/) + SPA Fallback ──
  app.get("*", (c) => {
    const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
    const candidate = path.resolve(UI_DIST_DIR, `.${reqPath}`);
    if (candidate.startsWith(UI_DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return serveRangeFile(c, candidate);
    }
    const indexHtml = path.join(UI_DIST_DIR, "index.html");
    if (fs.existsSync(indexHtml)) {
      return serveRangeFile(c, indexHtml);
    }
    return c.html(
      `<!doctype html><html><body style="font-family:system-ui;padding:40px"><h2>One-Shot Video Studio v4.0</h2><p>UI bundle chưa build. Chạy <code>npm run build:ui</code> rồi tải lại trang.</p><p>MCP endpoint sẵn sàng tại <code>${getOrigin(c)}/mcp</code></p></body></html>`
    );
  });

  return app;
}
