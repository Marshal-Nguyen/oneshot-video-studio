import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { OverlayTrackProps } from "./compositions/OverlayTrack.js";
import type { StyledCaptionCue, StyledReelCopy, StyledReelProps, StyledShot } from "./compositions/StyledReel.js";
import type { CustomStyleRecipe, StylePresetId } from "./styles/presets.js";

const SERVICE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(SERVICE_ROOT, "dist");
const ENTRY_POINT = path.join(DIST_DIR, "remotion-entry.js");

let cachedServeUrl: string | null = null;
let cachedBundleKey: string | null = null;
let inflightBundle: Promise<string> | null = null;

function collectJsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) out.push(full);
  }
  return out.sort();
}

export function computeBundleKey(): string {
  const hash = crypto.createHash("sha256");
  const remotionFiles = [
    path.join(DIST_DIR, "remotion-entry.js"),
    path.join(DIST_DIR, "render.js"),
    ...collectJsFiles(path.join(DIST_DIR, "compositions")),
    ...collectJsFiles(path.join(DIST_DIR, "styles")),
  ].filter((f) => fs.existsSync(f));
  for (const f of remotionFiles) {
    hash.update(path.relative(DIST_DIR, f));
    hash.update(fs.readFileSync(f));
  }
  return hash.digest("hex").slice(0, 12);
}

function pruneOldBundles(keepKey: string): void {
  const prefix = "oneshot-studio-bundle-";
  try {
    for (const name of fs.readdirSync(os.tmpdir())) {
      if (!name.startsWith(prefix) || name === `${prefix}${keepKey}` || name.includes(`.tmp-`)) continue;
      fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true });
    }
  } catch {
    // non-fatal cleanup
  }
}

