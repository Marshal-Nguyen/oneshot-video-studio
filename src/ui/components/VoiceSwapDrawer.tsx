import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Lock, Mic, Play, RefreshCw, Unlock, Upload, X, Zap } from "lucide-react";
import { api, type VariantDto, type VoiceDto } from "../lib/api";

interface Props {
  variant: VariantDto | null;
  voices: VoiceDto[];
  voiceStudioOnline: boolean;
  onClose: () => void;
  onSubmitted: (jobId: string) => void;
}

export const VoiceSwapDrawer: React.FC<Props> = ({ variant, voices, voiceStudioOnline, onClose, onSubmitted }) => {
  const [sourceTab, setSourceTab] = useState<"studio" | "upload">(voiceStudioOnline && voices.length > 0 ? "studio" : "upload");
  const [selectedVoice, setSelectedVoice] = useState<string>(voices[0]?.id ?? "");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [speed, setSpeed] = useState(1.0);
  const [mode, setMode] = useState<"auto" | "fast_remux" | "smart_resync">("auto");
  const [lockScript, setLockScript] = useState(true);
  const [script, setScript] = useState(variant?.script ?? "");
  const [allowNonCommercial, setAllowNonCommercial] = useState(true);
  const [auditioning, setAuditioning] = useState(false);
  const [auditionUrl, setAuditionUrl] = useState<string | null>(null);
  const [previewInfo, setPreviewInfo] = useState<{
    recommendedTier: "fast_remux" | "smart_resync";
    reason: string;
    estSeconds: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!variant) return;
    setScript(variant.script ?? "");
    setLockScript(true);
    setError(null);
    if (voiceStudioOnline && voices.length > 0) setSourceTab("studio");
  }, [variant?.id, voiceStudioOnline, voices.length]);

  useEffect(() => {
    if (voices.length > 0 && !selectedVoice) setSelectedVoice(voices[0].id);
  }, [voices, selectedVoice]);

  useEffect(() => {
    if (!variant) return;
    api
      .previewVoiceSwap(variant.id, { mode, script: lockScript ? undefined : script, language: "vi" })
      .then((res) => setPreviewInfo({ recommendedTier: res.recommendedTier, reason: res.reason, estSeconds: res.estSeconds }))
      .catch(() => {});
  }, [variant?.id, mode, lockScript, script]);

  if (!variant) return null;

  const chosenVoiceObj = voices.find((v) => v.id === selectedVoice);

  const handleAudition = async () => {
    if (!selectedVoice) return;
    setAuditioning(true);
    setError(null);
    try {
      const res = await api.previewVoice({ voice: selectedVoice, speed, language: chosenVoiceObj?.language ?? "vi" });
      setAuditionUrl(res.audioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuditioning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let res: { jobId: string };
      if (sourceTab === "upload") {
        if (!uploadFile) throw new Error("Hãy chọn file audio (.wav/.mp3/.m4a) để đổi giọng.");
        const form = new FormData();
        form.append("voiceFileUpload", uploadFile);
        form.append("mode", mode);
        if (!lockScript && script.trim()) form.append("script", script.trim());
        res = await api.swapVoice(variant.id, form);
      } else {
        if (!selectedVoice) throw new Error("Hãy chọn một giọng trong Voice Studio.");
        res = await api.swapVoice(variant.id, {
          mode,
          voice: selectedVoice,
          language: chosenVoiceObj?.language ?? "vi",
          speed,
          script: lockScript ? undefined : script.trim(),
          commercialUse: !allowNonCommercial,
        });
      }
      onSubmitted(res.jobId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Swap Voice"
      className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex justify-end"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-[var(--bg-surface)] h-full shadow-2xl border-l border-[var(--border-hairline)] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#4F46E5]" />
              Đổi giọng giữ thoại cũ
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Biến thể: <span className="font-semibold text-[var(--text-primary)]">{variant.variantKey}</span> · Tạo bản mới không ghi đè bản cũ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-9 h-9 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-secondary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Source Selector Tabs */}
          <div role="tablist" className="grid grid-cols-2 gap-1 bg-[var(--bg-subtle)] p-1 rounded-xl">
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === "studio"}
              onClick={() => setSourceTab("studio")}
              className={`h-9 rounded-lg text-[13px] font-semibold transition ${
                sourceTab === "studio" ? "bg-[var(--bg-surface)] text-[#4338CA] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              Voice Studio ({voices.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === "upload"}
              onClick={() => setSourceTab("upload")}
              className={`h-9 rounded-lg text-[13px] font-semibold transition ${
                sourceTab === "upload" ? "bg-[var(--bg-surface)] text-[#4338CA] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              Tải file ghi âm (.wav/.mp3)
            </button>
          </div>

          {sourceTab === "studio" ? (
            <div className="space-y-3">
              {!voiceStudioOnline && (
                <div className="rounded-xl bg-[#FEF3C7] text-[#92400E] p-3 text-[12px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Voice Studio (127.0.0.1:17493) đang tắt. Bạn có thể bật `./start.sh` hoặc chuyển sang tab Tải file ghi âm.</span>
                </div>
              )}
              <div>
                <label htmlFor="swap-voice-select" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                  Chọn giọng đọc mới
                </label>
                <div className="flex gap-2">
                  <select
                    id="swap-voice-select"
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px] text-[var(--text-primary)]"
                  >
                    {voices.length === 0 && <option value="">— Chưa có giọng (Voice Studio offline) —</option>}
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.language} · {v.engine}){v.isMimvox ? " [NC]" : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedVoice || auditioning}
                    onClick={handleAudition}
                    aria-label="Audition selected voice"
                    className="h-10 px-3 rounded-xl border border-[var(--border-control)] hover:bg-[var(--bg-subtle)] text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[#4F46E5]" />
                    {auditioning ? "..." : "Thử"}
                  </button>
                </div>
                {auditionUrl && <audio src={auditionUrl} controls autoPlay className="w-full h-9 mt-2" />}
              </div>

              <div>
                <div className="flex justify-between text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                  <span>Tốc độ đọc</span>
                  <span className="font-mono tabular-nums">{speed.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full accent-[#4F46E5]"
                />
              </div>

              {chosenVoiceObj?.isMimvox && (
                <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] p-2.5 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowNonCommercial}
                    onChange={(e) => setAllowNonCommercial(e.target.checked)}
                    className="mt-0.5 accent-[#4F46E5]"
                  />
                  <span>Cho phép dùng giọng Mimvox (PolyForm-NC — thử nghiệm nội bộ).</span>
                </label>
              )}
            </div>
          ) : (
            <label className="block border-2 border-dashed border-[var(--border-control)] rounded-2xl p-6 text-center cursor-pointer hover:bg-[var(--bg-subtle)] transition">
              <Upload className="w-6 h-6 mx-auto text-[#4F46E5] mb-2" />
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                {uploadFile ? uploadFile.name : "Chọn hoặc kéo thả file giọng (.wav, .mp3, .m4a)"}
              </div>
              <p className="text-[12px] text-[var(--text-muted)] mt-1">Tự động chuẩn hóa 48kHz & -14 LUFS</p>
              <input
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}

          {/* Script Lock / Edit */}
          <div className="rounded-xl border border-[var(--border-hairline)] p-3 bg-[var(--bg-subtle)]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">Lời thoại (Script)</span>
              <button
                type="button"
                onClick={() => setLockScript((v) => !v)}
                className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-control)] text-[11px] font-semibold inline-flex items-center gap-1"
              >
                {lockScript ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3 text-[#4F46E5]" />}
                {lockScript ? "Giữ thoại cũ" : "Đang sửa thoại"}
              </button>
            </div>
            <textarea
              rows={3}
              disabled={lockScript}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Lời thoại review sản phẩm..."
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] disabled:opacity-65"
            />
          </div>

          {/* 2-Tier Mode Selector */}
          <div role="radiogroup" aria-label="Voice swap mode" className="space-y-2">
            <div className="text-[12px] font-semibold text-[var(--text-secondary)]">Chế độ ghép giọng (2 tầng thông minh)</div>
            {(
              [
                { id: "auto", label: "Tự động (Khuyên dùng)", desc: "Tự chọn Fast Re-Mux (~3s) nếu khớp nhịp, hoặc Smart Re-Sync (~25s) nếu lệch > 10%." },
                { id: "fast_remux", label: "⚡ Fast Re-Mux (~3s)", desc: "Giữ nguyên video gốc (-c:v copy), căn nhịp nhẹ an toàn thanh điệu tiếng Việt." },
                { id: "smart_resync", label: "🔄 Smart Re-Sync (~25s)", desc: "Bắt lại khoảng thở voice mới và dựng lại nhịp cắt + phụ đề đồng bộ tuyệt đối." },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={mode === opt.id}
                onClick={() => setMode(opt.id)}
                className={`w-full text-left p-3 rounded-xl border-2 transition ${
                  mode === opt.id
                    ? "border-[#4F46E5] bg-[#EFEFFE]/55 dark:bg-[#4F46E5]/15"
                    : "border-[var(--border-hairline)] hover:border-[var(--border-control)]"
                }`}
              >
                <div className="text-[13px] font-bold text-[var(--text-primary)]">{opt.label}</div>
                <div className="text-[12px] text-[var(--text-muted)] mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>

          {/* Live Dry-Run Tier Preview */}
          {previewInfo && (
            <div
              className={`rounded-xl p-3 text-[12px] flex items-start gap-2 ${
                previewInfo.recommendedTier === "fast_remux"
                  ? "bg-[#E6F6EE] text-[#0B6B43]"
                  : "bg-[#FEF3C7] text-[#92400E]"
              }`}
            >
              {previewInfo.recommendedTier === "fast_remux" ? (
                <Zap className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold">
                  Dự kiến: {previewInfo.recommendedTier === "fast_remux" ? "Fast Re-Mux" : "Smart Re-Sync"} (~{previewInfo.estSeconds}s)
                </div>
                <div className="mt-0.5">{previewInfo.reason}</div>
              </div>
            </div>
          )}

          {error && <div className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-3 text-[12px] font-medium">{error}</div>}
          <div className="h-4 shrink-0" aria-hidden="true" />
        </div>

        {/* Footer CTA */}
        <div className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl border border-[var(--border-control)] text-[13px] font-semibold text-[var(--text-primary)]"
          >
            Huỷ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 h-11 rounded-xl studio-gradient text-white text-[13px] font-semibold shadow-sm disabled:opacity-50"
          >
            {submitting ? "Đang đưa vào hàng đợi..." : `Đổi giọng ngay (~${previewInfo?.estSeconds ?? 3}s)`}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
};
