import React, { useEffect, useState } from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CustomStyleRecipe, StylePresetId } from "../styles/presets.js";

export interface StyledShot {
  startSec: number;
  playbackRate?: number;
  zoomFrom?: number;
  zoomTo?: number;
  objectPosition?: string;
  durationSec?: number;
}

export interface StyledCaptionCue {
  startSec: number;
  endSec: number;
  text: string;
  highlight?: string;
}

export interface StyledSpecItem {
  title: string;
  sub?: string;
  accent?: string;
}

export interface StyledVerdictCard {
  eyebrow?: string;
  title: string;
  sub?: string;
}

export interface StyledReelCopy {
  brandTag?: string;
  badge?: string;
  hookEyebrow?: string;
  hookHeadline?: string;
  hookHighlight?: string;
  hookSubline?: string;
  midLabel?: string;
  midSubline?: string;
  specs?: StyledSpecItem[];
  pointer?: {
    x: number; // 0..1 of frame width
    y: number; // 0..1 of video height
    tag: string;
    title: string;
    sub?: string;
  };
  metric?: {
    label: string;
    value: string;
    percent: number;
  };
  verdictCards?: StyledVerdictCard[];
  closingBrand?: string;
  closingSub?: string;
}

export interface StyledReelProps {
  styleId: StylePresetId;
  durationSeconds: number;
  sourceVideoUrl: string;
  stickerAssetUrl?: string | null;
  productName?: string;
  shots?: StyledShot[];
  copy?: StyledReelCopy;
  captions?: StyledCaptionCue[];
  customRecipe?: CustomStyleRecipe | null;
}

const FONTS = {
  sans: "'Plus Jakarta Sans', 'Be Vietnam Pro', -apple-system, sans-serif",
  display: "'Be Vietnam Pro', 'Plus Jakarta Sans', sans-serif",
  serifLuxury: "'Cormorant Garamond', 'Playfair Display', Georgia, serif",
  serifEditorial: "'Playfair Display', Georgia, serif",
  mono: "'JetBrains Mono', Menlo, monospace",
};

const AllFontsLoader: React.FC = () => {
  const [handle] = useState(() => delayRender("Load local styled-reel typography packs"));
  useEffect(() => {
    const sheets = [
      { id: "fonts-editorial-pack", href: staticFile("fonts/fonts.css") },
      { id: "fonts-6styles-pack", href: staticFile("fonts-6styles/fonts.css") },
    ];
    let pending = 0;
    const done = () => {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => continueRender(handle)).catch(() => continueRender(handle));
      } else {
        continueRender(handle);
      }
    };
    const onLoad = () => {
      pending--;
      if (pending <= 0) done();
    };
    for (const s of sheets) {
      if (!document.getElementById(s.id)) {
        pending++;
        const link = document.createElement("link");
        link.id = s.id;
        link.rel = "stylesheet";
        link.href = s.href;
        link.onload = onLoad;
        link.onerror = onLoad;
        document.head.appendChild(link);
      }
    }
    if (pending === 0) done();
  }, [handle]);
  return null;
};

function resolveFourShots(shots: StyledShot[] | undefined, durationInFrames: number, fps: number) {
  const safeShots: StyledShot[] =
    Array.isArray(shots) && shots.length > 0
      ? shots
      : [
          { startSec: 0.5, playbackRate: 1.0, zoomFrom: 1.0, zoomTo: 1.06 },
          { startSec: 4.5, playbackRate: 1.0, zoomFrom: 1.01, zoomTo: 1.07 },
          { startSec: 10.0, playbackRate: 0.95, zoomFrom: 1.0, zoomTo: 1.05 },
          { startSec: 15.0, playbackRate: 0.95, zoomFrom: 1.01, zoomTo: 1.05 },
        ];
  const pick = (i: number) => safeShots[Math.min(i, safeShots.length - 1)];

  // Derive beat cutpoints from explicit shot durations when 4+ shots are provided, else balanced ratios
  let b1 = Math.round(durationInFrames * 0.24);
  let b2 = Math.round(durationInFrames * 0.54);
  let b3 = Math.round(durationInFrames * 0.78);
  const b4 = durationInFrames;

  if (safeShots.length >= 4 && safeShots.every((s) => typeof s.durationSec === "number" && s.durationSec > 0.3)) {
    const sum = safeShots.slice(0, 4).reduce((a, b) => a + (b.durationSec ?? 0), 0);
    if (sum > 0) {
      b1 = Math.max(20, Math.round(((safeShots[0].durationSec ?? 2) / sum) * durationInFrames));
      b2 = Math.max(b1 + 20, Math.round((((safeShots[0].durationSec ?? 2) + (safeShots[1].durationSec ?? 2)) / sum) * durationInFrames));
      b3 = Math.max(
        b2 + 20,
        Math.min(
          durationInFrames - 20,
          Math.round((((safeShots[0].durationSec ?? 2) + (safeShots[1].durationSec ?? 2) + (safeShots[2].durationSec ?? 2)) / sum) * durationInFrames)
        )
      );
    }
  }

  return { s0: pick(0), s1: pick(1), s2: pick(2), s3: pick(3), b1, b2, b3, b4, durationInFrames, fps };
}

function renderInlineHighlight(
  text: string,
  highlight: string | undefined,
  highlightStyle: React.CSSProperties
): React.ReactNode {
  if (!highlight) return text;
  const idx = text.toLowerCase().indexOf(highlight.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span style={highlightStyle}>{text.slice(idx, idx + highlight.length)}</span>
      {text.slice(idx + highlight.length)}
    </>
  );
}

const FullBleedShot: React.FC<{
  src: string;
  shot: StyledShot;
  durationFrames: number;
  filter?: string;
  fadeInFrames?: number;
  defaultObjectPosition?: string;
}> = ({ src, shot, durationFrames, filter, fadeInFrames = 0, defaultObjectPosition = "50% 45%" }) => {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, Math.max(1, durationFrames)], [shot.zoomFrom ?? 1.01, shot.zoomTo ?? 1.07], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity =
    fadeInFrames > 0
      ? interpolate(frame, [0, fadeInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : 1;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <OffthreadVideo
        muted
        src={src}
        startFrom={Math.max(0, Math.round(shot.startSec * 30))}
        playbackRate={shot.playbackRate ?? 1.0}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: shot.objectPosition ?? defaultObjectPosition,
          transform: `scale(${zoom})`,
          filter,
        }}
      />
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   1. QUIET LUXURY / VOGUE EDITORIAL
   ══════════════════════════════════════════════════════════════════════════ */
