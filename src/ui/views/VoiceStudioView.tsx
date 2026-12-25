import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Mic,
  Play,
  Power,
  RefreshCw,
  Search,
  Sliders,
} from "lucide-react";
import { api, type VoiceDto } from "../lib/api";

interface Props {
  voices: VoiceDto[];
  online: boolean;
  url: string;
  onRefresh: () => void;
}

type LangFilter = "all" | "vi" | "en" | "other";

export const VoiceStudioView: React.FC<Props> = ({ voices, online, url, onRefresh }) => {
  const [sampleText, setSampleText] = useState(
    "Thật ra hồi đầu mình hơi ngại dùng thử, nhưng chạm nhẹ vài giây là thấy êm dịu và thấm ráo luôn.",
  );
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"catalog" | "studio">("catalog");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const audition = async (v: VoiceDto) => {
    setPlayingId(v.id);
    setErr(null);
    try {
      const res = await api.previewVoice({ voice: v.id, language: v.language, text: sampleText });
      setAudioUrl(res.audioUrl);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPlayingId(null);
    }
  };

  const handleStartVoiceStudio = async () => {
    setStarting(true);
    setErr(null);
    try {
      await api.startVoiceStudio();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  };

  const counts = useMemo(() => {
    let vi = 0;
    let en = 0;
    let other = 0;
    for (const v of voices) {
      const l = (v.language || "").toLowerCase();
      if (l.startsWith("vi")) vi++;
      else if (l.startsWith("en")) en++;
      else other++;
    }
    return { all: voices.length, vi, en, other };
  }, [voices]);

  const filtered = useMemo(() => {
    return voices.filter((v) => {
      const l = (v.language || "").toLowerCase();
      if (langFilter === "vi" && !l.startsWith("vi")) return false;
      if (langFilter === "en" && !l.startsWith("en")) return false;
      if (langFilter === "other" && (l.startsWith("vi") || l.startsWith("en"))) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return v.name.toLowerCase().includes(q) || v.engine.toLowerCase().includes(q) || l.includes(q);
      }
      return true;
    });
  }, [voices, langFilter, query]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold text-[var(--text-primary)]">Voice Studio Hub</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Kết nối trực tiếp với Voice Studio cục bộ tại <code className="font-mono text-[#5E4FF5]">{url}</code> — nghe thử, clone giọng & đổi giọng 1-click (~3s).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {online && (
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] p-0.5">
              <button
                type="button"
                onClick={() => setMode("catalog")}
                className={`h-8.5 px-3 rounded-lg text-[12px] font-semibold transition ${
                  mode === "catalog" ? "studio-gradient text-white" : "text-[var(--text-secondary)]"
                }`}
              >
                Kho giọng ({voices.length})
              </button>
              <button
                type="button"
                onClick={() => setMode("studio")}
                className={`h-8.5 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition ${
                  mode === "studio" ? "studio-gradient text-white" : "text-[var(--text-secondary)]"
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Clone & Quản lý giọng
              </button>
            </div>
          )}

          {online && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="h-9.5 px-3.5 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] hover:bg-[var(--bg-subtle)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 text-[var(--text-primary)]"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#5E4FF5]" />
              Mở tab riêng
            </a>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="h-9.5 px-3.5 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] hover:bg-[var(--bg-subtle)] text-[12.5px] font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {online ? (
        <div className="rounded-2xl bg-[#E6F7EE] dark:bg-[#064E3B]/55 text-[#0B6B43] dark:text-[#6EE7B7] p-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px] font-semibold">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              Voice Studio + Apple Silicon MLX/Mimvox đang hoạt động — {voices.length} giọng sẵn sàng ({counts.vi} Tiếng Việt Mimvox · {counts.en} Tiếng Anh · {counts.other} ngôn ngữ khác).
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FEF3C7] dark:bg-[#78350F]/40 text-[#92400E] dark:text-[#FDE68A] p-4 flex flex-wrap items-center justify-between gap-4 text-[13px]">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Voice Studio hiện chưa khởi động ({url})</div>
              <div className="mt-0.5 opacity-90">
                Bấm nút bên cạnh để bật Voice Studio + Mimvox tự động ngay trong Studio, hoặc tải file ghi âm sẵn (<code className="font-mono">.wav/.mp3</code>) khi Đổi giọng.
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={starting}
            onClick={handleStartVoiceStudio}
            className="h-10 px-4 rounded-xl studio-gradient text-white text-[13px] font-bold inline-flex items-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Power className="w-4 h-4" />
            {starting ? "Đang khởi động..." : "Khởi động Voice Studio"}
          </button>
        </div>
      )}

      {err && <div className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] px-4 py-2.5 text-[12.5px] font-semibold">{err}</div>}

      {/* Mode 2: Full Embedded Voice Studio (Clone voices, manage profiles right inside our Studio!) */}
      {online && mode === "studio" ? (
        <div className="studio-card rounded-[20px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-[12px] text-[var(--text-muted)]">
            <span>Voice Studio Full Workspace ({url}) — Sau khi thêm/clone giọng mới, bấm Làm mới để cập nhật ngay vào kho giọng dựng video.</span>
            <button
              type="button"
              onClick={() => {
                onRefresh();
                setMode("catalog");
              }}
              className="text-[#5E4FF5] font-bold hover:underline"
            >
              ← Quay lại Kho giọng
            </button>
          </div>
          <iframe src={url} title="Voice Studio Workspace" className="w-full h-[680px] bg-white border-0" />
        </div>
      ) : (
        <>
          {/* Audition Text Box + WAV Download */}
          <div className="studio-card rounded-[20px] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12.5px] font-bold text-[var(--text-primary)]">Câu đọc thử (Audition & Export WAV)</label>
              {audioUrl && (
                <a
                  href={`${audioUrl}?download=1`}
                  download
                  className="text-[12px] font-bold text-[#5E4FF5] inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải file .wav vừa tạo
                </a>
              )}
            </div>
            <input
              type="text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 focus:bg-white dark:focus:bg-[#1C213D] text-[13px]"
            />
            {audioUrl && <audio src={audioUrl} controls autoPlay className="w-full h-10 mt-1" />}
          </div>

          {/* Language Filter Pills + Search */}
          {voices.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `Tất cả (${counts.all})` },
                    { id: "vi", label: `Tiếng Việt · Mimvox (${counts.vi})` },
                    { id: "en", label: `English (${counts.en})` },
                    { id: "other", label: `Khác (${counts.other})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLangFilter(t.id)}
                    className={`h-8.5 px-3.5 rounded-full text-[12px] font-bold transition ${
                      langFilter === t.id
                        ? "studio-gradient text-white"
                        : "bg-white dark:bg-[#191D36] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-[240px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Lọc tên giọng hoặc engine..."
                  className="w-full h-9 pl-8.5 pr-3 rounded-full border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] text-[12.5px]"
                />
              </div>
            </div>
          )}

          {/* Voice Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((v) => (
              <div
                key={v.id}
                className="studio-card rounded-[18px] p-3.5 flex items-center justify-between gap-3 hover:border-[#5E4FF5]/35 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-[#EEEFFE] dark:bg-[#252A4A] text-[#5E4FF5] flex items-center justify-center shrink-0">
                      <Mic className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">{v.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="px-2 py-0.5 rounded-full bg-[#EEEFFE] dark:bg-[#252A4A] text-[#4338CA] dark:text-[#C7D2FE] text-[10.5px] font-bold uppercase">
                      {v.language}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10.5px] font-mono">
                      {v.engine}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        v.isMimvox
                          ? "bg-[#FEF3C7] text-[#92400E]"
                          : "bg-[#E6F7EE] text-[#0B6B43]"
                      }`}
                    >
                      {v.isMimvox ? "Mimvox Clone" : "Commercial"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={playingId === v.id}
                  onClick={() => audition(v)}
                  className="h-9 px-3 rounded-xl studio-gradient text-white text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Play className="w-3 h-3 fill-current" />
                  {playingId === v.id ? "..." : "Nghe thử"}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
