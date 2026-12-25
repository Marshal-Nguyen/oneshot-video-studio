import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Film, Sparkles, Upload, X } from "lucide-react";
import { api, type StyleDto, type VoiceDto } from "../lib/api";

interface Props {
  open: boolean;
  styles: StyleDto[];
  voices: VoiceDto[];
  initialStyleId?: string | null;
  onClose: () => void;
  onCreated: (projectId: string) => void;
}

export const NewProjectModal: React.FC<Props> = ({ open, styles, voices, initialStyleId, onClose, onCreated }) => {
  const [product, setProduct] = useState("");
  const [projectName, setProjectName] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePath, setSourcePath] = useState("");
  const [selectedStyles, setSelectedStyles] = useState<string[]>(initialStyleId ? [initialStyleId] : ["creator-reel-editorial"]);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceId, setVoiceId] = useState<string>(voices[0]?.id ?? "");
  const [script, setScript] = useState("");
  const [cutout, setCutout] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleStyle = (id: string) => {
    setSelectedStyles((prev) => (prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      if (sourceFile) form.append("sourceFile", sourceFile);
      else if (sourcePath.trim()) form.append("sourcePath", sourcePath.trim());
      else throw new Error("Hãy tải lên hoặc nhập đường dẫn video one-shot gốc.");

      form.append("product", product.trim() || "Featured Product");
      if (projectName.trim()) form.append("projectName", projectName.trim());
      form.append("styles", selectedStyles.join(","));
      if (voiceFile) form.append("voiceFileUpload", voiceFile);
      else if (voiceId) form.append("voiceId", voiceId);
      if (script.trim()) form.append("script", script.trim());
      form.append("commercialUse", "false");
      form.append("cutout", String(cutout));

      const res = await api.createProject(form);
      onCreated(res.projectId);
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
      aria-label="Create new video project"
      className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-hairline)] shadow-2xl max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl studio-gradient text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">Tạo Dự Án Video Mới</h2>
              <p className="text-[12px] text-[var(--text-muted)]">Đưa 1 video one-shot → xuất đa phong cách 9:16 chuẩn -14 LUFS</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" className="w-9 h-9 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Tên sản phẩm *</label>
              <input
                type="text"
                required
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder="VD: Peptide Eye Concentrate"
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Tên dự án (tuỳ chọn)</label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="VD: Skincare IG Reels — Đợt 1"
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px]"
              />
            </div>
          </div>

          {/* Source Video */}
          <div className="space-y-2">
            <label className="block text-[12px] font-semibold text-[var(--text-secondary)]">Video One-Shot gốc (.mp4 / .mov) *</label>
            <label className="flex items-center gap-3 p-3.5 rounded-xl border-2 border-dashed border-[var(--border-control)] cursor-pointer hover:bg-[var(--bg-subtle)]">
              <Film className="w-5 h-5 text-[#4F46E5] shrink-0" />
              <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                {sourceFile ? sourceFile.name : "Bấm chọn file video từ máy..."}
              </span>
              <input type="file" accept="video/*" className="sr-only" onChange={(e) => setSourceFile(e.target.files?.[0] ?? null)} />
            </label>
            <input
              type="text"
              value={sourcePath}
              onChange={(e) => setSourcePath(e.target.value)}
              placeholder="Hoặc dán đường dẫn tuyệt đối trên máy: /Users/.../oneshot.mp4"
              className="w-full h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[12px] font-mono"
            />
          </div>

          {/* Multi-Style Picker */}
          <div>
            <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-2">
              Chọn phong cách edit ({selectedStyles.length} đã chọn)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {styles.map((s) => {
                const active = selectedStyles.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleStyle(s.id)}
                    className={`p-2.5 rounded-xl border-2 text-left transition ${
                      active
                        ? "border-[#4F46E5] bg-[#EFEFFE]/70 dark:bg-[#4F46E5]/15"
                        : "border-[var(--border-hairline)] hover:border-[var(--border-control)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-bold text-[var(--text-primary)] truncate" title={s.name}>
                        {s.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                          s.engine === "hyperframes" ? "bg-[#E7F0FE] text-[#1D4ED8]" : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                        }`}
                      >
                        {s.engine === "hyperframes" ? "HF Pro" : s.isCustom ? "Custom" : "Remotion"}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">{s.recommendedChannels.join(" · ")}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Script & Voice */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Giọng Voice Studio</label>
              <select
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px]"
              >
                <option value="">— Tự chọn giọng phù hợp —</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.language})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Hoặc file giọng thu sẵn (.wav/.mp3)</label>
              <label className="h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] flex items-center gap-2 cursor-pointer text-[12px] truncate">
                <Upload className="w-4 h-4 text-[#4F46E5] shrink-0" />
                <span className="truncate">{voiceFile ? voiceFile.name : "Tải file audio..."}</span>
                <input type="file" accept="audio/*" className="sr-only" onChange={(e) => setVoiceFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">Kịch bản lời thoại (Script)</label>
            <textarea
              rows={3}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="VD: Thật ra hồi đầu mình khá ngại kem mắt, vì sợ bí da với cay mắt. Nhưng tuýp này chấm 3 hạt nhỏ xíu dưới mí, vỗ nhẹ vài giây là thấm ráo luôn."
              className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] p-3 text-[13px]"
            />
          </div>

          <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
            <input type="checkbox" checked={cutout} onChange={(e) => setCutout(e.target.checked)} className="accent-[#4F46E5]" />
            <span>Tách nền AI (đặt chữ lớn phía sau đầu nhân vật — dùng cho clip quay góc rộng)</span>
          </label>

          {error && <div className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-3 text-[12px] font-medium">{error}</div>}
        </div>

        <div className="px-6 py-4 border-t border-[var(--border-hairline)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl border border-[var(--border-control)] text-[13px] font-semibold">
            Huỷ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-10 px-5 rounded-xl studio-gradient text-white text-[13px] font-semibold shadow-sm disabled:opacity-50"
          >
            {submitting ? "Đang đưa vào hàng đợi..." : `Bắt đầu dựng (${selectedStyles.length} biến thể)`}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
};
