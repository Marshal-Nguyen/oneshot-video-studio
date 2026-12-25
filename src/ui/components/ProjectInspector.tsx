import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Download,
  ExternalLink,
  FolderArchive,
  Maximize2,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ProjectDto, VariantDto } from "../lib/api";

type SafeZoneMode = "off" | "tiktok" | "reels" | "shorts";

interface Props {
  project: ProjectDto | null;
  selectedVariantId: string | null;
  onSelectVariant: (id: string) => void;
  onOpenVoiceSwap: (variant: VariantDto) => void;
  onToggleApprove: (variant: VariantDto) => void;
  onOpenConcat: (variant: VariantDto) => void;
  onAnnounce: (msg: string) => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export const ProjectInspector: React.FC<Props> = ({
  project,
  selectedVariantId,
  onSelectVariant,
  onOpenVoiceSwap,
  onToggleApprove,
  onOpenConcat,
  onAnnounce,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [audioMix, setAudioMix] = useState<"full" | "clean">("full");
  const [safeZone, setSafeZone] = useState<SafeZoneMode>("off");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [compareOpen, setCompareOpen] = useState(false);

  const variants = project?.variants ?? [];
  const activeVariant =
    variants.find((v) => v.id === selectedVariantId) ??
    variants.find((v) => v.status === "done") ??
    variants[0] ??
    null;

  const videoSrc =
    audioMix === "clean" && activeVariant?.urls.finalClean
      ? activeVariant.urls.finalClean
      : activeVariant?.urls.finalFull ?? null;

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setAudioMix("full");
  }, [activeVariant?.id]);

