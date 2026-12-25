import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, Play, RefreshCw } from "lucide-react";
import { api, type VoiceDto } from "../lib/api";

interface Props {
  voices: VoiceDto[];
  online: boolean;
  url: string;
  onRefresh: () => void;
}

export const VoiceStudioView: React.FC<Props> = ({ voices, online, url, onRefresh }) => {
  const [sampleText, setSampleText] = useState("Thật ra hồi đầu mình hơi ngại dùng thử, nhưng chạm nhẹ vài giây là thấy êm dịu và thấm ráo luôn.");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold text-[var(--text-primary)]">Voice Studio Integration</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Kết nối trực tiếp với Voice Studio cục bộ tại <code className="font-mono text-[#4338CA]">{url}</code> để nghe thử và đổi giọng 1-click.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-10 px-4 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[13px] font-semibold inline-flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          Làm mới danh sách
        </button>
      </div>

      {/* Status Banner */}
      {online ? (
        <div className="rounded-2xl bg-[#E6F6EE] text-[#0B6B43] p-4 flex items-center gap-3 text-[13px] font-semibold">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>Voice Studio đang hoạt động — phát hiện {voices.length} giọng sẵn sàng cho dựng video & Đổi giọng nhanh (~3s).</span>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FEF3C7] text-[#92400E] p-4 flex items-start gap-3 text-[13px]">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Voice Studio hiện chưa khởi động ({url})</div>
            <div className="mt-1">
              Mở thư mục <code className="font-mono">voice-studio</code> và chạy <code className="font-mono">./start.sh</code> để dùng TTS tiếng Việt/Anh tự động — hoặc bạn vẫn có thể tải file ghi âm sẵn (<code className="font-mono">.wav/.mp3</code>) trong ngăn kéo Đổi giọng.
            </div>
          </div>
        </div>
      )}

      {/* Audition Text Box */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
        <label className="block text-[12px] font-semibold text-[var(--text-secondary)]">Câu đọc thử (Audition Script)</label>
        <input
          type="text"
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          className="w-full h-10 px-3 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px]"
        />
        {audioUrl && <audio src={audioUrl} controls autoPlay className="w-full h-10 mt-2" />}
        {err && <div className="text-[12px] text-[#B91C1C] font-medium">{err}</div>}
      </div>

      {/* Voice Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {voices.map((v) => (
          <div
            key={v.id}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#4F46E5] shrink-0" />
                <span className="text-[14px] font-bold text-[var(--text-primary)] truncate">{v.name}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <span className="px-2 py-0.5 rounded-full bg-[#EFEFFE] text-[#4338CA] text-[11px] font-semibold">{v.language}</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-mono">{v.engine}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    v.isMimvox ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#E6F6EE] text-[#0B6B43]"
                  }`}
                >
                  {v.isMimvox ? "Nội bộ (NC)" : "Commercial"}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={playingId === v.id}
              onClick={() => audition(v)}
              className="h-10 px-3.5 rounded-xl studio-gradient text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {playingId === v.id ? "..." : "Nghe thử"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
