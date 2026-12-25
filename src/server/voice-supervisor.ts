import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkVoiceStudioHealth } from "../clients/voice-client.js";
import { PACKAGE_ROOT } from "../runner.js";
import { STUDIO_HOME } from "./store.js";

export function findVoiceStudioLauncher(): string | null {
  const candidates = [
    path.join(PACKAGE_ROOT, "services", "voice-studio", "scripts", "start.sh"),
    process.env.VOICE_STUDIO_DIR ? path.join(process.env.VOICE_STUDIO_DIR, "start.sh") : "",
    path.resolve(PACKAGE_ROOT, "..", "voice-studio", "start.sh"),
    path.join(os.homedir(), "Projects", "voice-studio", "start.sh"),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function hasVoiceStudioVenv(): boolean {
  const voiceHome = process.env.ONESHOT_VOICE_HOME ?? path.join(STUDIO_HOME, "voice");
  const candidates = [
    process.env.ONESHOT_VOICE_PYTHON ?? "",
    path.join(voiceHome, "venv", "bin", "python"),
    path.join(PACKAGE_ROOT, "services", "voice-studio", "backend", ".venv", "bin", "python"),
    path.resolve(PACKAGE_ROOT, "..", "voice-studio", "backend", ".venv", "bin", "python"),
  ].filter(Boolean);
  return candidates.some((p) => fs.existsSync(p));
}

export class VoiceStudioSupervisor {
  private child: ChildProcess | null = null;
  private startingPromise: Promise<{ ok: boolean; online: boolean; voiceCount: number; message?: string }> | null = null;

  async ensureStarted(opts: {
    detached?: boolean;
    waitMs?: number;
    onLog?: (msg: string, level: "info" | "warn" | "success" | "error") => void;
  } = {}): Promise<{ ok: boolean; online: boolean; voiceCount: number; message?: string }> {
    const current = await checkVoiceStudioHealth();
    if (current.ok) {
      return { ok: true, online: true, voiceCount: current.voices.length, message: "Voice Studio đang hoạt động." };
    }
    if (this.startingPromise) return this.startingPromise;

    const launcher = findVoiceStudioLauncher();
    if (!launcher) {
      return { ok: false, online: false, voiceCount: 0, message: "Không tìm thấy launcher Voice Studio." };
    }
    if (!hasVoiceStudioVenv()) {
      return {
        ok: false,
        online: false,
        voiceCount: 0,
        message: "Chưa cài Python venv cho Voice Studio. Hãy chạy ./setup.sh để cài tự động.",
      };
    }

    this.startingPromise = (async () => {
      fs.mkdirSync(STUDIO_HOME, { recursive: true });
      const logPath = path.join(STUDIO_HOME, "voice-studio.log");
      const outFd = fs.openSync(logPath, "a");
      opts.onLog?.("Đang khởi động Voice Studio tích hợp (:17493)...", "info");

      const child = spawn("bash", [launcher], {
        cwd: path.dirname(launcher),
        detached: Boolean(opts.detached),
        stdio: ["ignore", outFd, outFd],
      });
      fs.closeSync(outFd);

      if (opts.detached) {
        child.unref();
      } else {
        this.child = child;
        child.on("exit", () => {
          if (this.child === child) this.child = null;
        });
      }

      const maxAttempts = Math.max(4, Math.ceil((opts.waitMs ?? 15_000) / 750));
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 750));
        const h = await checkVoiceStudioHealth();
        if (h.ok) {
          opts.onLog?.(`Voice Studio sẵn sàng (${h.voices.length} giọng đọc).`, "success");
          return { ok: true, online: true, voiceCount: h.voices.length };
        }
      }
      return {
        ok: true,
        online: false,
        voiceCount: 0,
        message: "Voice Studio đang khởi động nền, bấm Làm mới sau vài giây.",
      };
    })().finally(() => {
      this.startingPromise = null;
    });

    return this.startingPromise;
  }

  stop(): void {
    if (!this.child || this.child.killed) return;
    try {
      this.child.kill("SIGTERM");
    } catch {
      // ignore
    }
    this.child = null;
  }
}

export const voiceSupervisor = new VoiceStudioSupervisor();
