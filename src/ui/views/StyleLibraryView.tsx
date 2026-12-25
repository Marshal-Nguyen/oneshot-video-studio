import React, { useState } from "react";
import { Check, Copy, Play, Plus, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { api, type StyleDto } from "../lib/api";

interface Props {
  styles: StyleDto[];
  onRefresh: () => void;
  onUseStyle: (styleId: string) => void;
}

const STYLE_ACCENTS: Record<string, { bg: string; accent: string }> = {
  "creator-reel-editorial": { bg: "from-[#2D241E] to-[#1A1512]", accent: "#FAE67A" },
  "high-energy-morph": { bg: "from-[#0B0B10] to-[#241210]", accent: "#FF4F1A" },
  "quiet-luxury": { bg: "from-[#2A241E] to-[#1B1714]", accent: "#E5C992" },
  "apple-minimalist": { bg: "from-[#1E293B] to-[#0F172A]", accent: "#38BDF8" },
  "real-native-ugc": { bg: "from-[#1F2937] to-[#111827]", accent: "#F8FAFC" },
  "warm-analog-film": { bg: "from-[#3B2A1E] to-[#1D140E]", accent: "#F2C58E" },
  "clean-clinical": { bg: "from-[#0F2929] to-[#0B1726]", accent: "#14B8A6" },
  "bold-editorial-zine": { bg: "from-[#122B7A] to-[#0B0F19]", accent: "#DCF93E" },
  "blueprint-xray": { bg: "from-[#0B3894] to-[#09152C]", accent: "#38BDF8" },
  "kinetic-launch": { bg: "from-[#18181B] to-[#09090B]", accent: "#FAFAFA" },
};

export const StyleLibraryView: React.FC<Props> = ({ styles, onRefresh, onUseStyle }) => {
  const [filterEngine, setFilterEngine] = useState<"all" | "hyperframes" | "remotion" | "custom">("all");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reverseOpen, setReverseOpen] = useState(false);
  const [revFile, setRevFile] = useState<File | null>(null);
  const [revName, setRevName] = useState("");
  const [revLoading, setRevLoading] = useState(false);
  const [revResult, setRevResult] = useState<Record<string, unknown> | null>(null);
  const [revError, setRevError] = useState<string | null>(null);

  const filtered = styles.filter((s) => {
    if (filterEngine === "hyperframes") return s.engine === "hyperframes";
    if (filterEngine === "remotion") return s.engine === "remotion" && !s.isCustom;
    if (filterEngine === "custom") return s.isCustom;
    return true;
  });

  const copyPrompt = (s: StyleDto) => {
    const prompt = `Dùng MCP oneshot-video-studio, gọi create_video_batch với phong cách "${s.id}" cho video one-shot sản phẩm này, viết kịch bản review tiếng Việt tự nhiên rồi đẩy kết quả lên Studio Tool.`;
    navigator.clipboard.writeText(prompt).catch(() => {});
    setCopiedId(s.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revFile || !revName.trim()) return;
    setRevLoading(true);
    setRevError(null);
    setRevResult(null);
    try {
      const form = new FormData();
      form.append("file", revFile);
      form.append("styleName", revName.trim());
      form.append("save", "true");
      const res = await api.reverseStyle(form);
      setRevResult(res);
      onRefresh();
    } catch (err) {
      setRevError(err instanceof Error ? err.message : String(err));
    } finally {
      setRevLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold text-[var(--text-primary)] tracking-tight">Thư viện Video Mẫu (Style Library)</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {styles.length} phong cách dựng sẵn & học từ video viral — di chuột để xem mẫu chạy 9:16 (tắt tiếng), hoặc copy prompt gọi từ Claude / Gemini / ChatGPT.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReverseOpen(true)}
          className="h-10 px-4 rounded-xl studio-gradient text-white text-[13px] font-semibold inline-flex items-center gap-2 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Học Style từ Video Mẫu (/reverse-style)
        </button>
      </div>

      {/* Filter Bar */}
      <div role="tablist" aria-label="Filter styles by engine" className="inline-flex bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-1 rounded-xl gap-1">
        {(
          [
            { id: "all", label: `Tất cả (${styles.length})` },
            { id: "hyperframes", label: "HyperFrames Pro (Khuyên dùng)" },
            { id: "remotion", label: "Remotion Classic" },
            { id: "custom", label: "Custom (/reverse-style)" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filterEngine === tab.id}
            onClick={() => setFilterEngine(tab.id)}
            className={`h-9 px-3.5 rounded-lg text-[13px] font-semibold transition ${
              filterEngine === tab.id ? "studio-gradient text-white shadow-xs" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 9:16 Hover-to-Play Style Cards Grid (or crisp Empty State for Custom) */}
      {filtered.length === 0 ? (
        <div className="studio-card rounded-[22px] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#EFEFFE] dark:bg-[#252A4A] text-[#5E4FF5] mx-auto flex items-center justify-center">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
            {filterEngine === "custom" ? "Chưa có phong cách Custom (/reverse-style) nào" : "Không có phong cách khớp bộ lọc"}
          </h2>
          <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
            Tải lên 1 video TikTok hoặc IG Reels mẫu bất kỳ để hệ thống tự bóc tách bảng màu, nhịp cắt và bố cục thành preset dùng lại vĩnh viễn.
          </p>
          <button
            type="button"
            onClick={() => setReverseOpen(true)}
            className="h-10 px-4 rounded-xl studio-gradient text-white text-[13px] font-bold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Học Style đầu tiên từ Video Mẫu (/reverse-style)
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filtered.map((s) => {
          const fallback = STYLE_ACCENTS[s.id] ?? { bg: "from-[#1E1B4B] to-[#0F172A]", accent: s.recipe?.palette?.accent ?? "#818CF8" };
          const isHovered = hoveredId === s.id;
          return (
            <article
              key={s.id}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
            >
              {/* True 9:16 Sample Preview — Always shows crisp poster at rest, mounts/plays <video> cleanly on hover! */}
              <div
                className={`relative aspect-[9/16] w-full bg-gradient-to-br ${fallback.bg} overflow-hidden group`}
                onMouseEnter={() => setHoveredId(s.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === s.id ? null : prev))}
              >
                {s.samplePosterUrl ? (
                  <img
                    src={s.samplePosterUrl}
                    alt={`${s.name} sample preview`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                ) : !s.sampleVideoUrl ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center text-white/90">
                    <div
                      className="w-12 h-12 rounded-2xl mb-3 flex items-center justify-center border border-white/20"
                      style={{ backgroundColor: `${fallback.accent}22`, color: fallback.accent }}
                    >
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <div className="text-[16px] font-bold tracking-tight" style={{ color: fallback.accent }}>
                      {s.id}
                    </div>
                    <div className="text-[11px] text-white/70 mt-1">{s.footageToMotionRatio}</div>
                    <div className="mt-3 px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-mono">Hover preview ready after sample gen</div>
                  </div>
                ) : null}

                {s.sampleVideoUrl && (isHovered || !s.samplePosterUrl) && (
                  <video
                    src={s.sampleVideoUrl}
                    poster={s.samplePosterUrl ?? undefined}
                    autoPlay={isHovered}
                    muted
                    loop
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}

                {/* Engine & Status Badges */}
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1 pointer-events-none">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold shadow-xs ${
                      s.engine === "hyperframes"
                        ? "bg-[#E7F0FE] text-[#1D4ED8]"
                        : s.isCustom
                          ? "bg-[#FEF3C7] text-[#92400E]"
                          : "bg-white/90 text-[#18182B]"
                    }`}
                  >
                    {s.engine === "hyperframes" ? "HyperFrames Pro" : s.isCustom ? "Custom" : "Remotion"}
                  </span>
                  {s.sampleVideoUrl && (
                    <span className="px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-mono inline-flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 fill-current" />
                      9:16 Sample
                    </span>
                  )}
                </div>
              </div>

              {/* Card Details */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[14px] font-bold text-[var(--text-primary)] leading-snug">{s.name}</h3>
                    {s.isCustom && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteStyle(s.id);
                          onRefresh();
                        }}
                        aria-label={`Delete custom style ${s.id}`}
                        className="w-8 h-8 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-1 line-clamp-2 leading-relaxed">{s.vibe}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {s.recommendedChannels.slice(0, 3).map((ch) => (
                      <span key={ch} className="px-2 py-0.5 rounded-full bg-[#EFEFFE] text-[#4338CA] text-[11px] font-medium">
                        {ch}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => copyPrompt(s)}
                    className="h-9 px-2.5 rounded-xl border border-[var(--border-control)] hover:bg-[var(--bg-subtle)] text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5"
                  >
                    {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-[#0B6B43]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === s.id ? "Đã copy!" : "MCP Prompt"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseStyle(s.id)}
                    className="h-9 px-2.5 rounded-xl studio-gradient text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Dùng mẫu
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      )}

      {/* Reverse-Style Modal */}
      {reverseOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Learn style from reference video"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReverseOpen(false)}
        >
          <form
            onSubmit={handleReverseSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-hairline)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-bold text-[var(--text-primary)]">Học Style từ Video Mẫu (/reverse-style)</h2>
                <p className="text-[12px] text-[var(--text-muted)]">Tự động bóc tách bảng màu, nhịp cắt & LUFS để lưu thành preset mới</p>
              </div>
              <button type="button" onClick={() => setReverseOpen(false)} className="w-9 h-9 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Mã phong cách mới (không dấu) *</label>
              <input
                type="text"
                required
                value={revName}
                onChange={(e) => setRevName(e.target.value)}
                placeholder="VD: luxury-skincare-ref"
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px] font-mono"
              />
            </div>

            <label className="block border-2 border-dashed border-[var(--border-control)] rounded-2xl p-6 text-center cursor-pointer hover:bg-[var(--bg-subtle)]">
              <Upload className="w-6 h-6 mx-auto text-[#4F46E5] mb-2" />
              <div className="text-[13px] font-semibold">{revFile ? revFile.name : "Tải lên video TikTok / Reels mẫu (.mp4)"}</div>
              <input type="file" accept="video/*" className="sr-only" onChange={(e) => setRevFile(e.target.files?.[0] ?? null)} />
            </label>

            {revError && <div className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-3 text-[12px]">{revError}</div>}
            {revResult && (
              <div className="rounded-xl bg-[#E6F6EE] text-[#0B6B43] p-3 text-[12px] space-y-1">
                <div className="font-bold">✓ Đã lưu phong cách mới thành công!</div>
                <div>
                  Pacing: <b>{String(revResult.pacing)}</b> · {String(revResult.cutCount)} cuts · Audio: {String(revResult.audioLufs ?? "—")} LUFS
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReverseOpen(false)} className="h-10 px-4 rounded-xl border border-[var(--border-control)] text-[13px] font-semibold">
                Đóng
              </button>
              <button
                type="submit"
                disabled={revLoading || !revFile || !revName.trim()}
                className="h-10 px-5 rounded-xl studio-gradient text-white text-[13px] font-semibold disabled:opacity-40"
              >
                {revLoading ? "Đang bóc tách style..." : "Phân tích & Lưu Preset"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
