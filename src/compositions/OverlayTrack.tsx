import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export interface HookBannerProps {
  badge?: string;
  headline: string;
  highlightWord?: string;
  subtext?: string;
  startSec?: number;
  endSec?: number;
  accentColor?: string;
  style?: "warning" | "viral" | "minimal";
}

export interface CalloutItemProps {
  id?: string;
  startSec: number;
  endSec: number;
  label: string;
  sublabel?: string;
  position?: "top-left" | "top-right" | "upper-center" | "lower-center";
  accentColor?: string;
  /** Optional normalized target coordinates (0..1) on the 1080×1920 frame to draw a pulsing focus ring. */
  targetX?: number;
  targetY?: number;
  /** Focus ring radius in pixels on the 1080-wide canvas (default 115). */
  targetRadius?: number;
}

export interface OverlayTrackProps {
  durationSeconds: number;
  accentColor?: string;
  fontFamily?: string;
  showProgressBar?: boolean;
  hookBanner?: HookBannerProps | null;
  callouts?: CalloutItemProps[];
  /** When true renders an opaque studio backdrop (for standalone hook plates); default false = transparent alpha. */
  opaqueBackdrop?: boolean;
}

const DEFAULT_FONT_STACK = '"Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif';

function renderHighlighted(text: string, highlightWord?: string, accentColor = "#FFD400"): React.ReactNode {
  if (!highlightWord || !highlightWord.trim()) return text;
  const escaped = highlightWord.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "i"));
  return parts.map((part, i) =>
    part.toLowerCase() === highlightWord.trim().toLowerCase() ? (
      <span
        key={i}
        style={{
          display: "inline-block",
          background: accentColor,
          color: "#09090b",
          padding: "2px 18px",
          borderRadius: 16,
          margin: "0 4px",
        }}
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function safeExit(local: number, total: number, fadeFrames: number): number {
  if (total <= 2) return 1;
  const start = Math.max(0, total - fadeFrames);
  if (start >= total) return 1;
  return interpolate(local, [start, total], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

const HookBanner: React.FC<{ hook: HookBannerProps; fontStack: string }> = ({ hook, fontStack }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const startFrame = Math.round((hook.startSec ?? 0) * fps);
  const endFrame = Math.round((hook.endSec ?? 3.0) * fps);
  if (endFrame <= startFrame || frame < startFrame || frame >= endFrame) return null;

  const local = frame - startFrame;
  const total = endFrame - startFrame;
  const enter = spring({ frame: local, fps, config: { damping: 12, stiffness: 210, mass: 0.7 } });
  const exitOpacity = safeExit(local, total, 8);
  const exitStart = Math.max(0, total - 8);
  const exitY =
    total <= 2 || exitStart >= total
      ? 0
      : interpolate(local, [exitStart, total], [0, -36], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

  const isMinimal = hook.style === "minimal";
  const isWarning = hook.style === "warning";
  // Default badges stay English to prevent AR-11 geo-leak on US/AU/EU runs when omitted
  const accent = hook.accentColor ?? (isWarning ? "#EF4444" : "#FFD400");
  const badgeText = hook.badge ?? (isWarning ? "READ BEFORE BUYING" : isMinimal ? "" : "HONEST REVIEW");
  const badgeColor = isWarning ? "#ffffff" : "#09090b";
  const pulse = 1 + 0.03 * Math.sin(local * 0.35);

  return (
    <div
      style={{
        position: "absolute",
        top: 195,
        left: 68,
        right: 68,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        opacity: Math.min(1, enter * 1.4) * exitOpacity,
        transform: `translateY(${(1 - enter) * -65 + exitY}px) scale(${0.84 + 0.16 * enter})`,
      }}
    >
      <div
        style={{
          width: "100%",
          boxSizing: "border-box",
          background: isMinimal ? "rgba(9, 11, 20, 0.76)" : "rgba(9, 11, 20, 0.86)",
          border: `${isMinimal ? 2 : 4}px solid ${accent}`,
          borderRadius: isMinimal ? 26 : 34,
          padding: isMinimal ? "24px 32px" : "28px 36px 32px",
          boxShadow: "0 20px 52px rgba(0,0,0,0.55)",
          textAlign: "center",
          fontFamily: fontStack,
        }}
      >
        {badgeText ? (
          <div
            style={{
              display: "inline-block",
              background: accent,
              color: badgeColor,
              fontSize: 27,
              fontWeight: 900,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              padding: "9px 24px",
              borderRadius: 999,
              marginBottom: 16,
              transform: `scale(${pulse})`,
            }}
          >
            {badgeText}
          </div>
        ) : null}
        <div
          style={{
            color: "#ffffff",
            fontSize: isMinimal ? 52 : 56,
            fontWeight: 900,
            lineHeight: 1.15,
            letterSpacing: "-0.015em",
            textShadow: "0 4px 14px rgba(0,0,0,0.45)",
          }}
        >
          {renderHighlighted(hook.headline, hook.highlightWord, isWarning ? "#FFD400" : accent)}
        </div>
        {hook.subtext ? (
          <div
            style={{
              marginTop: 14,
              color: "#e2e8f0",
              fontSize: 31,
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            {hook.subtext}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const TimedCallout: React.FC<{ item: CalloutItemProps; fontStack: string }> = ({ item, fontStack }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const startFrame = Math.round(item.startSec * fps);
  const endFrame = Math.round(item.endSec * fps);
  if (endFrame <= startFrame || frame < startFrame || frame >= endFrame) return null;

  const local = frame - startFrame;
  const total = endFrame - startFrame;
  const enter = spring({ frame: local, fps, config: { damping: 13, stiffness: 230, mass: 0.65 } });
  const exit = safeExit(local, total, 7);
  const accent = item.accentColor ?? "#FFD400";

  const posStyles: Record<NonNullable<CalloutItemProps["position"]>, React.CSSProperties> = {
    "top-left": { top: 210, left: 68, maxWidth: 680 },
    "top-right": { top: 210, right: 68, maxWidth: 680 },
    "upper-center": { top: 210, left: 80, right: 80, textAlign: "center" },
    "lower-center": { bottom: 540, left: 80, right: 80, textAlign: "center" },
  };
  const pos = posStyles[item.position ?? "upper-center"];

  const hasTarget = typeof item.targetX === "number" && typeof item.targetY === "number";
  const tx = (item.targetX ?? 0.5) * width;
  const ty = (item.targetY ?? 0.5) * height;
  const baseRadius = item.targetRadius ?? 115;
  const ringPulse = 1 + 0.035 * Math.sin(local * 0.3);
  const pulsedRadius = baseRadius * ringPulse;
  const circumference = 2 * Math.PI * pulsedRadius;
  const ringProgress =
    total <= 3
      ? 1
      : interpolate(local, [1, Math.min(total - 1, 15)], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.out(Easing.cubic),
        });

  return (
    <>
      {hasTarget ? (
        <svg
          width={width}
          height={height}
          style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: exit }}
        >
          <circle
            cx={tx}
            cy={ty}
            r={pulsedRadius}
            fill="none"
            stroke="rgba(0,0,0,0.55)"
            strokeWidth={16}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ringProgress)}
            strokeLinecap="round"
            transform={`rotate(-90 ${tx} ${ty})`}
          />
          <circle
            cx={tx}
            cy={ty}
            r={pulsedRadius}
            fill="none"
            stroke={accent}
            strokeWidth={9}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ringProgress)}
            strokeLinecap="round"
            transform={`rotate(-90 ${tx} ${ty})`}
          />
        </svg>
      ) : null}

      <div
        style={{
          position: "absolute",
          ...pos,
          boxSizing: "border-box",
          opacity: Math.min(1, enter * 1.4) * exit,
          transform: `translateY(${(1 - enter) * 34}px) scale(${0.86 + 0.14 * enter})`,
          fontFamily: fontStack,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            flexDirection: "column",
            gap: 6,
            boxSizing: "border-box",
            background: "rgba(9, 11, 20, 0.86)",
            borderLeft: `10px solid ${accent}`,
            borderRadius: 22,
            padding: "20px 30px",
            boxShadow: "0 16px 40px rgba(0,0,0,0.48)",
          }}
        >
          <div style={{ color: accent, fontSize: 38, fontWeight: 900, lineHeight: 1.15 }}>{item.label}</div>
          {item.sublabel ? (
            <div style={{ color: "#f8fafc", fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>{item.sublabel}</div>
          ) : null}
        </div>
      </div>
    </>
  );
};

export const OverlayTrack: React.FC<OverlayTrackProps> = ({
  accentColor = "#FFD400",
  fontFamily,
  showProgressBar = true,
  hookBanner = null,
  callouts = [],
  opaqueBackdrop = false,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));
  const fontStack = fontFamily ? `"${fontFamily}", ${DEFAULT_FONT_STACK}` : DEFAULT_FONT_STACK;

  return (
    <AbsoluteFill
      style={{
        background: opaqueBackdrop ? "radial-gradient(circle at 50% 30%, #1e1b4b 0%, #09090b 75%)" : "transparent",
      }}
    >
      {showProgressBar ? (
        <div
          style={{
            position: "absolute",
            top: 118,
            left: 64,
            right: 64,
            height: 10,
            borderRadius: 999,
            background: "rgba(255,255,255,0.22)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${(progress * 100).toFixed(2)}%`,
              background: accentColor,
              borderRadius: 999,
              boxShadow: `0 0 18px ${accentColor}`,
            }}
          />
        </div>
      ) : null}

      {hookBanner ? <HookBanner hook={hookBanner} fontStack={fontStack} /> : null}
      {callouts.map((item, idx) => (
        <TimedCallout key={item.id ?? `${idx}-${item.startSec}`} item={item} fontStack={fontStack} />
      ))}
    </AbsoluteFill>
  );
};
