import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Mic,
  Play,
  Power,
  RefreshCw,
  Search,
  Sliders,
  Square,
} from "lucide-react";
import { api, type VoiceDto } from "../lib/api";

interface Props {
  voices: VoiceDto[];
  online: boolean;
  url: string;
  onRefresh: () => void;
}

type LangFilter = "all" | "vi" | "en" | "other";

const DEFAULT_VI_TEXT =
  "Thật ra hồi đầu mình hơi ngại dùng thử, nhưng chạm nhẹ vài giây là thấy êm dịu và thấm ráo luôn.";

function defaultTextForLang(lang: string): string {
  const l = lang.toLowerCase();
  if (l.startsWith("vi")) return DEFAULT_VI_TEXT;
  if (l.startsWith("ja")) return "こんにちは、商品レビュー用の音声サンプルです。とても自然ですね。";
  if (l.startsWith("zh")) return "你好，这是产品评测视频的配音试听，效果非常自然。";
  if (l.startsWith("ko")) return "안녕하세요, 제품 리뷰 영상용 음성 샘플입니다.";
  return "Honestly I was skeptical at first, but one quick test changed my mind immediately.";
}

export const VoiceStudioView: React.FC<Props> = ({ voices, online, url, onRefresh }) => {
  const [sampleText, setSampleText] = useState(DEFAULT_VI_TEXT);
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"catalog" | "studio">("catalog");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeVoiceId, setActiveVoiceId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<{ voiceName: string; ms: number; cached: boolean } | null>(null);
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!loadingId) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - t0) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [loadingId]);

  const audition = async (v: VoiceDto) => {
    // If already playing this voice, stop it
    if (activeVoiceId === v.id && isPlaying && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
      return;
    }
    // Prevent concurrent GPU synthesis while another Mimvox voice is generating
    if (loadingId) return;

    setLoadingId(v.id);
    setErr(null);
    try {
      const trimmed = sampleText.trim();
      const voiceLang = (v.language || "vi").toLowerCase();
      // If user left the default Vietnamese sentence untouched and clicks an EN/JA/ZH/KO voice, auto-pick a natural phrase in that voice's language
      const textToSpeak =
        !trimmed || (trimmed === DEFAULT_VI_TEXT && !voiceLang.startsWith("vi"))
          ? defaultTextForLang(voiceLang)
          : trimmed;

      const res = await api.previewVoice({ voice: v.id, language: voiceLang, text: textToSpeak });
      setActiveVoiceId(v.id);
      setLastMeta({
        voiceName: v.name,
        ms: res.elapsedMs ?? 0,
        cached: Boolean(res.cached),
      });

      // Force reload/play even if the cached audioUrl is identical to the previous one
      if (audioUrl === res.audioUrl && audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        setAudioUrl(res.audioUrl);
        requestAnimationFrame(() => {
          if (audioRef.current) {
            audioRef.current.load();
            audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
          }
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingId(null);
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
            Kết nối trực tiếp với Voice Studio cục bộ tại <code className="font-mono text-[#5E4FF5]">{url}</code> — nghe thử nhanh (bỏ qua Whisper), clone giọng & đổi giọng 1-click (~3s).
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

      {/* Mode 2: Full Embedded Voice Studio */}
      {online && mode === "studio" ? (
        <div className="studio-card rounded-[20px] overflow-hidden w-full">
          <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
            <span>Voice Studio Workspace ({url}) — Sau khi thêm/clone giọng mới, bấm Làm mới để cập nhật ngay vào kho giọng.</span>
            <div className="flex items-center gap-3">
              <a href={url} target="_blank" rel="noreferrer" className="text-[#5E4FF5] font-semibold hover:underline">
                Mở toàn màn hình ↗
              </a>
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
          </div>
          <iframe src={url} title="Voice Studio Workspace" className="w-full h-[740px] bg-white border-0" />
        </div>
      ) : (
        <>
          {/* Audition Text Box + Live Synthesis Status + WAV Download */}
          <div className="studio-card rounded-[20px] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[12.5px] font-bold text-[var(--text-primary)]">Câu đọc thử (Audition & Export WAV)</label>
              <div className="flex items-center gap-3 text-[12px]">
                {loadingId && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#5E4FF5]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang tổng hợp giọng ({elapsedSec.toFixed(1)}s)...
                  </span>
                )}
                {!loadingId && lastMeta && (
                  <span className="text-[var(--text-muted)] font-mono text-[11.5px]">
                    {lastMeta.voiceName} · {lastMeta.cached ? "Cache (<0.1s)" : `${(lastMeta.ms / 1000).toFixed(1)}s`}
                  </span>
                )}
                {audioUrl && (
                  <a
                    href={`${audioUrl}?download=1`}
                    download
                    className="font-bold text-[#5E4FF5] inline-flex items-center gap-1 hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải .wav
                  </a>
                )}
              </div>
            </div>
            <input
              type="text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 focus:bg-white dark:focus:bg-[#1C213D] text-[13px]"
            />
            {audioUrl && (
              <audio
                ref={audioRef}
                src={audioUrl}
                controls
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                className="w-full h-10 mt-1"
              />
            )}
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
            {filtered.map((v) => {
              const isCardLoading = loadingId === v.id;
              const isCardPlaying = activeVoiceId === v.id && isPlaying;
              return (
                <div
                  key={v.id}
                  className={`studio-card rounded-[18px] p-3.5 flex items-center justify-between gap-3 transition ${
                    isCardPlaying ? "!border-[#5E4FF5] ring-2 ring-[#5E4FF5]/15" : "hover:border-[#5E4FF5]/35"
                  }`}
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
                          v.isMimvox ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#E6F7EE] text-[#0B6B43]"
                        }`}
                      >
                        {v.isMimvox ? "Mimvox Clone" : "Commercial"}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(loadingId) && !isCardLoading}
                    onClick={() => audition(v)}
                    className={`h-9 px-3 rounded-xl text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 transition disabled:opacity-45 ${
                      isCardPlaying
                        ? "bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA]"
                        : "studio-gradient text-white"
                    }`}
                  >
                    {isCardLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {elapsedSec.toFixed(0)}s
                      </>
                    ) : isCardPlaying ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        Dừng
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        Nghe thử
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
