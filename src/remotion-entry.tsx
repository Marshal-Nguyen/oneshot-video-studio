import React from "react";
import { Composition, registerRoot } from "remotion";
import { OverlayTrack, type OverlayTrackProps } from "./compositions/OverlayTrack.js";
import { StyledReel, type StyledReelProps } from "./compositions/StyledReel.js";

const DEFAULT_OVERLAY_PROPS: OverlayTrackProps = {
  durationSeconds: 3,
  accentColor: "#FFD400",
  showProgressBar: true,
  hookBanner: {
    badge: "HONEST REVIEW",
    headline: "Watch before buying",
    highlightWord: "Watch",
    startSec: 0,
    endSec: 2.8,
    style: "warning",
  },
  callouts: [],
  opaqueBackdrop: false,
};

const DEFAULT_STYLED_REEL_PROPS: StyledReelProps = {
  styleId: "quiet-luxury",
  durationSeconds: 15,
  sourceVideoUrl: "",
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="OverlayTrack"
        component={OverlayTrack as unknown as React.FC<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={90}
        defaultProps={DEFAULT_OVERLAY_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const p = props as unknown as OverlayTrackProps;
          const fps = 30;
          const durationSeconds = Math.max(1, Number(p.durationSeconds) || 3);
          return {
            fps,
            width: 1080,
            height: 1920,
            durationInFrames: Math.max(1, Math.round(durationSeconds * fps)),
          };
        }}
      />
      <Composition
        id="StyledReel"
        component={StyledReel as unknown as React.FC<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={450}
        defaultProps={DEFAULT_STYLED_REEL_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const p = props as unknown as StyledReelProps;
          const fps = 30;
          const durationSeconds = Math.max(1, Number(p.durationSeconds) || 15);
          return {
            fps,
            width: 1080,
            height: 1920,
            durationInFrames: Math.max(1, Math.round(durationSeconds * fps)),
          };
        }}
      />
    </>
  );
};

registerRoot(RemotionRoot);