  const switchAudioMix = (next: "full" | "clean") => {
    if (next === audioMix) return;
    const vid = videoRef.current;
    const t = vid?.currentTime ?? 0;
    const wasPlaying = vid ? !vid.paused : false;
    setAudioMix(next);
    onAnnounce(`Switched preview to ${next === "full" ? "Full mix" : "Clean mix"} audio.`);
    requestAnimationFrame(() => {
      const v2 = videoRef.current;
      if (!v2) return;
      const onLoaded = () => {
        v2.currentTime = t;
        if (wasPlaying) v2.play().catch(() => {});
        v2.removeEventListener("loadedmetadata", onLoaded);
      };
      v2.addEventListener("loadedmetadata", onLoaded);
    });
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      vid.pause();
      setPlaying(false);
    }
  };

  if (!project) {
    return (
      <aside
        aria-label="Project Preview"
        className="w-full studio-card rounded-[24px] p-5 flex flex-col items-center justify-center text-center min-h-[420px]"
      >
        <div className="w-12 h-12 rounded-2xl bg-[#EFEFFE] text-[#4338CA] flex items-center justify-center mb-3">
          <Sparkles className="w-6 h-6" />
        </div>
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Project Preview (9:16)</h2>
        <p className="text-[13px] text-[var(--text-muted)] mt-1 max-w-[240px]">
          Chọn một dự án ở danh sách bên trái hoặc gọi MCP từ Claude / Gemini / ChatGPT để xem trước video dọc.
        </p>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Project Preview"
      className="w-full flex flex-col gap-3.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg studio-gradient text-white flex items-center justify-center shrink-0">
            <Play className="w-3.5 h-3.5 fill-current" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">Project Preview</h2>
            <p className="text-[12px] text-[var(--text-muted)] truncate">
              {activeVariant ? `${activeVariant.resolution} · ${activeVariant.lufs?.outputI ?? -14} LUFS` : project.name}
            </p>
          </div>
        </div>
        {variants.length > 1 && (
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="h-8.5 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[#EFEFFE] inline-flex items-center gap-1.5 transition"
            aria-label="Compare variants side by side"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            A/B
          </button>
        )}
      </div>

      {/* True 9:16 Portrait Phone-Frame Video Player */}
      <div className="flex flex-col items-center bg-[#141626] rounded-2xl p-2.5">
        <div className="relative w-full max-w-[205px] aspect-[9/16] rounded-xl overflow-hidden bg-black shadow-lg">
          {videoSrc ? (
            <video
              ref={videoRef}
              src={videoSrc}
              poster={activeVariant?.urls.cover ?? undefined}
              muted={muted}
              playsInline
              onClick={togglePlay}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onEnded={() => setPlaying(false)}
              className="w-full h-full object-cover cursor-pointer"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-[#A5ACC9] text-[12px] p-4 text-center">
              <Sparkles className="w-6 h-6 mb-2 opacity-70" />
              {activeVariant?.status === "failed" ? "Biến thể lỗi" : "Đang dựng video 9:16..."}
            </div>
          )}

          {/* Platform Safe-Zone Overlay (pointer-events-none) */}
          {safeZone !== "off" && (
            <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
              <div className="absolute top-0 inset-x-0 h-[11.5%] bg-rose-500/25 border-b border-dashed border-rose-300/90 flex items-end justify-center pb-0.5">
                <span className="text-[9px] font-mono text-white/95 uppercase">{safeZone} top</span>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-[23.5%] bg-rose-500/25 border-t border-dashed border-rose-300/90 flex items-start justify-center pt-0.5">
                <span className="text-[9px] font-mono text-white/95 uppercase">caption / ui zone</span>
              </div>
              <div className="absolute right-0 top-[56%] bottom-[23.5%] w-[12%] bg-amber-400/25 border-l border-dashed border-amber-300/90" />
            </div>
          )}

          {videoSrc && !playing && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Play video"
              className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm transition"
            >
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </button>
          )}
        </div>

        {/* Scrubber & Transport */}
        <div className="w-full mt-2.5 flex items-center gap-2 text-[#E8EAF6]">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!videoSrc}
            aria-label={playing ? "Pause video" : "Play video"}
            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center disabled:opacity-40"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
          </button>
          <span className="text-[11.5px] font-mono tabular-nums text-[#A5ACC9] whitespace-nowrap shrink-0">
            {formatTime(currentTime)} / {formatTime(duration || activeVariant?.durationSeconds || 0)}
          </span>
          <input
            type="range"
            aria-label="Seek video"
            min={0}
            max={duration || activeVariant?.durationSeconds || 15}
            step={0.1}
            value={currentTime}
            disabled={!videoSrc}
            onChange={(e) => {
              const t = Number(e.target.value);
              setCurrentTime(t);
              if (videoRef.current) videoRef.current.currentTime = t;
            }}
            className="flex-1 accent-[#6366F1] h-1.5 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Safe-Zone + Full/Clean Audio Controls */}
      <div className="grid grid-cols-2 gap-2">
        <div role="radiogroup" aria-label="Platform safe-zone overlay" className="bg-[var(--bg-subtle)] p-1 rounded-xl flex items-center justify-between gap-0.5">
          {(["off", "tiktok", "reels"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={safeZone === mode}
              onClick={() => {
                setSafeZone(mode);
                onAnnounce(`Safe zone set to ${mode}.`);
              }}
              className={`flex-1 h-8 rounded-lg text-[11px] font-semibold capitalize transition ${
                safeZone === mode ? "bg-[var(--bg-surface)] text-[#4338CA] shadow-xs" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {mode === "off" ? "No Grid" : mode}
            </button>
          ))}
        </div>

        <div role="radiogroup" aria-label="Audio mix preview" className="bg-[var(--bg-subtle)] p-1 rounded-xl flex items-center gap-0.5">
          <button
            type="button"
            role="radio"
            aria-checked={audioMix === "full"}
            onClick={() => switchAudioMix("full")}
            className={`flex-1 h-8 rounded-lg text-[11px] font-semibold transition ${
              audioMix === "full" ? "bg-[var(--bg-surface)] text-[#4338CA] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            Full Mix
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={audioMix === "clean"}
            disabled={!activeVariant?.urls.finalClean}
            onClick={() => switchAudioMix("clean")}
            className={`flex-1 h-8 rounded-lg text-[11px] font-semibold transition disabled:opacity-40 ${
              audioMix === "clean" ? "bg-[var(--bg-surface)] text-[#4338CA] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            Clean VO
          </button>
        </div>
      </div>

      {/* Variants (Vertical 9:16 Mini-Cards) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">Variants ({variants.length})</h3>
          {activeVariant && (
            <button
              type="button"
              onClick={() => onToggleApprove(activeVariant)}
              className={`h-8 px-2.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 transition ${
                activeVariant.approved
                  ? "bg-[#FEF3C7] text-[#92400E]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] hover:bg-[#EFEFFE]"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${activeVariant.approved ? "fill-current" : ""}`} />
              {activeVariant.approved ? "Approved" : "Approve"}
            </button>
          )}
        </div>
        <div role="radiogroup" aria-label="Variants" className="grid grid-cols-3 gap-2">
          {variants.map((v) => {
            const selected = activeVariant?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectVariant(v.id)}
                className={`group rounded-xl p-1.5 text-left transition border-2 ${
                  selected
                    ? "border-[#4F46E5] bg-[#EFEFFE]/60 dark:bg-[#4F46E5]/15"
                    : "border-[var(--border-hairline)] hover:border-[var(--border-control)] bg-[var(--bg-subtle)]"
                }`}
              >
                <div className="relative aspect-[9/16] rounded-lg overflow-hidden bg-[#141626] mb-1">
                  {v.urls.cover ? (
                    <img src={v.urls.cover} alt={v.variantKey} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] text-[#A5ACC9]">{v.status}</div>
                  )}
                  {selected && (
                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#4F46E5] text-white flex items-center justify-center shadow">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                  {v.swapTier && (
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[#6EE7B7] text-[9px] font-mono">
                      v{v.versionNum}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">{v.variantKey}</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">{v.styleId}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Variant Voice & Script Info */}
      {activeVariant && (
        <div className="rounded-xl bg-[var(--bg-subtle)] p-2.5 border border-[var(--border-hairline)] text-[12px]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 truncate">
              <Mic className="w-3.5 h-3.5 text-[#4F46E5]" />
              {activeVariant.voiceUsed ?? "No Voice"}
            </span>
            {activeVariant.lufs?.outputI != null && (
              <span className="px-2 py-0.5 rounded-full bg-[#E6F6EE] text-[#0B6B43] text-[11px] font-mono font-semibold inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {activeVariant.lufs.outputI} LUFS
              </span>
            )}
          </div>
          {activeVariant.script && (
            <p className="text-[12px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">{activeVariant.script}</p>
          )}
        </div>
      )}

      {/* Exports & 1-Click Voice Swap (2-line Pro Action Grid matching mockup!) */}
      {activeVariant && (
        <div className="space-y-2.5">
          <div className="h-9 rounded-xl bg-gradient-to-r from-[#EEEFFE] via-[#F2EEFF] to-[#EEEFFE] dark:bg-[#252A4A] text-[#5E4FF5] dark:text-[#C7D2FE] text-[12.5px] font-bold flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Quick Actions
          </div>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={activeVariant.urls.finalFull ? `${activeVariant.urls.finalFull}?download=1` : "#"}
              aria-disabled={!activeVariant.urls.finalFull}
              className={`h-13 px-2.5 rounded-2xl border border-[var(--border-subtle)] bg-white dark:bg-[#1B203B] hover:border-[#5E4FF5]/45 hover:bg-[#F7F7FF] dark:hover:bg-[#24294A] flex items-center gap-2 transition shadow-2xs ${
                !activeVariant.urls.finalFull ? "opacity-40 pointer-events-none" : ""
              }`}
            >
              <span className="w-8 h-8 rounded-xl bg-[#EEEFFE] dark:bg-[#272D54] text-[#5E4FF5] flex items-center justify-center shrink-0">
                <Download className="w-4 h-4" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[12px] font-bold text-[var(--text-primary)]">Download</span>
                <span className="block text-[10.5px] text-[var(--text-muted)] truncate">(final-full.mp4)</span>
              </span>
            </a>

            <a
              href={activeVariant.urls.finalClean ? `${activeVariant.urls.finalClean}?download=1` : "#"}
              aria-disabled={!activeVariant.urls.finalClean}
              className={`h-13 px-2.5 rounded-2xl border border-[var(--border-subtle)] bg-white dark:bg-[#1B203B] hover:border-[#10B981]/45 hover:bg-[#F2FBF7] dark:hover:bg-[#064E3B]/35 flex items-center gap-2 transition shadow-2xs ${
                !activeVariant.urls.finalClean ? "opacity-40 pointer-events-none" : ""
              }`}
            >
              <span className="w-8 h-8 rounded-xl bg-[#E6F7EE] dark:bg-[#064E3B]/70 text-[#059669] flex items-center justify-center shrink-0">
                <Download className="w-4 h-4" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[12px] font-bold text-[var(--text-primary)]">Download</span>
                <span className="block text-[10.5px] text-[var(--text-muted)] truncate">(final-clean.mp4)</span>
              </span>
            </a>

            {activeVariant.hasConcatProject ? (
              <div className="flex gap-1.5">
                <a
                  href={`${activeVariant.urls.concatZip}?download=1`}
                  className="flex-1 min-w-0 h-13 px-2.5 rounded-2xl border border-[var(--border-subtle)] bg-white dark:bg-[#1B203B] hover:border-[#5E4FF5]/45 hover:bg-[#F7F7FF] flex items-center gap-2 transition shadow-2xs"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#EEEFFE] dark:bg-[#272D54] text-[#5E4FF5] flex items-center justify-center shrink-0">
                    <FolderArchive className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[11.5px] font-bold text-[var(--text-primary)] truncate">Concat</span>
                    <span className="block text-[10px] text-[var(--text-muted)] truncate">(.zip)</span>
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => onOpenConcat(activeVariant)}
                  title="Mở trực tiếp trong Concat.app"
                  aria-label="Open in Concat.app"
                  className="w-10 h-13 rounded-2xl border border-[var(--border-subtle)] bg-white dark:bg-[#1B203B] hover:border-[#5E4FF5]/45 hover:bg-[#F7F7FF] flex items-center justify-center text-[#5E4FF5] transition shadow-2xs shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="h-13 px-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)] flex items-center justify-center">
                FFmpeg Direct
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenVoiceSwap(activeVariant)}
              disabled={activeVariant.status !== "done"}
              className="h-13 px-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4338CA] bg-gradient-to-br from-[#F4F2FF] to-[#EAE8FF] dark:from-[#26235C] dark:to-[#1E1B4B] hover:from-[#ECE9FF] hover:to-[#E0DCFF] text-left flex items-center gap-2 transition shadow-[0_6px_16px_-8px_rgba(94,79,245,0.45)] disabled:opacity-40"
            >
              <span className="w-8 h-8 rounded-xl studio-gradient text-white flex items-center justify-center shrink-0">
                <Mic className="w-4 h-4" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[12px] font-extrabold text-[#4338CA] dark:text-[#DDD6FE]">Swap Voice</span>
                <span className="block text-[10.5px] font-semibold text-[#6D28D9]/80 dark:text-[#C4B5FD]">(~3s)</span>
              </span>
            </button>
          </div>
        </div>
      )}

      {/* A/B Side-by-Side Compare Modal (Portaled to document.body so it centers full-viewport!) */}
      {compareOpen &&
        variants.length > 1 &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Side by side variant comparison"
            className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setCompareOpen(false)}
          >
            <div
              className="bg-[var(--bg-surface)] rounded-[24px] border border-[var(--border-subtle)] p-5 max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-[16px] font-extrabold text-[var(--text-primary)]">So sánh biến thể ({project.name})</h3>
                <button
                  type="button"
                  onClick={() => setCompareOpen(false)}
                  className="h-9 px-3.5 rounded-xl border border-[var(--border-control)] text-[13px] font-semibold hover:bg-[var(--bg-subtle)]"
                >
                  Đóng
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {variants.map((v) => (
                  <div key={v.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 flex flex-col items-center">
                    <div className="w-full max-w-[205px] aspect-[9/16] rounded-xl overflow-hidden bg-[#141626] mb-2.5 shadow-md">
                      {v.urls.finalFull && (
                        <video
                          src={v.urls.finalFull}
                          poster={v.urls.cover ?? undefined}
                          preload="metadata"
                          controls
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="w-full text-center">
                      <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">{v.variantKey}</div>
                      <div className="text-[12px] text-[var(--text-muted)] truncate">
                        {v.styleId} · {v.voiceUsed ?? "No voice"} · {v.lufs?.outputI ?? -14} LUFS
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </aside>
  );
};
