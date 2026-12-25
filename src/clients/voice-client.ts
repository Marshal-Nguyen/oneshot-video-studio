import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface VoiceWord {
  text: string;
  start: number;
  end: number;
}

export interface VoiceSpec {
  provider?: "voicebox" | "file";
  file?: string;
  voice?: string;
  language?: string;
  speed?: number;
  instructions?: string;
  script?: string;
  captionScript?: string;
  commercialUse?: boolean;
  requireWordTimestamps?: boolean;
}

export interface VoiceSynthesisResult {
  outputPath: string;
  durationSeconds: number;
  spokenText: string;
  words: VoiceWord[];
  sttMissing: boolean;
  warnings: string[];
  voiceUsed?: string;
}

export interface VoiceListEntry {
  id: string;
  name?: string;
  language?: string;
  engine?: string;
}

export function isMimvoxVoice(entry: VoiceListEntry | undefined, language = "vi", voiceId = ""): boolean {
  const eng = (entry?.engine ?? "").toLowerCase();
  if (eng === "mimvox") return true;
  if (eng && eng !== "mimvox") return false;
  return language.toLowerCase().startsWith("vi") && !voiceId.startsWith("kokoro:");
}

function voiceAuthHeaders(): Record<string, string> {
  return process.env.VOICEBOX_API_KEY ? { Authorization: `Bearer ${process.env.VOICEBOX_API_KEY}` } : {};
}

const DEFAULT_VOICEBOX_URL = process.env.VOICEBOX_URL ?? "http://127.0.0.1:17493";

function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, {
      env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`ffmpeg timeout after ${Math.round(timeoutMs / 1000)}s`));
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

function runFfprobeDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath], {
      env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`ffprobe lỗi: ${stderr}`));
      else resolve(Number(stdout.trim()) || 0);
    });
  });
}

export async function checkVoiceStudioHealth(baseUrl = DEFAULT_VOICEBOX_URL): Promise<{
  ok: boolean;
  url: string;
  voices: VoiceListEntry[];
  error?: string;
}> {
  const url = baseUrl.replace(/\/+$/, "");
  try {
    const authHeaders = voiceAuthHeaders();
    const h = await fetch(`${url}/health`, { headers: authHeaders, signal: AbortSignal.timeout(4_000) });
    if (!h.ok) return { ok: false, url, voices: [], error: `HTTP ${h.status}` };
    const vRes = await fetch(`${url}/v1/audio/voices`, { headers: authHeaders, signal: AbortSignal.timeout(5_000) });
    const raw = (vRes.ok ? await vRes.json() : {}) as { data?: VoiceListEntry[]; voices?: VoiceListEntry[] };
    const voices = Array.isArray(raw.data) ? raw.data : Array.isArray(raw.voices) ? raw.voices : [];
    return { ok: true, url, voices };
  } catch (err) {
    return { ok: false, url, voices: [], error: err instanceof Error ? err.message : String(err) };
  }
}

async function alignWordsWithVoiceStudio(
  audioPath: string,
  language: string,
  baseUrl: string
): Promise<{ words: VoiceWord[]; reason?: string }> {
  try {
    const buf = fs.readFileSync(audioPath);
    const form = new FormData();
    form.append("file", new Blob([buf], { type: "audio/wav" }), path.basename(audioPath));
    form.append("model", "whisper-1");
    form.append("language", language);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");

    const res = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
      method: "POST",
      headers: voiceAuthHeaders(),
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      return { words: [], reason: `STT HTTP ${res.status}` };
    }
    const data = (await res.json()) as { words?: Array<{ word?: string; text?: string; start?: number; end?: number }> };
    const words: VoiceWord[] = (data.words ?? [])
      .map((w) => ({
        text: String(w.word ?? w.text ?? "").trim(),
        start: Number(w.start ?? 0),
        end: Number(w.end ?? 0),
      }))
      .filter((w) => w.text.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end));
    return { words };
  } catch (err) {
    return { words: [], reason: err instanceof Error ? err.message : String(err) };
  }
}

function pickAutoVoice(voices: VoiceListEntry[], language: string, commercialUse: boolean): VoiceListEntry | null {
  const lang = language.toLowerCase();
  const matching = voices.filter((v) => (v.language ?? "").toLowerCase().startsWith(lang));
  if (lang === "vi") {
    const trained = matching.find((v) => (v.engine ?? "").toLowerCase() === "mimvox");
    return trained ?? matching[0] ?? null;
  }
  if (commercialUse) {
    const nonMimvox = matching.find((v) => (v.engine ?? "").toLowerCase() !== "mimvox");
    if (nonMimvox) return nonMimvox;
  }
  return matching[0] ?? voices[0] ?? null;
}

/**
 * Synthesizes or ingests voiceover WAV + optional Whisper word timestamps.
 * Supports:
 *   1) Pre-recorded local file (`voice.file`) — works even with Voice Studio offline!
 *   2) Voice Studio OpenAI-compatible API (`http://127.0.0.1:17493`) with auto-voice discovery.
 */