const QuietLuxuryView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "SIGNATURE EDITION";

  const luxFilter = "sepia(0.08) saturate(0.92) contrast(1.04) brightness(1.01)";
  const introOpacity = interpolate(frame, [6, 22, Math.max(24, b1 - 16), Math.max(26, b1)], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const introY = interpolate(frame, [6, 26], [16, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const endVeil = interpolate(frame, [Math.max(0, b4 - 44), Math.max(1, b4 - 14)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#1A1613" }}>
      <Sequence from={0} durationInFrames={b1 + 14}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1 + 14} filter={luxFilter} />
      </Sequence>
      <Sequence from={Math.max(0, b1 - 12)} durationInFrames={b2 - b1 + 26}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={b2 - b1 + 26} filter={luxFilter} fadeInFrames={14} />
      </Sequence>
      <Sequence from={Math.max(0, b2 - 12)} durationInFrames={b3 - b2 + 26}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s2} durationFrames={b3 - b2 + 26} filter={luxFilter} fadeInFrames={14} />
      </Sequence>
      <Sequence from={Math.max(0, b3 - 12)} durationInFrames={b4 - b3 + 12}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={b4 - b3 + 12} filter={luxFilter} fadeInFrames={14} />
      </Sequence>

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(22,18,14,0.44) 0%, rgba(22,18,14,0) 24%, rgba(22,18,14,0) 68%, rgba(22,18,14,0.62) 100%)",
          pointerEvents: "none",
        }}
      />
      <div style={{ position: "absolute", inset: 38, border: "1px solid rgba(236, 223, 198, 0.45)", pointerEvents: "none" }} />

      <div
        style={{
          position: "absolute",
          top: 74,
          left: 72,
          right: 72,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: FONTS.sans,
          fontSize: 18,
          fontWeight: 500,
          letterSpacing: "0.26em",
          color: "rgba(248, 244, 236, 0.88)",
          textTransform: "uppercase",
        }}
      >
        <span>{copy.brandTag ?? product}</span>
        <span style={{ color: "#E5CFA3" }}>{copy.badge ?? "N° 01"}</span>
      </div>

      <div
        style={{
          position: "absolute",
          top: 132,
          left: 84,
          right: 84,
          textAlign: "center",
          opacity: introOpacity,
          transform: `translateY(${introY}px)`,
        }}
      >
        <div style={{ fontFamily: FONTS.sans, fontSize: 18, letterSpacing: "0.32em", color: "#E8D3A8", textTransform: "uppercase", marginBottom: 12 }}>
          {copy.hookEyebrow ?? product}
        </div>
        <div
          style={{
            fontFamily: FONTS.serifLuxury,
            fontStyle: "italic",
            fontWeight: 500,
            fontSize: 64,
            lineHeight: 1.08,
            color: "#FCF9F2",
            textShadow: "0 6px 28px rgba(15, 11, 8, 0.42)",
          }}
        >
          {copy.hookHeadline ?? "Tinh tế trong từng chi tiết"}
        </div>
      </div>

      {frame >= b1 + 20 && frame < b3 - 8 ? (
        <div
          style={{
            position: "absolute",
            top: 148,
            left: 80,
            right: 80,
            textAlign: "center",
            opacity: interpolate(frame, [b1 + 20, b1 + 36, Math.max(b1 + 38, b3 - 22), Math.max(b1 + 40, b3 - 8)], [0, 0.92, 0.92, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <span
            style={{
              fontFamily: FONTS.serifLuxury,
              fontStyle: "italic",
              fontSize: 38,
              color: "#F8F3E8",
              borderBottom: "1px solid rgba(232,211,168,0.55)",
              paddingBottom: 8,
            }}
          >
            {frame < b2 ? (copy.midLabel ?? "Cảm giác nhẹ nhàng — hoàn thiện tinh xảo") : (copy.midSubline ?? "Tự nhiên và khác biệt")}
          </span>
        </div>
      ) : null}

      {endVeil > 0.01 ? (
        <div
          style={{
            position: "absolute",
            inset: 38,
            background: `rgba(26, 21, 17, ${0.42 * endVeil})`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            opacity: endVeil,
          }}
        >
          <div style={{ width: 56, height: 1, background: "#E5CFA3", marginBottom: 22 }} />
          <div style={{ fontFamily: FONTS.serifLuxury, fontWeight: 500, fontSize: 62, letterSpacing: "0.14em", color: "#FAF6EE", textAlign: "center", padding: "0 40px" }}>
            {copy.closingBrand ?? copy.brandTag ?? product}
          </div>
          <div style={{ fontFamily: FONTS.sans, fontSize: 19, letterSpacing: "0.28em", color: "#E5CFA3", marginTop: 10, textTransform: "uppercase" }}>
            {copy.closingSub ?? copy.hookEyebrow ?? "SIGNATURE COLLECTION"}
          </div>
          <div style={{ width: 56, height: 1, background: "#E5CFA3", marginTop: 22 }} />
        </div>
      ) : null}

      {active ? (
        <div
          style={{
            position: "absolute",
            bottom: 205,
            left: 88,
            right: 88,
            textAlign: "center",
            fontFamily: FONTS.serifLuxury,
            fontWeight: 500,
            fontSize: 45,
            lineHeight: 1.28,
            color: "#FAF6EE",
            textShadow: "0 3px 18px rgba(10,8,6,0.7)",
          }}
        >
          {renderInlineHighlight(active.text, active.highlight, { fontStyle: "italic", color: "#F0D9A8", fontWeight: 600 })}
        </div>
      ) : null}

      <div style={{ position: "absolute", bottom: 38, left: 38, right: 38, height: 2, background: "rgba(255,255,255,0.14)" }}>
        <div style={{ width: `${(frame / Math.max(1, durationInFrames - 1)) * 100}%`, height: "100%", background: "#E5CFA3" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   2. APPLE / MINIMALIST STUDIO
   ══════════════════════════════════════════════════════════════════════════ */
const AppleMinimalistView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "Minimalist Edition";

  const cleanFilter = "contrast(1.03) saturate(1.02) brightness(1.02)";
  const pill1 = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 20, stiffness: 140 } });
  const summaryCard = spring({ frame: Math.max(0, frame - b2 - 8), fps, config: { damping: 20, stiffness: 140 } });

  const specs: StyledSpecItem[] =
    copy.specs && copy.specs.length > 0
      ? copy.specs.slice(0, 3)
      : [
          { title: "Thiết kế gọn tinh tế", sub: "Dùng mượt ngay từ lần đầu", accent: "#0071E3" },
          { title: "Hiệu quả rõ rệt", sub: "Gọn nhẹ, không cầu kỳ", accent: "#10B981" },
          { title: "Chuẩn dùng mỗi ngày", sub: "An toàn & bền bỉ", accent: "#6366F1" },
        ];

  const verdicts: StyledVerdictCard[] =
    copy.verdictCards && copy.verdictCards.length > 0
      ? copy.verdictCards.slice(0, 2)
      : [
          { eyebrow: "TRẢI NGHIỆM", title: copy.midLabel ?? "Gọn nhẹ tức thì" },
          { eyebrow: "KẾT QUẢ", title: copy.midSubline ?? "Sạch & tinh tế" },
        ];

  const glassStyle: React.CSSProperties = {
    background: "rgba(252, 252, 253, 0.80)",
    backdropFilter: "blur(24px)",
    WebkitBackdropFilter: "blur(24px)",
    border: "1px solid rgba(255, 255, 255, 0.72)",
    boxShadow: "0 14px 36px rgba(15, 23, 42, 0.14)",
  };

  return (
    <AbsoluteFill style={{ backgroundColor: "#F5F5F7" }}>
      <Sequence from={0} durationInFrames={b1 + 8}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1 + 8} filter={cleanFilter} />
      </Sequence>
      <Sequence from={b1} durationInFrames={b2 - b1 + 8}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={b2 - b1 + 8} filter={cleanFilter} fadeInFrames={8} />
      </Sequence>
      <Sequence from={b2} durationInFrames={b3 - b2 + 8}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s2} durationFrames={b3 - b2 + 8} filter={cleanFilter} fadeInFrames={8} />
      </Sequence>
      <Sequence from={b3} durationInFrames={b4 - b3}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={b4 - b3} filter={cleanFilter} fadeInFrames={8} />
      </Sequence>

      <div
        style={{
          position: "absolute",
          top: 92,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          transform: `translateY(${(1 - pill1) * -28}px)`,
          opacity: pill1,
        }}
      >
        <div style={{ ...glassStyle, borderRadius: 999, padding: "13px 28px", display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#0071E3" }} />
          <span style={{ fontFamily: FONTS.sans, fontWeight: 700, fontSize: 23, color: "#1D1D1F", letterSpacing: "-0.01em" }}>
            {copy.brandTag ?? product}
          </span>
          {copy.badge ? <span style={{ fontFamily: FONTS.sans, fontWeight: 500, fontSize: 21, color: "#6E6E73" }}>· {copy.badge}</span> : null}
        </div>
      </div>

      {frame < b1 ? (
        <div
          style={{
            position: "absolute",
            top: 174,
            left: 64,
            right: 64,
            textAlign: "center",
            opacity: interpolate(frame, [6, 18, Math.max(20, b1 - 12), Math.max(22, b1)], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          <div style={{ ...glassStyle, display: "inline-block", borderRadius: 26, padding: "20px 34px" }}>
            <div style={{ fontFamily: FONTS.sans, fontWeight: 700, fontSize: 44, lineHeight: 1.15, color: "#1D1D1F", letterSpacing: "-0.03em" }}>
              {copy.hookHeadline ?? "Tối giản. Chuẩn xác."}
            </div>
            {copy.hookSubline ? (
              <div style={{ fontFamily: FONTS.sans, fontWeight: 500, fontSize: 23, color: "#515154", marginTop: 6 }}>{copy.hookSubline}</div>
            ) : null}
          </div>
        </div>
      ) : null}

      {frame >= b1 && frame < b2 + 6 ? (
        <div
          style={{
            position: "absolute",
            top: 205,
            left: 56,
            display: "flex",
            flexDirection: "column",
            gap: 16,
            opacity: interpolate(frame, [Math.max(b1, b2 - 8), b2 + 6], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          {specs.map((item, idx) => {
            const prog = spring({ frame: Math.max(0, frame - b1 - 6 - idx * 14), fps, config: { damping: 18, stiffness: 150 } });
            const colors = ["#0071E3", "#10B981", "#6366F1"];
            return (
              <div
                key={idx}
                style={{
                  ...glassStyle,
                  borderRadius: 22,
                  padding: "18px 26px",
                  minWidth: 380,
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  opacity: prog,
                  transform: `translateX(${(1 - prog) * -36}px)`,
                }}
              >
                <div style={{ width: 12, height: 42, borderRadius: 99, background: item.accent ?? colors[idx % colors.length] }} />
                <div>
                  <div style={{ fontFamily: FONTS.sans, fontWeight: 700, fontSize: 30, color: "#1D1D1F", letterSpacing: "-0.02em" }}>{item.title}</div>
                  {item.sub ? <div style={{ fontFamily: FONTS.sans, fontWeight: 500, fontSize: 21, color: "#515154", marginTop: 2 }}>{item.sub}</div> : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {frame >= b2 ? (
        <div
          style={{
            position: "absolute",
            top: 198,
            left: 60,
            right: 60,
            display: "flex",
            gap: 16,
            opacity: summaryCard,
            transform: `translateY(${(1 - summaryCard) * 24}px)`,
          }}
        >
          {verdicts.map((vc, idx) => (
            <div key={idx} style={{ ...glassStyle, flex: 1, borderRadius: 24, padding: "22px 24px" }}>
              <div style={{ fontFamily: FONTS.sans, fontWeight: 600, fontSize: 19, color: "#0071E3" }}>{vc.eyebrow ?? `ĐIỂM 0${idx + 1}`}</div>
              <div style={{ fontFamily: FONTS.sans, fontWeight: 700, fontSize: 30, color: "#1D1D1F", marginTop: 6 }}>{vc.title}</div>
            </div>
          ))}
        </div>
      ) : null}

      {active ? (
        <div style={{ position: "absolute", bottom: 190, left: 60, right: 60, display: "flex", justifyContent: "center" }}>
          <div
            style={{
              ...glassStyle,
              background: "rgba(29, 29, 31, 0.78)",
              border: "1px solid rgba(255,255,255,0.18)",
              borderRadius: 24,
              padding: "16px 30px",
              maxWidth: 860,
              fontFamily: FONTS.sans,
              fontWeight: 600,
              fontSize: 34,
              lineHeight: 1.28,
              color: "#F5F5F7",
              textAlign: "center",
            }}
          >
            {renderInlineHighlight(active.text, active.highlight, { color: "#60A5FA", fontWeight: 700 })}
          </div>
        </div>
      ) : null}

      <div style={{ position: "absolute", bottom: 72, left: 260, right: 260, height: 5, borderRadius: 99, background: "rgba(255,255,255,0.35)", overflow: "hidden" }}>
        <div style={{ width: `${(frame / Math.max(1, durationInFrames - 1)) * 100}%`, height: "100%", background: "#FFFFFF" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   3. REAL NATIVE UGC / CREATOR DIARY
   ══════════════════════════════════════════════════════════════════════════ */
const RealNativeUgcView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const c1 = Math.max(15, Math.round(b1 * 0.52));

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      <Sequence from={0} durationInFrames={c1}>
        <FullBleedShot src={props.sourceVideoUrl} shot={{ ...s0, zoomFrom: 1.0, zoomTo: 1.03 }} durationFrames={c1} />
      </Sequence>
      <Sequence from={c1} durationInFrames={Math.max(1, b1 - c1)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={{ ...s0, startSec: s0.startSec + 1.4, zoomFrom: 1.04, zoomTo: 1.07 }} durationFrames={Math.max(1, b1 - c1)} />
      </Sequence>
      <Sequence from={b1} durationInFrames={Math.max(1, b2 - b1)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={{ ...s1, zoomFrom: 1.0, zoomTo: 1.04 }} durationFrames={Math.max(1, b2 - b1)} />
      </Sequence>
      <Sequence from={b2} durationInFrames={Math.max(1, b3 - b2)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={{ ...s2, zoomFrom: 1.02, zoomTo: 1.05 }} durationFrames={Math.max(1, b3 - b2)} />
      </Sequence>
      <Sequence from={b3} durationInFrames={Math.max(1, b4 - b3)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={{ ...s3, zoomFrom: 1.0, zoomTo: 1.03 }} durationFrames={Math.max(1, b4 - b3)} />
      </Sequence>

      <AbsoluteFill
        style={{ background: "linear-gradient(180deg, rgba(0,0,0,0) 65%, rgba(0,0,0,0.42) 100%)", pointerEvents: "none" }}
      />

      {frame < Math.round(fps * 3.6) && (copy.hookHeadline || copy.hookSubline) ? (
        <div style={{ position: "absolute", top: 178, left: 84, right: 84, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          {copy.hookHeadline ? (
            <div
              style={{
                background: "#FFFFFF",
                color: "#111827",
                fontFamily: FONTS.sans,
                fontWeight: 700,
                fontSize: 38,
                lineHeight: 1.25,
                padding: "10px 24px",
                borderRadius: 14,
                boxShadow: "0 6px 20px rgba(0,0,0,0.16)",
                textAlign: "center",
              }}
            >
              {copy.hookHeadline}
            </div>
          ) : null}
          {copy.hookSubline ? (
            <div
              style={{
                background: "#FFFFFF",
                color: "#111827",
                fontFamily: FONTS.sans,
                fontWeight: 700,
                fontSize: 38,
                lineHeight: 1.25,
                padding: "10px 24px",
                borderRadius: 14,
                boxShadow: "0 6px 20px rgba(0,0,0,0.16)",
                textAlign: "center",
              }}
            >
              {copy.hookSubline}
            </div>
          ) : null}
        </div>
      ) : null}

      {active ? (
        <div
          style={{
            position: "absolute",
            bottom: 245,
            left: 72,
            right: 120,
            textAlign: "center",
            fontFamily: FONTS.sans,
            fontWeight: 800,
            fontSize: 40,
            lineHeight: 1.26,
            color: "#FFFFFF",
            textShadow: "0 3px 10px rgba(0,0,0,0.78), 0 0 2px rgba(0,0,0,0.95)",
          }}
        >
          {renderInlineHighlight(active.text, active.highlight, { color: "#FDE68A" })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   4. WARM LIFESTYLE / KODAK PORTRA 35MM FILM
   ══════════════════════════════════════════════════════════════════════════ */
const WarmAnalogFilmView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};

  const portraFilter = "sepia(0.15) saturate(1.06) contrast(0.96) brightness(1.03)";
  const blink = Math.floor(frame / 18) % 2 === 0;
  const polaroidPop = spring({ frame: Math.max(0, frame - b2), fps, config: { damping: 16, stiffness: 130 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#ECE3D3" }}>
      <Sequence from={0} durationInFrames={b1 + 10}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1 + 10} filter={portraFilter} />
      </Sequence>
      <Sequence from={b1} durationInFrames={Math.max(1, b2 - b1)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={Math.max(1, b2 - b1)} filter={portraFilter} fadeInFrames={10} />
      </Sequence>

      <Sequence from={b2} durationInFrames={Math.max(1, b3 - b2)}>
        <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 35%, #F6EFE2 0%, #E7DCC8 100%)", alignItems: "center" }}>
          <div
            style={{
              marginTop: 225,
              width: 890,
              background: "#FCF9F2",
              padding: "30px 30px 96px",
              boxShadow: "0 24px 55px rgba(56, 42, 28, 0.22)",
              transform: `scale(${0.92 + 0.08 * polaroidPop}) rotate(-1.6deg)`,
            }}
          >
            <div style={{ width: "100%", height: 960, overflow: "hidden", position: "relative" }}>
              <OffthreadVideo
                muted
                src={props.sourceVideoUrl}
                startFrom={Math.max(0, Math.round(s2.startSec * 30))}
                playbackRate={s2.playbackRate ?? 0.85}
                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: s2.objectPosition ?? "50% 24%", filter: portraFilter }}
              />
            </div>
            <div style={{ marginTop: 30, display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 8px" }}>
              <span style={{ fontFamily: FONTS.serifLuxury, fontStyle: "italic", fontWeight: 600, fontSize: 42, color: "#362C23" }}>
                {copy.midLabel ?? "Khoảnh khắc nhẹ nhàng mỗi ngày"}
              </span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 20, color: "#8B7763" }}>{copy.badge ?? "07:15 AM"}</span>
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      <Sequence from={b3} durationInFrames={Math.max(1, b4 - b3)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={Math.max(1, b4 - b3)} filter={portraFilter} fadeInFrames={10} />
      </Sequence>

      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.065,
          backgroundImage: "radial-gradient(rgba(40,28,18,0.9) 1px, transparent 1px)",
          backgroundSize: "6px 6px",
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 76,
          left: 64,
          right: 64,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: FONTS.mono,
          fontSize: 20,
          fontWeight: 700,
          color: frame >= b2 && frame < b3 ? "#5B4A3A" : "rgba(255, 246, 232, 0.9)",
          textShadow: frame >= b2 && frame < b3 ? "none" : "0 2px 10px rgba(30,20,10,0.45)",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#C95D3E", opacity: blink ? 1 : 0.25 }} />
          {copy.brandTag ?? "REC · PORTRA 400"}
        </span>
        <span>00:{String(Math.floor(sec)).padStart(2, "0")}:{String(frame % 30).padStart(2, "0")}</span>
      </div>

      {frame < b1 - 6 ? (
        <div
          style={{
            position: "absolute",
            top: 176,
            left: 64,
            right: 64,
            opacity: interpolate(frame, [6, 22, Math.max(24, b1 - 18), Math.max(26, b1 - 6)], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          <div style={{ display: "inline-block", background: "rgba(246, 239, 226, 0.88)", color: "#3F4F3E", fontFamily: FONTS.mono, fontSize: 19, fontWeight: 700, padding: "6px 14px", letterSpacing: "0.08em", marginBottom: 14 }}>
            {copy.hookEyebrow ?? "DAILY RITUAL · 35MM"}
          </div>
          <div style={{ fontFamily: FONTS.serifEditorial, fontStyle: "italic", fontWeight: 700, fontSize: 62, lineHeight: 1.12, color: "#FFF9EE", textShadow: "0 4px 20px rgba(40,26,14,0.5)" }}>
            {copy.hookHeadline ?? "Nhật ký dùng thực tế"}
          </div>
        </div>
      ) : null}

      {active ? (
        <div style={{ position: "absolute", bottom: 195, left: 74, right: 74, display: "flex", justifyContent: "center" }}>
          <div style={{ background: "rgba(44, 34, 25, 0.72)", backdropFilter: "blur(10px)", padding: "14px 28px", borderRadius: 10, fontFamily: FONTS.serifLuxury, fontWeight: 600, fontSize: 40, lineHeight: 1.24, color: "#FAF2E4", textAlign: "center", maxWidth: 860 }}>
            {renderInlineHighlight(active.text, active.highlight, { color: "#F2C58E", fontStyle: "italic" })}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   5. CLEAN CLINICAL / DERMATOLOGY SCIENCE PROOF
   ══════════════════════════════════════════════════════════════════════════ */
const CleanClinicalView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "LAB REPORT";

  const isSplitScience = frame >= b1 && frame < b3;
  const splitEnter = spring({ frame: Math.max(0, frame - b1), fps, config: { damping: 18, stiffness: 150 } });
  const metricTarget = copy.metric?.percent ?? 42;
  const metricAnim = interpolate(frame, [b1 + 10, Math.max(b1 + 25, b2 + 10)], [0, metricTarget], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const moleculeFloat = Math.sin(frame / 14) * 10;

  const ptr = copy.pointer ?? { x: 0.73, y: 0.28, tag: "KEY MECHANISM", title: copy.hookHeadline ?? "Chi tiết nổi bật", sub: copy.hookSubline };
  const px = Math.round(ptr.x * 1080);
  const py = Math.round(ptr.y * 1782);
  const pills = (copy.specs ?? [{ title: "An toàn sử dụng" }, { title: "Kiểm chứng thực tế" }]).slice(0, 2);

  return (
    <AbsoluteFill style={{ backgroundColor: "#F8FAFC" }}>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 138,
          background: "#FFFFFF",
          borderBottom: "2px solid #E2E8F0",
          padding: "68px 54px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 30,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#0D9488" }} />
          <span style={{ fontFamily: FONTS.mono, fontWeight: 800, fontSize: 20, color: "#0F172A", letterSpacing: "0.05em" }}>
            {copy.brandTag ?? `LAB REPORT // ${product.toUpperCase()}`}
          </span>
        </div>
        <span style={{ background: "#CCFBF1", color: "#0F766E", fontFamily: FONTS.mono, fontWeight: 800, fontSize: 18, padding: "5px 12px", borderRadius: 6 }}>
          {copy.badge ?? "VERIFIED"}
        </span>
      </div>

      <Sequence from={0} durationInFrames={b1}>
        <AbsoluteFill style={{ top: 138 }}>
          <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1} />
          <svg width={1080} height={1100} style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }}>
            <circle cx={px} cy={py} r="16" fill="rgba(13,148,136,0.28)" />
            <circle cx={px} cy={py} r="7" fill="#0D9488" stroke="#FFFFFF" strokeWidth="3" />
            <polyline points={`${px},${py} ${Math.max(260, px - 115)},208 54,208`} fill="none" stroke="#0D9488" strokeWidth="3.5" />
          </svg>
          <div
            style={{
              position: "absolute",
              top: 72,
              left: 54,
              background: "rgba(248, 250, 252, 0.94)",
              borderLeft: "5px solid #0D9488",
              borderRadius: 12,
              padding: "16px 22px",
              boxShadow: "0 12px 30px rgba(15,23,42,0.12)",
            }}
          >
            <div style={{ fontFamily: FONTS.mono, fontSize: 18, fontWeight: 800, color: "#0D9488" }}>{ptr.tag}</div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 28, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{ptr.title}</div>
            {ptr.sub ? <div style={{ fontFamily: FONTS.sans, fontSize: 20, fontWeight: 500, color: "#475569" }}>{ptr.sub}</div> : null}
          </div>
        </AbsoluteFill>
      </Sequence>

      {isSplitScience ? (
        <AbsoluteFill style={{ top: 138 }}>
          <div style={{ position: "relative", width: "100%", height: 920, overflow: "hidden" }}>
            <OffthreadVideo
              muted
              src={props.sourceVideoUrl}
              startFrom={Math.max(0, Math.round((frame < b2 ? s1.startSec : s2.startSec) * 30))}
              playbackRate={frame < b2 ? (s1.playbackRate ?? 0.95) : (s2.playbackRate ?? 0.95)}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: s1.objectPosition ?? "50% 24%" }}
            />
            <div style={{ position: "absolute", bottom: 22, left: 44, background: "rgba(15, 23, 42, 0.82)", color: "#FFFFFF", fontFamily: FONTS.mono, fontSize: 19, fontWeight: 700, padding: "7px 16px", borderRadius: 8 }}>
              {frame < b2 ? "TEST 01 // THỬ NGHIỆM THỰC TẾ" : "TEST 02 // KẾT QUẢ BỀ MẶT"}
            </div>
          </div>

          <div style={{ position: "relative", flex: 1, background: "#FFFFFF", borderTop: "3px solid #0D9488", padding: "36px 54px", transform: `translateY(${(1 - splitEnter) * 40}px)` }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: FONTS.mono, fontWeight: 800, fontSize: 20, color: "#0D9488", letterSpacing: "0.06em" }}>
                  {copy.hookEyebrow ?? "PHÂN TÍCH HIỆU QUẢ"}
                </div>
                <div style={{ fontFamily: FONTS.sans, fontWeight: 800, fontSize: 42, lineHeight: 1.15, color: "#0F172A", marginTop: 8 }}>
                  {copy.midLabel ?? "Cơ chế hoạt động rõ ràng"}
                </div>

                <div style={{ marginTop: 26 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONTS.sans, fontWeight: 700, fontSize: 24, color: "#334155" }}>
                    <span>{copy.metric?.label ?? "Chỉ số hiệu quả đo thực tế"}</span>
                    <span style={{ color: "#0D9488", fontFamily: FONTS.mono }}>
                      {copy.metric?.value ?? `+${Math.round(metricAnim)}%`}
                    </span>
                  </div>
                  <div style={{ marginTop: 10, height: 14, borderRadius: 99, background: "#E2E8F0", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(8, (metricAnim / Math.max(1, metricTarget)) * 86))}%`,
                        height: "100%",
                        background: "linear-gradient(90deg, #14B8A6, #0F766E)",
                        borderRadius: 99,
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 14, marginTop: 22, flexWrap: "wrap" }}>
                  {pills.map((p, idx) => (
                    <span key={idx} style={{ background: "#F1F5F9", color: "#0F172A", fontFamily: FONTS.sans, fontWeight: 700, fontSize: 20, padding: "8px 16px", borderRadius: 8 }}>
                      ✓ {p.title}
                    </span>
                  ))}
                </div>
              </div>

              {props.stickerAssetUrl ? (
                <div style={{ width: 310, height: 310, transform: `translateY(${moleculeFloat}px)` }}>
                  <Img src={props.stickerAssetUrl} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                </div>
              ) : null}
            </div>
          </div>
        </AbsoluteFill>
      ) : null}

      <Sequence from={b3} durationInFrames={Math.max(1, b4 - b3)}>
        <AbsoluteFill style={{ top: 138 }}>
          <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={Math.max(1, b4 - b3)} />
          <div style={{ position: "absolute", top: 64, left: 54, right: 54, background: "rgba(255,255,255,0.93)", borderLeft: "6px solid #0D9488", borderRadius: 16, padding: "24px 30px", boxShadow: "0 14px 36px rgba(15,23,42,0.14)" }}>
            <div style={{ fontFamily: FONTS.mono, fontWeight: 800, fontSize: 19, color: "#0D9488" }}>
              {copy.verdictCards?.[0]?.eyebrow ?? "KHUYẾN NGHỊ SỬ DỤNG"}
            </div>
            <div style={{ fontFamily: FONTS.sans, fontWeight: 800, fontSize: 34, color: "#0F172A", marginTop: 6 }}>
              {copy.verdictCards?.[0]?.title ?? copy.midSubline ?? "Phù hợp cho nhu cầu hàng ngày"}
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      {active ? (
        <div style={{ position: "absolute", bottom: 165, left: 54, right: 54, display: "flex", justifyContent: "center", zIndex: 40 }}>
          <div style={{ background: "#0F172A", border: "2px solid #14B8A6", borderRadius: 14, padding: "14px 28px", maxWidth: 880, fontFamily: FONTS.sans, fontWeight: 700, fontSize: 33, lineHeight: 1.26, color: "#F8FAFC", textAlign: "center" }}>
            {renderInlineHighlight(active.text, active.highlight, { color: "#5EEAD4", fontWeight: 800 })}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   6. BOLD EDITORIAL ZINE COLLAGE
   ══════════════════════════════════════════════════════════════════════════ */
const BoldEditorialZineView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "PRODUCT TEST";

  const isLimeBreather = frame >= b2 && frame < b3;
  const jitter = ((Math.floor(frame / 5) % 3) - 1) * 1.6;
  const drift = (frame * 0.5) % 64;
  const popIn = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 12, stiffness: 220 } });
  const tornStrip =
    "M -60,28 L -10,12 L 32,31 L 78,9 L 122,27 L 168,14 L 215,32 L 264,8 L 312,26 L 358,11 L 408,30 L 456,10 L 504,29 L 552,13 L 602,31 L 650,9 L 698,27 L 748,12 L 796,30 L 844,10 L 892,28 L 942,11 L 990,29 L 1040,12 L 1090,28 L 1145,14 L 1145,1400 L -60,1400 Z";

  const currentShot = frame < b1 ? s0 : frame < b2 ? s1 : s3;

  return (
    <AbsoluteFill
      style={{
        background: isLimeBreather
          ? "radial-gradient(circle at 50% 35%, #E6FF57 0%, #DCF93E 65%, #CBEB26 100%)"
          : "radial-gradient(circle at 50% 35%, #1D5BFF 0%, #0E46DE 60%, #07257A 100%)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: -128,
          transform: `translate3d(0, ${drift}px, 0)`,
          backgroundImage: `
            linear-gradient(to right, ${isLimeBreather ? "rgba(11,15,25,0.09)" : "rgba(255,255,255,0.09)"} 1px, transparent 1px),
            linear-gradient(to bottom, ${isLimeBreather ? "rgba(11,15,25,0.09)" : "rgba(255,255,255,0.09)"} 1px, transparent 1px)
          `,
          backgroundSize: "48px 48px",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 66,
          left: 56,
          right: 56,
          display: "flex",
          justifyContent: "space-between",
          borderBottom: `2px solid ${isLimeBreather ? "rgba(11,15,25,0.25)" : "rgba(255,255,255,0.25)"}`,
          paddingBottom: 12,
          fontFamily: FONTS.mono,
          fontWeight: 800,
          fontSize: 19,
          color: isLimeBreather ? "#0B0F19" : "rgba(255,255,255,0.85)",
          zIndex: 10,
        }}
      >
        <span>{copy.brandTag ?? `ZINE // ${product.toUpperCase()}`}</span>
        <span>{copy.badge ?? "ISSUE 01"}</span>
      </div>

      {!isLimeBreather ? (
        <>
          <div style={{ position: "absolute", top: 132, left: 56, right: 56, zIndex: 15 }}>
            <div style={{ display: "inline-block", background: "#FF3B30", color: "#FFFFFF", fontFamily: FONTS.mono, fontWeight: 800, fontSize: 21, padding: "6px 16px", border: "3px solid #0B0F19", boxShadow: "6px 6px 0px #0B0F19", marginBottom: 16 }}>
              {frame < b1 ? (copy.hookEyebrow ?? "● REVIEW THẬT KHÔNG PR") : (copy.verdictCards?.[0]?.eyebrow ?? "● CHỐT NHANH TRUNG THỰC")}
            </div>
            <div style={{ fontFamily: FONTS.display, fontWeight: 900, fontSize: 74, lineHeight: 1.05, color: "#FFFFFF" }}>
              {frame < b1 ? (
                <>
                  {renderInlineHighlight(copy.hookHeadline ?? "Xem kỹ trước khi mua!", copy.hookHighlight, {
                    background: "#DCF93E",
                    color: "#0B0F19",
                    padding: "2px 16px",
                    border: "4px solid #0B0F19",
                  })}
                  {copy.hookSubline ? (
                    <div style={{ fontFamily: FONTS.serifEditorial, fontStyle: "italic", fontSize: 50, marginTop: 12 }}>{copy.hookSubline}</div>
                  ) : null}
                </>
              ) : (
                <>
                  {copy.verdictCards?.[0]?.title ?? "Đáng tiền hay bỏ qua?"}
                  <div style={{ marginTop: 14 }}>
                    <span style={{ background: "#DCF93E", color: "#0B0F19", padding: "4px 20px", border: "4px solid #0B0F19", boxShadow: "8px 8px 0px #0B0F19" }}>
                      {copy.verdictCards?.[0]?.sub ?? "XEM KẾT QUẢ THẬT!"}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          <svg width={1200} height={1300} viewBox="-40 0 1160 1300" style={{ position: "absolute", left: -60, top: 690, transform: "rotate(-2.4deg)", zIndex: 12 }}>
            <path d={tornStrip} fill="#F2EFE4" />
          </svg>

          <div
            style={{
              position: "absolute",
              top: 755,
              left: 68,
              width: 944,
              height: 820,
              background: "#F7F6F0",
              padding: 12,
              border: "5px solid #0B0F19",
              boxShadow: "14px 16px 0px #0B0F19",
              transform: "rotate(1.1deg)",
              zIndex: 16,
              boxSizing: "border-box",
            }}
          >
            <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>
              <OffthreadVideo
                muted
                src={props.sourceVideoUrl}
                startFrom={Math.max(0, Math.round(currentShot.startSec * 30))}
                playbackRate={currentShot.playbackRate ?? 1.0}
                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: currentShot.objectPosition ?? "50% 24%" }}
              />
            </div>
          </div>

          {props.stickerAssetUrl ? (
            <div style={{ position: "absolute", top: 465, right: 22, width: 335, transform: `scale(${0.6 + 0.4 * popIn}) rotate(${-10 + jitter}deg)`, filter: "drop-shadow(10px 14px 0px rgba(11,15,25,0.72))", zIndex: 25 }}>
              <Img src={props.stickerAssetUrl} style={{ width: "100%", height: "auto" }} />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div style={{ position: "absolute", top: 155, left: 78, width: 924, height: 870, background: "#F7F6F0", padding: 12, border: "5px solid #0B0F19", boxShadow: "14px 16px 0px #0B0F19", transform: "rotate(-1.4deg)", zIndex: 16, boxSizing: "border-box" }}>
            <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>
              <OffthreadVideo
                muted
                src={props.sourceVideoUrl}
                startFrom={Math.max(0, Math.round(s2.startSec * 30))}
                playbackRate={s2.playbackRate ?? 0.95}
                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: s2.objectPosition ?? "50% 24%" }}
              />
            </div>
          </div>

          <div style={{ position: "absolute", top: 1110, left: 60, right: 60, display: "flex", alignItems: "stretch", justifyContent: "space-between", padding: "20px 26px", zIndex: 20 }}>
            <div style={{ width: 26, borderLeft: "7px solid #0B0F19", borderTop: "7px solid #0B0F19", borderBottom: "7px solid #0B0F19" }} />
            <div style={{ flex: 1, textAlign: "center", padding: "8px 14px" }}>
              <div style={{ fontFamily: FONTS.serifEditorial, fontStyle: "italic", fontWeight: 700, fontSize: 44, color: "#0B0F19", marginBottom: 18 }}>
                {copy.midLabel ?? "Trải nghiệm thực tế sau khi dùng"}
              </div>
              <div style={{ fontFamily: FONTS.display, fontWeight: 900, fontSize: 72, lineHeight: 1.08, color: "#0E46DE" }}>
                {copy.midSubline ?? "KHÁC BIỆT RÕ RỆT!"}
              </div>
            </div>
            <div style={{ width: 26, borderRight: "7px solid #0B0F19", borderTop: "7px solid #0B0F19", borderBottom: "7px solid #0B0F19" }} />
          </div>
        </>
      )}

      {active ? (
        <div style={{ position: "absolute", bottom: 180, left: 56, right: 56, display: "flex", justifyContent: "center", zIndex: 55 }}>
          <div style={{ maxWidth: 860, background: "rgba(11, 15, 25, 0.94)", border: "3px solid #F7F6F0", boxShadow: "7px 7px 0px #0B0F19", padding: "13px 26px", fontFamily: FONTS.display, fontWeight: 800, fontSize: 34, lineHeight: 1.24, color: "#FFFFFF", textAlign: "center" }}>
            {renderInlineHighlight(active.text, active.highlight, { background: "#DCF93E", color: "#0B0F19", padding: "1px 10px", fontWeight: 900 })}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   7. TECHNICAL BLUEPRINT / X-RAY SCAN (Inspired by cpp-3d-styles Parkour)
   Real footage -> Glowing horizontal laser wipe -> Blueprint X-Ray schematic -> Real footage
   ══════════════════════════════════════════════════════════════════════════ */
const BlueprintXrayView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "ENGINEERING SPEC";

  // Scan-in wipe over [b1, b1+22], hold X-Ray blueprint over [b1+22, b2-20], scan-out wipe back to real over [b2-20, b2]
  const scanInEnd = Math.min(b2 - 24, b1 + 22);
  const scanOutStart = Math.max(scanInEnd + 10, b2 - 20);
  let scanProgress = 0; // 0 = 100% real, 1 = 100% blueprint X-Ray
  if (frame >= b1 && frame < scanInEnd) {
    scanProgress = interpolate(frame, [b1, scanInEnd], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  } else if (frame >= scanInEnd && frame < scanOutStart) {
    scanProgress = 1;
  } else if (frame >= scanOutStart && frame < b2) {
    scanProgress = interpolate(frame, [scanOutStart, b2], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  }

  const laserY = Math.round(scanProgress * 1920);
  const isScanning = scanProgress > 0.01 && scanProgress < 0.99;
  const xrayHold = scanProgress > 0.25;
  const specPop = spring({ frame: Math.max(0, frame - b1 - 12), fps, config: { damping: 16, stiffness: 170 } });
  const specs = (copy.specs && copy.specs.length > 0
    ? copy.specs
    : [
        { title: "CẤU TRÚC VI LỚP", sub: "Chính xác đến từng chi tiết" },
        { title: "TỐI ƯU HIỆU NĂNG", sub: "Vận hành êm, không dư thừa" },
      ]
  ).slice(0, 3);

  const blueprintFilter = "grayscale(1) contrast(1.42) brightness(0.92)";

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B1932" }}>
      {/* Base Real Natural Footage */}
      <Sequence from={0} durationInFrames={b1}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1} filter="contrast(1.04) saturate(1.02)" />
      </Sequence>
      <Sequence from={b1} durationInFrames={Math.max(1, b2 - b1)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={Math.max(1, b2 - b1)} filter="contrast(1.04) saturate(1.02)" />
      </Sequence>
      <Sequence from={b2} durationInFrames={Math.max(1, b3 - b2)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s2} durationFrames={Math.max(1, b3 - b2)} filter="contrast(1.04) saturate(1.04)" fadeInFrames={8} />
      </Sequence>
      <Sequence from={b3} durationInFrames={Math.max(1, b4 - b3)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={Math.max(1, b4 - b3)} filter="contrast(1.04) saturate(1.04)" fadeInFrames={8} />
      </Sequence>

      {/* Blueprint X-Ray Clipped Overlay swept cleanly by the Laser Scan Line! */}
      {scanProgress > 0.005 ? (
        <AbsoluteFill style={{ clipPath: `inset(0 0 ${Math.round((1 - scanProgress) * 100)}% 0)`, pointerEvents: "none" }}>
          <Sequence from={b1} durationInFrames={Math.max(1, b2 - b1)}>
            <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={Math.max(1, b2 - b1)} filter={blueprintFilter} />
          </Sequence>
          {/* Architectural Cobalt Blueprint Tint + Precision Engineering Grid */}
          <AbsoluteFill
            style={{
              background: "rgba(11, 56, 148, 0.72)",
              mixBlendMode: "multiply",
            }}
          />
          <AbsoluteFill
            style={{
              background: "linear-gradient(180deg, rgba(14,52,130,0.45) 0%, rgba(10,36,96,0.55) 100%)",
              backgroundImage: `
                linear-gradient(to right, rgba(147,197,253,0.18) 1px, transparent 1px),
                linear-gradient(to bottom, rgba(147,197,253,0.18) 1px, transparent 1px),
                linear-gradient(to right, rgba(147,197,253,0.34) 1.5px, transparent 1.5px),
                linear-gradient(to bottom, rgba(147,197,253,0.34) 1.5px, transparent 1.5px)
              `,
              backgroundSize: "40px 40px, 40px 40px, 160px 160px, 160px 160px",
            }}
          />

          {/* Architectural Dimension Crosshair & CAD Reticle */}
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <rect x="48" y="138" width="984" height="1590" fill="none" stroke="rgba(186,230,253,0.45)" strokeWidth="1.5" strokeDasharray="10 6" />
            <circle cx="540" cy="860" r="195" fill="none" stroke="rgba(56,189,248,0.75)" strokeWidth="2.5" strokeDasharray="14 8" />
            <circle cx="540" cy="860" r="12" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
            <line x1="290" y1="860" x2="790" y2="860" stroke="rgba(56,189,248,0.45)" strokeWidth="1.5" />
            <line x1="540" y1="620" x2="540" y2="1100" stroke="rgba(56,189,248,0.45)" strokeWidth="1.5" />
          </svg>

          {/* Optional Nano Banana X-Ray / Schematic Sticker */}
          {props.stickerAssetUrl ? (
            <div style={{ position: "absolute", top: 690, right: 64, width: 320, opacity: 0.92 * specPop, transform: `scale(${0.86 + 0.14 * specPop})` }}>
              <Img src={props.stickerAssetUrl} style={{ width: "100%", height: "auto", filter: "drop-shadow(0 0 24px rgba(56,189,248,0.55))" }} />
            </div>
          ) : null}

          {/* CAD Engineering Spec Callouts during X-Ray Hold */}
          <div style={{ position: "absolute", top: 225, left: 68, right: 68, display: "flex", flexDirection: "column", gap: 16, opacity: specPop, transform: `translateY(${(1 - specPop) * 20}px)` }}>
            <div style={{ display: "inline-flex", alignSelf: "flex-start", alignItems: "center", gap: 10, background: "rgba(14,165,233,0.22)", border: "1.5px solid #38BDF8", padding: "7px 18px", fontFamily: FONTS.mono, fontWeight: 800, fontSize: 20, color: "#E0F2FE", letterSpacing: "0.08em" }}>
              ◈ X-RAY SCHEMATIC // {copy.badge ?? "LAYER SCAN"}
            </div>
            <div style={{ fontFamily: FONTS.sans, fontWeight: 800, fontSize: 48, lineHeight: 1.12, color: "#FFFFFF", textShadow: "0 3px 16px rgba(6, 18, 42, 0.72)" }}>
              {copy.midLabel ?? "Cấu trúc hoạt động bên trong"}
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 6 }}>
              {specs.map((sp, i) => (
                <div key={i} style={{ background: "rgba(7, 24, 56, 0.78)", border: "1.5px solid rgba(56,189,248,0.65)", padding: "14px 20px", minWidth: 270 }}>
                  <div style={{ fontFamily: FONTS.mono, fontWeight: 800, fontSize: 18, color: "#38BDF8" }}>SPEC 0{i + 1}</div>
                  <div style={{ fontFamily: FONTS.sans, fontWeight: 700, fontSize: 26, color: "#F8FAFC", marginTop: 4 }}>{sp.title}</div>
                  {sp.sub ? <div style={{ fontFamily: FONTS.sans, fontSize: 19, color: "#BAE6FD", marginTop: 2 }}>{sp.sub}</div> : null}
                </div>
              ))}
            </div>
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Glowing Cyan Laser Scan Line */}
      {isScanning ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: laserY - 4,
            height: 6,
            background: "#E0F2FE",
            boxShadow: "0 0 28px 8px rgba(56, 189, 248, 0.92)",
            zIndex: 35,
          }}
        />
      ) : null}

      {/* Crisp Top Engineering Telemetry Bar */}
      <div
        style={{
          position: "absolute",
          top: 66,
          left: 52,
          right: 52,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: FONTS.mono,
          fontWeight: 800,
          fontSize: 19,
          color: "#F0F9FF",
          background: "rgba(9, 21, 44, 0.72)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(147, 197, 253, 0.35)",
          padding: "10px 18px",
          zIndex: 40,
        }}
      >
        <span>{copy.brandTag ?? `CAD // ${product.toUpperCase()}`}</span>
        <span style={{ color: xrayHold ? "#38BDF8" : "#A7F3D0" }}>{xrayHold ? "MODE: BLUEPRINT" : "MODE: REAL 4K"}</span>
      </div>

      {/* Opening Clean Technical Headline (Beat 1) */}
      {frame < b1 - 4 ? (
        <div
          style={{
            position: "absolute",
            top: 168,
            left: 56,
            right: 56,
            opacity: interpolate(frame, [6, 18, Math.max(20, b1 - 12), Math.max(22, b1 - 4)], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
            zIndex: 30,
          }}
        >
          <div style={{ display: "inline-block", background: "rgba(9,21,44,0.82)", borderLeft: "4px solid #38BDF8", padding: "16px 24px" }}>
            <div style={{ fontFamily: FONTS.mono, fontSize: 18, color: "#7DD3FC", letterSpacing: "0.08em" }}>
              {copy.hookEyebrow ?? "TECHNICAL BREAKDOWN"}
            </div>
            <div style={{ fontFamily: FONTS.sans, fontWeight: 800, fontSize: 44, lineHeight: 1.15, color: "#FFFFFF", marginTop: 4 }}>
              {copy.hookHeadline ?? product}
            </div>
          </div>
        </div>
      ) : null}

      {/* Clean Blueprint Subtitle Bar */}
      {active ? (
        <div style={{ position: "absolute", bottom: 182, left: 56, right: 56, display: "flex", justifyContent: "center", zIndex: 50 }}>
          <div style={{ maxWidth: 860, background: "rgba(9, 21, 44, 0.88)", border: "1.5px solid rgba(56, 189, 248, 0.72)", padding: "14px 28px", fontFamily: FONTS.sans, fontWeight: 700, fontSize: 33, lineHeight: 1.26, color: "#F8FAFC", textAlign: "center" }}>
            {renderInlineHighlight(active.text, active.highlight, { color: "#38BDF8", fontWeight: 800 })}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   8. KINETIC TYPOGRAPHY LAUNCH FILM (Inspired by OpenAI Launch & HyperFrames)
   Ultra-clean monochrome porcelain/obsidian kinetic beat cards + razor-sharp product macro
   ══════════════════════════════════════════════════════════════════════════ */
const KineticLaunchView: React.FC<{ props: StyledReelProps }> = ({ props }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? "THE NEW STANDARD";

  // Short punchy kinetic full-screen typographic beat cards alternating with real macro footage:
  // Card A (0..38f = 1.26s): White porcelain kinetic opener
  // Real Beat 1..2 (38..b2-10): Crisp full-bleed product action
  // Card B (b2-10..b2+28 = 1.26s): Obsidian black kinetic punch
  // Real Beat 3..4 (b2+28..b4-34): Radiant payoff & smile
  // Card C (b4-34..b4 = 1.13s): Porcelain minimal brand sign-off
  const cardAEnd = Math.min(40, Math.round(b1 * 0.45));
  const cardBStart = Math.max(cardAEnd + 30, b2 - 10);
  const cardBEnd = Math.min(b3 - 10, cardBStart + 38);
  const cardCStart = Math.max(cardBEnd + 30, b4 - 36);

  const inCardA = frame < cardAEnd;
  const inCardB = frame >= cardBStart && frame < cardBEnd;
  const inCardC = frame >= cardCStart;
  const isKineticCard = inCardA || inCardB || inCardC;

  const cardLocal = inCardA ? frame : inCardB ? frame - cardBStart : frame - cardCStart;
  const wordSnap = spring({ frame: cardLocal, fps, config: { damping: 14, stiffness: 260, mass: 0.65 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#0A0A0C" }}>
      {/* Real Footage Bed underneath the kinetic title beats */}
      <Sequence from={0} durationInFrames={b1}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1} filter="contrast(1.06) saturate(1.02)" />
      </Sequence>
      <Sequence from={b1} durationInFrames={Math.max(1, b2 - b1)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={Math.max(1, b2 - b1)} filter="contrast(1.06) saturate(1.02)" />
      </Sequence>
      <Sequence from={b2} durationInFrames={Math.max(1, b3 - b2)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s2} durationFrames={Math.max(1, b3 - b2)} filter="contrast(1.05) saturate(1.04)" />
      </Sequence>
      <Sequence from={b3} durationInFrames={Math.max(1, b4 - b3)}>
        <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={Math.max(1, b4 - b3)} filter="contrast(1.05) saturate(1.04)" />
      </Sequence>

      {/* Kinetic Beat Card A (Porcelain White) */}
      {inCardA ? (
        <AbsoluteFill style={{ background: "#FAFAFA", justifyContent: "center", alignItems: "center", padding: "0 76px", zIndex: 25 }}>
          <div style={{ textAlign: "center", transform: `translateY(${(1 - wordSnap) * 42}px) scale(${0.92 + 0.08 * wordSnap})` }}>
            <div style={{ fontFamily: FONTS.mono, fontWeight: 700, fontSize: 21, letterSpacing: "0.22em", color: "#71717A", textTransform: "uppercase", marginBottom: 22 }}>
              {copy.hookEyebrow ?? product}
            </div>
            <div style={{ fontFamily: FONTS.display, fontWeight: 900, fontSize: 94, lineHeight: 1.02, letterSpacing: "-0.045em", color: "#09090B" }}>
              {copy.hookHeadline ?? "Tối giản đến từng giọt."}
            </div>
            {copy.hookSubline ? (
              <div style={{ fontFamily: FONTS.sans, fontWeight: 500, fontSize: 34, color: "#52525B", marginTop: 26 }}>{copy.hookSubline}</div>
            ) : null}
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Kinetic Beat Card B (Obsidian Black High-Contrast Interrupt) */}
      {inCardB ? (
        <AbsoluteFill style={{ background: "#09090B", justifyContent: "center", alignItems: "center", padding: "0 76px", zIndex: 25 }}>
          <div style={{ textAlign: "center", transform: `translateY(${(1 - wordSnap) * 38}px) scale(${0.9 + 0.1 * wordSnap})` }}>
            <div style={{ fontFamily: FONTS.mono, fontWeight: 700, fontSize: 20, letterSpacing: "0.2em", color: "#A1A1AA", textTransform: "uppercase", marginBottom: 22 }}>
              {copy.badge ?? "ZERO COMPROMISE"}
            </div>
            <div style={{ fontFamily: FONTS.display, fontWeight: 900, fontSize: 88, lineHeight: 1.04, letterSpacing: "-0.04em", color: "#FAFAFA" }}>
              {copy.midLabel ?? "Thấm ráo tức thì."}
            </div>
            {copy.midSubline ? (
              <div style={{ fontFamily: FONTS.serifEditorial, fontStyle: "italic", fontWeight: 700, fontSize: 44, color: "#D4D4D8", marginTop: 20 }}>
                {copy.midSubline}
              </div>
            ) : null}
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Kinetic Beat Card C (Clean Porcelain Brand Sign-Off) */}
      {inCardC ? (
        <AbsoluteFill style={{ background: "#FAFAFA", justifyContent: "center", alignItems: "center", padding: "0 76px", zIndex: 25 }}>
          <div style={{ textAlign: "center", transform: `scale(${0.94 + 0.06 * wordSnap})` }}>
            <div style={{ width: 64, height: 5, background: "#09090B", margin: "0 auto 28px" }} />
            <div style={{ fontFamily: FONTS.display, fontWeight: 900, fontSize: 78, letterSpacing: "-0.04em", color: "#09090B" }}>
              {copy.closingBrand ?? copy.brandTag ?? product}
            </div>
            <div style={{ fontFamily: FONTS.mono, fontWeight: 700, fontSize: 22, letterSpacing: "0.18em", color: "#52525B", marginTop: 14, textTransform: "uppercase" }}>
              {copy.closingSub ?? "DESIGNED FOR DAILY USE"}
            </div>
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Minimal Corner Mark on Live Footage with subtle top legibility scrim */}
      {!isKineticCard ? (
        <>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 170,
              background: "linear-gradient(180deg, rgba(9,9,11,0.52) 0%, rgba(9,9,11,0.16) 58%, transparent 100%)",
              pointerEvents: "none",
              zIndex: 18,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 78,
              left: 58,
              right: 58,
              display: "flex",
              justifyContent: "space-between",
              fontFamily: FONTS.mono,
              fontWeight: 700,
              fontSize: 19,
              letterSpacing: "0.12em",
              color: "#FFFFFF",
              textShadow: "0 2px 12px rgba(0,0,0,0.55)",
              zIndex: 20,
            }}
          >
            <span>{(copy.brandTag ?? product).toUpperCase()}</span>
            <span>● LIVE DEMO</span>
          </div>
        </>
      ) : null}

      {/* Clean Monochrome Subtitle Strip (auto-inverts on porcelain cards!) */}
      {active && !inCardC ? (
        <div style={{ position: "absolute", bottom: 185, left: 64, right: 64, display: "flex", justifyContent: "center", zIndex: 45 }}>
          <div
            style={{
              maxWidth: 860,
              background: inCardA ? "#09090B" : "rgba(9, 9, 11, 0.84)",
              borderRadius: 999,
              padding: "14px 30px",
              fontFamily: FONTS.sans,
              fontWeight: 700,
              fontSize: 33,
              lineHeight: 1.24,
              color: "#FAFAFA",
              textAlign: "center",
            }}
          >
            {renderInlineHighlight(active.text, active.highlight, { color: "#FFFFFF", textDecoration: "underline", textUnderlineOffset: "5px", fontWeight: 800 })}
          </div>
        </div>
      ) : null}

      {/* Minimal Top Hairline Progress Bar */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, background: inCardA || inCardC ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.2)", zIndex: 55 }}>
        <div style={{ width: `${(frame / Math.max(1, durationInFrames - 1)) * 100}%`, height: "100%", background: inCardA || inCardC ? "#09090B" : "#FFFFFF" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ══════════════════════════════════════════════════════════════════════════
   CUSTOM REVERSE-ENGINEERED STYLE RECIPE RENDERER (`/reverse-style`)
   Renders ANY declarative JSON recipe saved in `custom-styles/<id>.json`
   ══════════════════════════════════════════════════════════════════════════ */
const CustomRecipeView: React.FC<{ props: StyledReelProps; recipe: CustomStyleRecipe }> = ({ props, recipe }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const { s0, s1, s2, s3, b1, b2, b3, b4 } = resolveFourShots(props.shots, durationInFrames, fps);
  const sec = frame / fps;
  const active = (props.captions ?? []).find((c) => sec >= c.startSec && sec < c.endSec);
  const copy = props.copy ?? {};
  const product = props.productName ?? recipe.name;

  const headingFont = FONTS[recipe.typography.headingFont] ?? FONTS.sans;
  const captionFont = FONTS[recipe.typography.captionFont ?? "sans"] ?? FONTS.sans;
  const fade = recipe.layout.transitionMode === "dissolve" ? 12 : 0;
  const currentShot = frame < b1 ? s0 : frame < b2 ? s1 : frame < b3 ? s2 : s3;
  const isFramed = recipe.layout.mode === "framed" || recipe.layout.mode === "polaroid";
  const isSplit = recipe.layout.mode === "split-bottom";
  const capVar = recipe.captionStyle?.variant ?? "pill";

  return (
    <AbsoluteFill style={{ backgroundColor: recipe.palette.bg }}>
      {recipe.layout.showGrid ? (
        <AbsoluteFill
          style={{
            backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.09) 1px, transparent 1px)`,
            backgroundSize: "48px 48px",
          }}
        />
      ) : null}

      {!isFramed && !isSplit ? (
        <>
          <Sequence from={0} durationInFrames={b1 + fade}>
            <FullBleedShot src={props.sourceVideoUrl} shot={s0} durationFrames={b1 + fade} filter={recipe.layout.videoFilter} />
          </Sequence>
          <Sequence from={Math.max(0, b1 - fade)} durationInFrames={Math.max(1, b2 - b1 + fade * 2)}>
            <FullBleedShot src={props.sourceVideoUrl} shot={s1} durationFrames={Math.max(1, b2 - b1 + fade * 2)} filter={recipe.layout.videoFilter} fadeInFrames={fade} />
          </Sequence>
          <Sequence from={Math.max(0, b2 - fade)} durationInFrames={Math.max(1, b3 - b2 + fade * 2)}>
            <FullBleedShot src={props.sourceVideoUrl} shot={s2} durationFrames={Math.max(1, b3 - b2 + fade * 2)} filter={recipe.layout.videoFilter} fadeInFrames={fade} />
          </Sequence>
          <Sequence from={Math.max(0, b3 - fade)} durationInFrames={Math.max(1, b4 - b3 + fade)}>
            <FullBleedShot src={props.sourceVideoUrl} shot={s3} durationFrames={Math.max(1, b4 - b3 + fade)} filter={recipe.layout.videoFilter} fadeInFrames={fade} />
          </Sequence>
        </>
      ) : isSplit ? (
        <>
          <div style={{ position: "absolute", top: 132, left: 0, right: 0, height: 920, overflow: "hidden" }}>
            <OffthreadVideo
              muted
              src={props.sourceVideoUrl}
              startFrom={Math.max(0, Math.round(currentShot.startSec * 30))}
              playbackRate={currentShot.playbackRate ?? 1.0}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: currentShot.objectPosition ?? "50% 24%", filter: recipe.layout.videoFilter }}
            />
          </div>
          <div style={{ position: "absolute", top: 1052, left: 0, right: 0, bottom: 0, background: recipe.palette.surface, borderTop: `4px solid ${recipe.palette.accent}`, padding: "42px 58px" }}>
            <div style={{ fontFamily: FONTS.mono, fontWeight: 700, fontSize: 20, color: recipe.palette.accent, letterSpacing: "0.08em" }}>
              {copy.hookEyebrow ?? recipe.name.toUpperCase()}
            </div>
            <div style={{ fontFamily: headingFont, fontWeight: recipe.typography.headingWeight ?? 800, fontStyle: recipe.typography.headingItalic ? "italic" : "normal", fontSize: 54, lineHeight: 1.12, color: recipe.palette.text, marginTop: 12 }}>
              {copy.midLabel ?? copy.hookHeadline ?? product}
            </div>
            {copy.midSubline ? (
              <div style={{ fontFamily: captionFont, fontSize: 28, color: recipe.palette.muted ?? recipe.palette.text, opacity: 0.85, marginTop: 14 }}>{copy.midSubline}</div>
            ) : null}
          </div>
        </>
      ) : (
        <div
          style={{
            position: "absolute",
            top: 380,
            left: 72,
            right: 72,
            height: 1020,
            background: recipe.palette.surface,
            padding: recipe.layout.mode === "polaroid" ? "24px 24px 90px" : 14,
            border: recipe.layout.borderStyle === "bold-ink" ? `5px solid ${recipe.palette.text}` : `1.5px solid ${recipe.palette.accent}`,
            boxShadow: recipe.layout.borderStyle === "bold-ink" ? `14px 14px 0px ${recipe.palette.text}` : "0 20px 50px rgba(0,0,0,0.22)",
            boxSizing: "border-box",
          }}
        >
          <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>
            <OffthreadVideo
              muted
              src={props.sourceVideoUrl}
              startFrom={Math.max(0, Math.round(currentShot.startSec * 30))}
              playbackRate={currentShot.playbackRate ?? 1.0}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: currentShot.objectPosition ?? "50% 24%", filter: recipe.layout.videoFilter }}
            />
          </div>
        </div>
      )}

      {recipe.layout.borderStyle === "hairline" ? (
        <div style={{ position: "absolute", inset: 36, border: `1px solid ${recipe.palette.accent}`, opacity: 0.65, pointerEvents: "none" }} />
      ) : null}

      {recipe.layout.grainOpacity && recipe.layout.grainOpacity > 0 ? (
        <div style={{ position: "absolute", inset: 0, opacity: recipe.layout.grainOpacity, backgroundImage: "radial-gradient(rgba(0,0,0,0.8) 1px, transparent 1px)", backgroundSize: "6px 6px", pointerEvents: "none" }} />
      ) : null}

      {/* Top Brand / Viewfinder Bar */}
      <div style={{ position: "absolute", top: 68, left: 60, right: 60, display: "flex", justifyContent: "space-between", fontFamily: FONTS.mono, fontWeight: 700, fontSize: 19, color: recipe.palette.text, zIndex: 20 }}>
        <span>{copy.brandTag ?? product}</span>
        <span style={{ color: recipe.palette.accent }}>{recipe.layout.showViewfinder ? `REC · 00:${String(Math.floor(sec)).padStart(2, "0")}` : (copy.badge ?? recipe.id.toUpperCase())}</span>
      </div>

      {/* Opening Hook Typography */}
      {frame < b1 && !isSplit ? (
        <div style={{ position: "absolute", top: 152, left: 64, right: 64, textAlign: "center", zIndex: 22 }}>
          {copy.hookEyebrow ? (
            <div style={{ fontFamily: FONTS.mono, fontWeight: 700, fontSize: 19, letterSpacing: "0.18em", textTransform: recipe.typography.uppercaseEyebrow ? "uppercase" : "none", color: recipe.palette.accent, marginBottom: 10 }}>
              {copy.hookEyebrow}
            </div>
          ) : null}
          <div style={{ fontFamily: headingFont, fontWeight: recipe.typography.headingWeight ?? 800, fontStyle: recipe.typography.headingItalic ? "italic" : "normal", fontSize: 60, lineHeight: 1.1, color: recipe.palette.text, textShadow: "0 4px 20px rgba(0,0,0,0.35)" }}>
            {copy.hookHeadline ?? product}
          </div>
        </div>
      ) : null}

      {props.stickerAssetUrl ? (
        <div style={{ position: "absolute", top: 440, right: 32, width: 310, zIndex: 28 }}>
          <Img src={props.stickerAssetUrl} style={{ width: "100%", height: "auto" }} />
        </div>
      ) : null}

      {/* Recipe-Driven Caption Strip */}
      {active ? (
        <div style={{ position: "absolute", bottom: recipe.captionStyle?.bottomPx ?? 195, left: 64, right: 64, display: "flex", justifyContent: "center", zIndex: 45 }}>
          <div
            style={{
              maxWidth: 860,
              fontFamily: captionFont,
              fontWeight: capVar === "whisper" ? 500 : 700,
              fontSize: capVar === "whisper" ? 42 : 34,
              lineHeight: 1.26,
              color: recipe.palette.captionText ?? "#FFFFFF",
              textAlign: "center",
              ...(capVar === "whisper" || capVar === "organic-shadow"
                ? { textShadow: "0 3px 16px rgba(0,0,0,0.75)" }
                : capVar === "boxed"
                  ? { background: recipe.palette.captionBg ?? "rgba(11,15,25,0.92)", border: `3px solid ${recipe.palette.accent}`, boxShadow: "6px 6px 0px rgba(0,0,0,0.65)", padding: "13px 26px" }
                  : { background: recipe.palette.captionBg ?? "rgba(15,23,42,0.82)", borderRadius: 20, padding: "14px 28px" }),
            }}
          >
            {renderInlineHighlight(active.text, active.highlight, { color: recipe.palette.captionHighlight ?? recipe.palette.accent, fontWeight: 800 })}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const StyledReel: React.FC<StyledReelProps> = (props) => {
  return (
    <AbsoluteFill>
      <AllFontsLoader />
      {props.styleId === "quiet-luxury" ? <QuietLuxuryView props={props} /> : null}
      {props.styleId === "apple-minimalist" ? <AppleMinimalistView props={props} /> : null}
      {props.styleId === "real-native-ugc" ? <RealNativeUgcView props={props} /> : null}
      {props.styleId === "warm-analog-film" ? <WarmAnalogFilmView props={props} /> : null}
      {props.styleId === "clean-clinical" ? <CleanClinicalView props={props} /> : null}
      {props.styleId === "bold-editorial-zine" ? <BoldEditorialZineView props={props} /> : null}
      {props.styleId === "blueprint-xray" ? <BlueprintXrayView props={props} /> : null}
      {props.styleId === "kinetic-launch" ? <KineticLaunchView props={props} /> : null}
      {props.customRecipe ? <CustomRecipeView props={props} recipe={props.customRecipe} /> : null}
    </AbsoluteFill>
  );
};