export async function ensureBundle(): Promise<string> {
  const key = computeBundleKey();
  const outDir = path.join(os.tmpdir(), `oneshot-studio-bundle-${key}`);
  const marker = path.join(outDir, ".ready");
  if (cachedServeUrl && cachedBundleKey === key && fs.existsSync(marker)) {
    return cachedServeUrl;
  }
  if (fs.existsSync(marker) && fs.existsSync(path.join(outDir, "index.html"))) {
    cachedServeUrl = outDir;
    cachedBundleKey = key;
    return outDir;
  }
  if (inflightBundle) return inflightBundle;

  inflightBundle = (async () => {
    const tempDir = `${outDir}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      await bundle({
        entryPoint: ENTRY_POINT,
        outDir: tempDir,
        publicDir: path.join(SERVICE_ROOT, "public"),
        webpackOverride: (config) => config,
      });
      fs.writeFileSync(path.join(tempDir, ".ready"), key, "utf8");
      if (fs.existsSync(outDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } else {
        fs.renameSync(tempDir, outDir);
      }
      cachedServeUrl = outDir;
      cachedBundleKey = key;
      pruneOldBundles(key);
      return outDir;
    } catch (err) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      throw err;
    } finally {
      inflightBundle = null;
    }
  })();

  return inflightBundle;
}

function mimeForExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

/**
 * Ephemeral localhost-only HTTP file server supporting HTTP Range requests so Remotion's
 * `<OffthreadVideo>` and `<Img>` can read any source video & Nano Banana PNG without
 * copying media into `public/` or triggering Webpack rebundles.
 */
async function startEphemeralAssetServer(entries: Record<string, string>): Promise<{
  urls: Record<string, string>;
  close: () => Promise<void>;
}> {
  const token = crypto.randomBytes(12).toString("hex");
  const allowed = new Map<string, string>();
  for (const [key, absPath] of Object.entries(entries)) {
    allowed.set(`/${token}/${key}`, absPath);
  }

  const server = http.createServer((req, res) => {
    const reqUrl = (req.url ?? "").split("?")[0];
    const filePath = allowed.get(reqUrl);
    if (!filePath || !fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const contentType = mimeForExt(filePath);
    const range = req.headers.range;

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Accept-Ranges", "bytes");

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      if (start > end || start >= total) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": end - start + 1,
        "Content-Type": contentType,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, { "Content-Length": total, "Content-Type": contentType });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  const urls: Record<string, string> = {};
  for (const key of Object.keys(entries)) {
    urls[key] = `http://127.0.0.1:${port}/${token}/${key}`;
  }
  return {
    urls,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export type OverlayFormat = "prores-4444" | "webm-alpha" | "mp4";

export async function renderOverlay(options: {
  props: OverlayTrackProps;
  outputPath: string;
  format: OverlayFormat;
  concurrency?: number;
}): Promise<{ outputPath: string; durationSeconds: number; width: number; height: number; format: OverlayFormat; bundleKey: string }> {
  const serveUrl = await ensureBundle();
  const bundleKey = computeBundleKey();
  const inputProps = {
    ...options.props,
    opaqueBackdrop: options.format === "mp4" ? true : (options.props.opaqueBackdrop ?? false),
  } as unknown as Record<string, unknown>;

  const composition = await selectComposition({
    serveUrl,
    id: "OverlayTrack",
    inputProps,
  });

  const outDir = path.dirname(options.outputPath);
  fs.mkdirSync(outDir, { recursive: true });
  const ext = path.extname(options.outputPath) || (options.format === "prores-4444" ? ".mov" : options.format === "webm-alpha" ? ".webm" : ".mp4");
  const tempOut = path.join(outDir, `.remotion-${process.pid}-${crypto.randomBytes(4).toString("hex")}${ext}`);

  const common = {
    composition,
    serveUrl,
    inputProps,
    outputLocation: tempOut,
    concurrency: options.concurrency ?? 2,
    muted: true,
  };

  try {
    if (options.format === "prores-4444") {
      await renderMedia({
        ...common,
        codec: "prores",
        proResProfile: "4444",
        imageFormat: "png",
        pixelFormat: "yuva444p10le",
      });
    } else if (options.format === "webm-alpha") {
      await renderMedia({
        ...common,
        codec: "vp9",
        imageFormat: "png",
        pixelFormat: "yuva420p",
        crf: 24,
      });
    } else {
      await renderMedia({
        ...common,
        codec: "h264",
        imageFormat: "jpeg",
        pixelFormat: "yuv420p",
        crf: 17,
      });
    }
    fs.renameSync(tempOut, options.outputPath);
  } catch (err) {
    fs.rmSync(tempOut, { force: true });
    throw err;
  }

  return {
    outputPath: options.outputPath,
    durationSeconds: Number((composition.durationInFrames / composition.fps).toFixed(3)),
    width: composition.width,
    height: composition.height,
    format: options.format,
    bundleKey,
  };
}

export async function renderStyledReel(options: {
  styleId: StylePresetId;
  durationSeconds: number;
  sourceVideoPath: string;
  stickerAssetPath?: string | null;
  productName?: string;
  shots?: StyledShot[];
  copy?: StyledReelCopy;
  captions?: StyledCaptionCue[];
  customRecipe?: CustomStyleRecipe | null;
  outputPath: string;
  crf?: number;
  concurrency?: number;
}): Promise<{
  outputPath: string;
  styleId: StylePresetId;
  durationSeconds: number;
  width: number;
  height: number;
  bundleKey: string;
}> {
  if (!fs.existsSync(options.sourceVideoPath)) {
    throw new Error(`Không tìm thấy video nguồn: ${options.sourceVideoPath}`);
  }
  if (options.stickerAssetPath && !fs.existsSync(options.stickerAssetPath)) {
    throw new Error(`Không tìm thấy ảnh stickerAsset: ${options.stickerAssetPath}`);
  }

  const serveUrl = await ensureBundle();
  const bundleKey = computeBundleKey();
  const entries: Record<string, string> = {
    [`source${path.extname(options.sourceVideoPath) || ".mp4"}`]: options.sourceVideoPath,
  };
  const sourceKey = Object.keys(entries)[0];
  let stickerKey: string | null = null;
  if (options.stickerAssetPath) {
    stickerKey = `sticker${path.extname(options.stickerAssetPath) || ".png"}`;
    entries[stickerKey] = options.stickerAssetPath;
  }

  const assetServer = await startEphemeralAssetServer(entries);
  const outDir = path.dirname(options.outputPath);
  fs.mkdirSync(outDir, { recursive: true });
  const tempOut = path.join(outDir, `.styled-${options.styleId}-${process.pid}-${crypto.randomBytes(4).toString("hex")}.mp4`);

  try {
    const reelProps: StyledReelProps = {
      styleId: options.styleId,
      durationSeconds: options.durationSeconds,
      sourceVideoUrl: assetServer.urls[sourceKey],
      stickerAssetUrl: stickerKey ? assetServer.urls[stickerKey] : null,
      productName: options.productName,
      shots: options.shots,
      copy: options.copy,
      captions: options.captions,
      customRecipe: options.customRecipe ?? null,
    };
    const inputProps = reelProps as unknown as Record<string, unknown>;
    const composition = await selectComposition({
      serveUrl,
      id: "StyledReel",
      inputProps,
    });
    await renderMedia({
      composition,
      serveUrl,
      inputProps,
      outputLocation: tempOut,
      codec: "h264",
      imageFormat: "jpeg",
      jpegQuality: 93,
      pixelFormat: "yuv420p",
      crf: options.crf ?? 16,
      concurrency: options.concurrency ?? 3,
      muted: true,
    });
    fs.renameSync(tempOut, options.outputPath);
    return {
      outputPath: options.outputPath,
      styleId: options.styleId,
      durationSeconds: Number((composition.durationInFrames / composition.fps).toFixed(3)),
      width: composition.width,
      height: composition.height,
      bundleKey,
    };
  } catch (err) {
    fs.rmSync(tempOut, { force: true });
    throw err;
  } finally {
    await assetServer.close();
  }
}

export async function renderStyledReelStills(options: {
  styleId: StylePresetId;
  durationSeconds: number;
  sourceVideoPath: string;
  stickerAssetPath?: string | null;
  productName?: string;
  shots?: StyledShot[];
  copy?: StyledReelCopy;
  captions?: StyledCaptionCue[];
  customRecipe?: CustomStyleRecipe | null;
  stills: Array<{ frame: number; outputPath: string }>;
}): Promise<string[]> {
  const serveUrl = await ensureBundle();
  const entries: Record<string, string> = {
    [`source${path.extname(options.sourceVideoPath) || ".mp4"}`]: options.sourceVideoPath,
  };
  const sourceKey = Object.keys(entries)[0];
  let stickerKey: string | null = null;
  if (options.stickerAssetPath && fs.existsSync(options.stickerAssetPath)) {
    stickerKey = `sticker${path.extname(options.stickerAssetPath) || ".png"}`;
    entries[stickerKey] = options.stickerAssetPath;
  }
  const assetServer = await startEphemeralAssetServer(entries);
  try {
    const reelProps: StyledReelProps = {
      styleId: options.styleId,
      durationSeconds: options.durationSeconds,
      sourceVideoUrl: assetServer.urls[sourceKey],
      stickerAssetUrl: stickerKey ? assetServer.urls[stickerKey] : null,
      productName: options.productName,
      shots: options.shots,
      copy: options.copy,
      captions: options.captions,
      customRecipe: options.customRecipe ?? null,
    };
    const inputProps = reelProps as unknown as Record<string, unknown>;
    const composition = await selectComposition({ serveUrl, id: "StyledReel", inputProps });
    const saved: string[] = [];
    for (const s of options.stills) {
      fs.mkdirSync(path.dirname(s.outputPath), { recursive: true });
      await renderStill({
        composition,
        serveUrl,
        inputProps,
        frame: Math.max(0, Math.min(composition.durationInFrames - 1, s.frame)),
        output: s.outputPath,
        imageFormat: "png",
      });
      saved.push(s.outputPath);
    }
    return saved;
  } finally {
    await assetServer.close();
  }
}
