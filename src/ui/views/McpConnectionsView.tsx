import React, { useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, Key, Link2, Plus, Shield, Trash2, XCircle } from "lucide-react";
import { api, type ApiTokenDto, type DoctorReport, type McpConfigsDto } from "../lib/api";

interface Props {
  doctor: DoctorReport | null;
}

export const McpConnectionsView: React.FC<Props> = ({ doctor }) => {
  const [tab, setTab] = useState<"claude" | "gemini" | "chatgpt">("claude");
  const [configs, setConfigs] = useState<McpConfigsDto | null>(null);
  const [tokens, setTokens] = useState<ApiTokenDto[]>([]);
  const [newTokenLabel, setNewTokenLabel] = useState("ChatGPT Connector");
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const load = () => {
    api.getMcpConfigs().then(setConfigs).catch(() => {});
    api.getTokens().then((r) => setTokens(r.tokens)).catch(() => {});
  };

  useEffect(load, []);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.createToken(newTokenLabel);
    setRevealedToken(res.token);
    load();
  };

  const healthItems = [
    { label: "HyperFrames Pro", ok: Boolean(doctor?.hyperframes.installed), detail: doctor?.hyperframes.version ? `v${doctor.hyperframes.version}` : "Not installed" },
    { label: "Voice Studio", ok: Boolean(doctor?.voiceStudio.running), detail: doctor?.voiceStudio.running ? `${doctor.voiceStudio.voiceCount} voices` : "Offline (17493)" },
    { label: "Concat.app", ok: Boolean(doctor?.concat.installed), detail: doctor?.concat.installed ? "Editable Project" : "FFmpeg fallback" },
    { label: "FFmpeg / FFprobe", ok: Boolean(doctor?.ffmpeg && doctor?.ffprobe), detail: doctor?.ffmpeg ? "Ready" : "Missing" },
  ];

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-[20px] font-bold text-[var(--text-primary)]">Kết nối AI Clients qua MCP (Claude · Gemini · ChatGPT)</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          15 công cụ MCP + 5 Resources chuẩn hóa. Mọi lệnh dựng video & đổi giọng từ AI đều đồng bộ trực tiếp lên Studio này theo thời gian thực.
        </p>
      </div>

      {/* Live Engine Diagnostics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {healthItems.map((h) => (
          <div key={h.label} className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">{h.label}</span>
              {h.ok ? <CheckCircle2 className="w-4 h-4 text-[#0B6B43]" /> : <XCircle className="w-4 h-4 text-[#B91C1C]" />}
            </div>
            <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">{h.detail}</div>
          </div>
        ))}
      </div>

      {/* 3 AI Client Setup Tabs */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div role="tablist" className="flex border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5 gap-1">
          {(
            [
              { id: "claude", label: "Claude Desktop & Claude Code" },
              { id: "gemini", label: "Antigravity / Gemini" },
              { id: "chatgpt", label: "ChatGPT Remote MCP (HTTPS)" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 h-10 px-4 rounded-xl text-[13px] font-semibold whitespace-nowrap transition ${
                tab === t.id ? "studio-gradient text-white shadow-xs" : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {tab === "claude" && configs && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[13px] font-bold">Claude Code — 1 dòng lệnh (Streamable HTTP)</span>
                  <button
                    type="button"
                    onClick={() => copyText("cc", configs.claudeCodeCmd)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-control)] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {copiedKey === "cc" ? <Check className="w-3.5 h-3.5 text-[#0B6B43]" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
                <pre className="rounded-xl bg-[#141626] text-[#E8EAF6] p-3.5 text-[12px] font-mono whitespace-pre-wrap break-all">{configs.claudeCodeCmd}</pre>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[13px] font-bold">
                    Claude Desktop (<code className="font-mono text-[#4338CA]">claude_desktop_config.json</code> — Stdio tự bật daemon)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("cd", configs.claudeDesktopJson)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-control)] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {copiedKey === "cd" ? <Check className="w-3.5 h-3.5 text-[#0B6B43]" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy JSON
                  </button>
                </div>
                <pre className="rounded-xl bg-[#141626] text-[#E8EAF6] p-3.5 text-[12px] font-mono overflow-x-auto">{configs.claudeDesktopJson}</pre>
              </div>
            </>
          )}

          {tab === "gemini" && configs && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[13px] font-bold">
                  Antigravity / Gemini MCP Config (<code className="font-mono text-[#4338CA]">mcp_config.json</code>)
                </span>
                <button
                  type="button"
                  onClick={() => copyText("gem", configs.geminiAntigravityJson)}
                  className="h-8 px-3 rounded-lg border border-[var(--border-control)] text-[12px] font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedKey === "gem" ? <Check className="w-3.5 h-3.5 text-[#0B6B43]" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy JSON
                </button>
              </div>
              <pre className="rounded-xl bg-[#141626] text-[#E8EAF6] p-3.5 text-[12px] font-mono overflow-x-auto">{configs.geminiAntigravityJson}</pre>
              <p className="text-[12px] text-[var(--text-muted)] mt-2">
                Hoặc kết nối trực tiếp Streamable HTTP tại <code className="font-mono text-[#4338CA]">{configs.httpMcpUrl}</code>.
              </p>
            </div>
          )}

          {tab === "chatgpt" && configs && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#EFEFFE] text-[#4338CA] p-3.5 text-[12px] flex items-start gap-2.5">
                <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Bảo mật tự động cho ChatGPT Remote Connector</div>
                  Mọi kết nối từ xa qua Tunnel HTTPS đều <b>bắt buộc Bearer Token</b> (lưu hash SHA-256 trong SQLite) và tự động chặn truy cập đường dẫn file cục bộ trên máy bạn.
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[13px] font-bold">Bước 1 — Mở HTTPS Tunnel tới Studio</span>
                  <button
                    type="button"
                    onClick={() => copyText("cf", configs.chatgptSetup.tunnelCommand)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-control)] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {copiedKey === "cf" ? <Check className="w-3.5 h-3.5 text-[#0B6B43]" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
                <pre className="rounded-xl bg-[#141626] text-[#E8EAF6] p-3.5 text-[12px] font-mono">{configs.chatgptSetup.tunnelCommand}</pre>
                <p className="text-[12px] text-[var(--text-muted)] mt-1">
                  Dán URL <code>https://&lt;your-tunnel&gt;/mcp</code> vào ChatGPT → Settings → Connectors → Custom MCP.
                </p>
              </div>

              {/* Bearer Token Manager */}
              <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
                <div className="text-[13px] font-bold flex items-center gap-1.5">
                  <Key className="w-4 h-4 text-[#4F46E5]" />
                  Bước 2 — Tạo Bearer Token xác thực
                </div>
                <form onSubmit={handleCreateToken} className="flex gap-2">
                  <input
                    type="text"
                    value={newTokenLabel}
                    onChange={(e) => setNewTokenLabel(e.target.value)}
                    placeholder="Tên token..."
                    className="flex-1 h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px]"
                  />
                  <button type="submit" className="h-10 px-4 rounded-xl studio-gradient text-white text-[13px] font-semibold inline-flex items-center gap-1.5">
                    <Plus className="w-4 h-4" />
                    Sinh Token
                  </button>
                </form>

                {revealedToken && (
                  <div className="rounded-xl bg-[#E6F6EE] text-[#0B6B43] p-3 text-[12px] space-y-1">
                    <div className="font-bold">Copy token ngay (chỉ hiển thị 1 lần duy nhất):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 font-mono bg-white/80 px-2.5 py-1.5 rounded-lg break-all">{revealedToken}</code>
                      <button
                        type="button"
                        onClick={() => copyText("tok", revealedToken)}
                        className="h-8 px-3 rounded-lg bg-[#0B6B43] text-white font-semibold"
                      >
                        {copiedKey === "tok" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}

                {tokens.length > 0 && (
                  <div className="space-y-1.5">
                    {tokens.map((tk) => (
                      <div key={tk.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-subtle)] text-[12px]">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">{tk.label}</span>
                          <span className="ml-2 font-mono text-[var(--text-muted)]">{tk.id}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.revokeToken(tk.id);
                            load();
                          }}
                          className="h-8 px-2.5 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] inline-flex items-center gap-1 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Thu hồi
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Endpoint Summary */}
      {configs && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-center justify-between text-[13px]">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#4F46E5]" />
            <span className="font-semibold">Local Streamable HTTP MCP:</span>
            <code className="font-mono text-[#4338CA]">{configs.httpMcpUrl}</code>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#E6F6EE] text-[#0B6B43] text-[12px] font-semibold">Live · 15 Tools</span>
        </div>
      )}
    </div>
  );
};
