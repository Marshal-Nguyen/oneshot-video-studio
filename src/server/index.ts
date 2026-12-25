#!/usr/bin/env node
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { serve } from "@hono/node-server";
import { createStudioApp } from "./app.js";
import { StudioQueue } from "./queue.js";
import { DAEMON_LOCK_PATH, STUDIO_HOME, StudioStore } from "./store.js";
import { hasVoiceStudioVenv, voiceSupervisor } from "./voice-supervisor.js";

const PORT = Number(process.env.ONESHOT_PORT ?? 17510);
const HOST = process.env.ONESHOT_HOST ?? "127.0.0.1";
const OPEN_BROWSER = process.argv.includes("--open");
const NO_VOICE = process.argv.includes("--no-voice") || process.env.ONESHOT_NO_VOICE === "1";

const store = new StudioStore();
const recovered = store.recoverCrashedJobs();
const queue = new StudioQueue(store);
const localToken = crypto.randomBytes(24).toString("hex");

if (recovered > 0) {
  queue.log(`Recovered ${recovered} interrupted job(s) after daemon restart`, { level: "warn" });
}
queue.log(`One-Shot Video Studio v4.0 All-in-One daemon started on http://${HOST}:${PORT}`, { level: "success" });

const app = createStudioApp({ store, queue, port: PORT, localToken });

const server = serve(
  {
    fetch: app.fetch,
    port: PORT,
    hostname: HOST,
  },
  (info) => {
    fs.mkdirSync(STUDIO_HOME, { recursive: true });
    fs.writeFileSync(
      DAEMON_LOCK_PATH,
      JSON.stringify({ pid: process.pid, host: HOST, port: info.port, localToken, version: "4.0.0", startedAt: Date.now() }, null, 2),
      { mode: 0o600 }
    );
    console.log(`[oneshot-video-studio] Studio UI:  http://${HOST}:${info.port}`);
    console.log(`[oneshot-video-studio] MCP HTTP:   http://${HOST}:${info.port}/mcp`);
    console.log(`[oneshot-video-studio] Data Home:  ${STUDIO_HOME}`);

    if (!NO_VOICE && hasVoiceStudioVenv()) {
      voiceSupervisor
        .ensureStarted({
          detached: false,
          waitMs: 18_000,
          onLog: (msg, level) => queue.log(msg, { level }),
        })
        .then((res) => {
          if (res.online) {
            console.log(`[oneshot-video-studio] Voice Hub:  http://127.0.0.1:17493 (${res.voiceCount} voices)`);
          }
        })
        .catch(() => {});
    }

    if (OPEN_BROWSER && process.platform === "darwin") {
      spawn("open", [`http://${HOST}:${info.port}`], { detached: true, stdio: "ignore" }).unref();
    }
  }
);

const shutdown = () => {
  voiceSupervisor.stop();
  try {
    fs.rmSync(DAEMON_LOCK_PATH, { force: true });
  } catch {
    // ignore
  }
  server.close();
  store.close();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
