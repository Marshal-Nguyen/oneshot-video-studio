import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import readline from "node:readline";

export interface McpToolCallResult {
  isError: boolean;
  text: string;
  data: Record<string, unknown> | null;
}

export class ConcatMcpClient {
  private child: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private closed = false;
  private stderrBuf = "";

  private constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child;
    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const msg = JSON.parse(trimmed) as { id?: number; result?: unknown; error?: { message?: string; code?: number } };
        if (typeof msg.id === "number" && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(msg.error.message ?? `MCP error ${msg.error.code}`));
          else entry.resolve(msg.result);
        }
      } catch {
        // ignore non-JSON log lines
      }
    });
    child.stderr.on("data", (chunk) => {
      this.stderrBuf = (this.stderrBuf + String(chunk)).slice(-2000);
    });
    child.on("exit", (code) => {
      this.closed = true;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(`Concat MCP exited (${code}): ${this.stderrBuf.slice(-300)}`));
      }
      this.pending.clear();
    });
  }

  static findBinary(): string | null {
    const candidates = [
      process.env.CONCAT_BIN,
      "/Applications/Concat.app/Contents/MacOS/concat",
      `${process.env.HOME ?? ""}/Applications/Concat.app/Contents/MacOS/concat`,
    ].filter((p): p is string => Boolean(p));
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  static async open(options: { binPath: string; cwd: string; env?: Record<string, string>; timeoutMs?: number }): Promise<ConcatMcpClient> {
    const child = spawn(options.binPath, ["--mcp", "headless"], {
      cwd: options.cwd,
      env: { ...process.env, ...(options.env ?? {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const client = new ConcatMcpClient(child);
    await client.request(
      "initialize",
      {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "oneshot-video-studio", version: "1.0.0" },
      },
      options.timeoutMs ?? 20_000
    );
    client.notify("notifications/initialized", {});
    return client;
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (this.closed) return;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  private request(method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("Concat MCP session is closed"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Concat MCP '${method}' timeout after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async callTool(name: string, args: Record<string, unknown>, timeoutMs = 120_000): Promise<McpToolCallResult> {
    const raw = (await this.request("tools/call", { name, arguments: args }, timeoutMs)) as {
      isError?: boolean;
      content?: Array<{ type?: string; text?: string }>;
      structuredContent?: Record<string, unknown>;
    };
    const text = (raw?.content ?? [])
      .map((c) => c.text ?? "")
      .filter(Boolean)
      .join("\n");
    let data: Record<string, unknown> | null = raw?.structuredContent ?? null;
    if (!data && text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = null;
      }
    }
    return { isError: Boolean(raw?.isError), text, data };
  }

  async callOk(name: string, args: Record<string, unknown>, timeoutMs = 120_000): Promise<Record<string, unknown>> {
    const res = await this.callTool(name, args, timeoutMs);
    if (res.isError) throw new Error(`${name} failed: ${res.text.slice(0, 300)}`);
    return res.data ?? {};
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.child.stdin.end();
      this.child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}