export async function resolveVoiceover(
  spec: VoiceSpec,
  outputPath: string,
  baseDir: string
): Promise<VoiceSynthesisResult> {
  const warnings: string[] = [];
  const baseUrl = (process.env.VOICEBOX_URL ?? DEFAULT_VOICEBOX_URL).replace(/\/+$/, "");
  const language = spec.language ?? "vi";
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  // Mode A: Pre-recorded human voice file (`voice.file`)
  if (spec.file || spec.provider === "file") {
    if (!spec.file) throw new Error("voice.file bị thiếu khi dùng provider='file'");
    const srcFile = path.resolve(baseDir, spec.file);
    if (!fs.existsSync(srcFile)) throw new Error(`Không tìm thấy file giọng thu sẵn: ${srcFile}`);

    const tmpWav = `${outputPath}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}.wav`;
    try {
      const conv = await runFfmpeg(["-hide_banner", "-nostdin", "-y", "-i", srcFile, "-vn", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", tmpWav]);
      if (conv.code !== 0) throw new Error(`Chuyển đổi audio thất bại: ${conv.stderr.slice(-300)}`);
      const dur = await runFfprobeDuration(tmpWav);
      let words: VoiceWord[] = [];
      const health = await checkVoiceStudioHealth(baseUrl);
      if (health.ok) {
        const aligned = await alignWordsWithVoiceStudio(tmpWav, language, baseUrl);
        words = aligned.words;
        if (words.length === 0 && aligned.reason) warnings.push(`Không lấy được word timestamps cho voice.file (${aligned.reason}); sẽ dùng căn đều theo captionScript.`);
      } else {
        warnings.push("Voice Studio chưa chạy nên không căn được word timestamps tự động cho voice.file; sẽ căn mượt theo captionScript.");
      }
      fs.renameSync(tmpWav, outputPath);
      return {
        outputPath,
        durationSeconds: Number(dur.toFixed(3)),
        spokenText: spec.captionScript ?? spec.script ?? "",
        words,
        sttMissing: words.length === 0,
        warnings,
        voiceUsed: path.basename(srcFile),
      };
    } catch (err) {
      fs.rmSync(tmpWav, { force: true });
      throw err;
    }
  }

  // Mode B: Voice Studio TTS synthesis (`http://127.0.0.1:17493`)
  const text = String(spec.script ?? "").trim();
  if (!text) throw new Error("voice.script không được để trống");

  const health = await checkVoiceStudioHealth(baseUrl);
  if (!health.ok) {
    throw new Error(
      `Không kết nối được Voice Studio tại ${baseUrl} (${health.error ?? "offline"}). Hãy khởi động voice-studio (./start.sh) hoặc dùng voice.file cho file thu âm sẵn.`
    );
  }

  const commercialUse = spec.commercialUse !== false;
  let voiceId = spec.voice ?? process.env.VOICEBOX_VOICE ?? "";
  let chosenEntry: VoiceListEntry | undefined;
  if (voiceId) {
    chosenEntry = health.voices.find((v) => v.id === voiceId || v.name === voiceId);
    if (chosenEntry) voiceId = chosenEntry.id;
  } else {
    chosenEntry = pickAutoVoice(health.voices, language, commercialUse) ?? undefined;
    if (!chosenEntry) {
      throw new Error(`Voice Studio không có giọng phù hợp cho ngôn ngữ '${language}'. Hãy tạo hoặc kiểm tra danh sách tại ${baseUrl}/v1/audio/voices`);
    }
    voiceId = chosenEntry.id;
  }

  const isMimvox = isMimvoxVoice(chosenEntry, language, voiceId);
  if (isMimvox && commercialUse) {
    throw new Error(
      `Giọng '${chosenEntry?.name ?? voiceId}' dùng Mimvox (PolyForm-NC phi thương mại). Hãy đặt "commercialUse": false trong plan.json nếu dùng thử nghiệm nội bộ, hoặc chọn giọng thương mại/thu âm thật (voice.file).`
    );
  }
  if (isMimvox) {
    warnings.push("Đang dùng giọng tiếng Việt Mimvox (PolyForm-NC — chỉ dùng thử nghiệm nội bộ).");
  }

  const body: Record<string, unknown> = {
    model: "tts-1",
    input: text,
    voice: voiceId,
    response_format: "wav",
    speed: spec.speed ?? 1.0,
  };
  if (spec.instructions) body.instructions = spec.instructions;

  const headers: Record<string, string> = { "Content-Type": "application/json", ...voiceAuthHeaders() };

  const speechRes = await fetch(`${baseUrl}/v1/audio/speech`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });
  if (!speechRes.ok) {
    const errText = await speechRes.text().catch(() => "");
    throw new Error(`Voice Studio lỗi (${speechRes.status}): ${errText.slice(0, 300)}`);
  }

  const rawBuf = Buffer.from(await speechRes.arrayBuffer());
  if (rawBuf.length < 44) throw new Error("File WAV trả về từ Voice Studio bị rỗng hoặc lỗi");

  const tmpWav = `${outputPath}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}.wav`;
  try {
    fs.writeFileSync(tmpWav, rawBuf);
    const dur = await runFfprobeDuration(tmpWav);
    const aligned = await alignWordsWithVoiceStudio(tmpWav, language, baseUrl);
    if (aligned.words.length === 0 && spec.requireWordTimestamps) {
      throw new Error(`Không lấy được word timestamps từ Voice Studio (${aligned.reason ?? "empty"})`);
    }
    if (aligned.words.length === 0 && aligned.reason) {
      warnings.push(`Word timestamps trống (${aligned.reason}); dùng căn nhịp dự phòng theo captionScript.`);
    }
    fs.renameSync(tmpWav, outputPath);
    return {
      outputPath,
      durationSeconds: Number(dur.toFixed(3)),
      spokenText: text,
      words: aligned.words,
      sttMissing: aligned.words.length === 0,
      warnings,
      voiceUsed: chosenEntry?.name ?? voiceId,
    };
  } catch (err) {
    fs.rmSync(tmpWav, { force: true });
    throw err;
  }
}
