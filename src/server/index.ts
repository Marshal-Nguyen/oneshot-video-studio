#!/usr/bin/env node
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { serve } from "@hono/node-server";
import { createStudioApp, getLanIPv4Addresses } from "./app.js";
import { StudioQueue } from "./queue.js";
import { DAEMON_LOCK_PATH, STUDIO_HOME, StudioStore } from "./store.js";
import { hasVoiceStudioVenv, voiceSupervisor } from "./voice-supervisor.js";

const PORT = Number(process.env.ONESHOT_PORT ?? 17510);
const LAN_FLAG =
  process.argv.includes("--lan") ||
  process.env.ONESHOT_LAN === "1" ||
  process.env.ONESHOT_ALLOW_LAN === "1" ||
  process.env.ONESHOT_HOST === "0.0.0.0";
const HOST = process.env.ONESHOT_HOST ?? (LAN_FLAG ? "0.0.0.0" : "127.0.0.1");
const OPEN_BROWSER = process.argv.includes("--open");
const NO_VOICE = process.argv.includes("--no-voice") || process.env.ONESHOT_NO_VOICE === "1";

const store = new StudioStore();
const recovered = store.recoverCrashedJobs();
const queue = new StudioQueue(store);
const localToken = crypto.randomBytes(24).toString("hex");
const lanIps = LAN_FLAG ? getLanIPv4Addresses() : [];

if (recovered > 0) {
  queue.log(`Recovered ${recovered} interrupted job(s) after daemon restart`, { level: "warn" });
}
queue.log(
  LAN_FLAG
    ? `One-Shot Video Studio v4.0 LAN daemon started on http://${HOST}:${PORT} (${lanIps.map((ip) => `http://${ip}:${PORT}`).join(", ") || "LAN"})`
    : `One-Shot Video Studio v4.0 All-in-One daemon started on http://${HOST}:${PORT}`,
  { level: "success" },
);

const app = createStudioApp({ store, queue, port: PORT, localToken, allowLan: LAN_FLAG });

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
      JSON.stringify(
        {
          pid: process.pid,
          host: HOST,
          port: info.port,
          allowLan: LAN_FLAG,
          lanUrls: lanIps.map((ip) => `http://${ip}:${info.port}`),
          localToken,
          version: "4.0.0",
          startedAt: Date.now(),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    console.log(`[oneshot-video-studio] Local UI:   http://127.0.0.1:${info.port}`);
    if (LAN_FLAG) {
      for (const ip of lanIps) {
        console.log(`[oneshot-video-studio] LAN UI:     http://${ip}:${info.port}`);
        console.log(`[oneshot-video-studio] LAN MCP:    http://${ip}:${info.port}/mcp`);
      }
    } else {
      console.log(`[oneshot-video-studio] MCP HTTP:   http://127.0.0.1:${info.port}/mcp`);
    }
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
      spawn("open", [`http://127.0.0.1:${info.port}`], { detached: true, stdio: "ignore" }).unref();
    }
  },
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
