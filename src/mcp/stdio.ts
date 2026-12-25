#!/usr/bin/env node
/**
 * Thin Stdio-to-Loopback-HTTP MCP Relay (`oneshot-studio-mcp`).
 * Keeps stdout 100% pure JSON-RPC for Claude Desktop / Claude Code / Antigravity / Gemini,
 * auto-spawns the local Studio Daemon if offline, and ensures all AI calls appear live in Studio UI.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { DAEMON_LOCK_PATH } from "../server/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(__dirname, "../server/index.js");

const args = process.argv.slice(2);
const clientIdx = args.indexOf("--client");
const clientTag = clientIdx >= 0 && args[clientIdx + 1] ? args[clientIdx + 1] : "claude";

interface DaemonLock {
  pid: number;
  host: string;
  port: number;
  localToken: string;
}

function readLock(): DaemonLock | null {
  try {
    if (!fs.existsSync(DAEMON_LOCK_PATH)) return null;
    return JSON.parse(fs.readFileSync(DAEMON_LOCK_PATH, "utf8")) as DaemonLock;
  } catch {
    return null;
  }
}

async function isHealthy(host: string, port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${host}:${port}/api/v1/health`, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureDaemon(): Promise<DaemonLock> {
  const existing = readLock();
  if (existing && (await isHealthy(existing.host, existing.port))) {
    return existing;
  }
  const defaultPort = Number(process.env.ONESHOT_PORT ?? 17510);
  if (await isHealthy("127.0.0.1", defaultPort)) {
    return { pid: 0, host: "127.0.0.1", port: defaultPort, localToken: "" };
  }

  // Spawn local daemon detached so stdout/stderr never pollute MCP stdio!
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env },
  });
  child.unref();

  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const lock = readLock();
    if (lock && (await isHealthy(lock.host, lock.port))) return lock;
    if (await isHealthy("127.0.0.1", defaultPort)) {
      return { pid: 0, host: "127.0.0.1", port: defaultPort, localToken: "" };
    }
  }
  throw new Error(`Studio daemon failed to start on 127.0.0.1:${defaultPort}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsedId: unknown = null;
  try {
    const msg = JSON.parse(trimmed) as { id?: unknown };
    parsedId = msg.id ?? null;
  } catch {
    return;
  }

  try {
    const lock = await ensureDaemon();
    const res = await fetch(`http://${lock.host}:${lock.port}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "X-Studio-Client": clientTag,
        ...(lock.localToken ? { Authorization: `Bearer ${lock.localToken}` } : {}),
      },
      body: trimmed,
    });
    const text = await res.text();
    if (!text.trim()) return; // JSON-RPC notification (202 Accepted)
    for (const outLine of text.split(/\r?\n/)) {
      const cleaned = outLine.startsWith("data:") ? outLine.slice(5).trim() : outLine.trim();
      if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
        process.stdout.write(`${cleaned}\n`);
      }
    }
  } catch (err) {
    if (parsedId !== null) {
      const errResp = {
        jsonrpc: "2.0",
        id: parsedId,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      };
      process.stdout.write(`${JSON.stringify(errResp)}\n`);
    }
  }
});
