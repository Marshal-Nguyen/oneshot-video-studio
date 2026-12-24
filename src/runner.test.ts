import { describe, expect, it } from "vitest";
import {
  STYLE_AUDIO_PROFILES,
  STYLE_PRESET_IDS,
  alignDisplayScript,
  buildStyleCaptions,
  normalizeKeywordToken,
  solveShots,
  validateStylePreset,
  validateVariantId,
} from "./runner.js";

describe("oneshot-video-studio portable runner", () => {
  it("validates variant IDs and all 6 style presets", () => {
    expect(validateVariantId("v1-ig-luxury")).toBe("v1-ig-luxury");
    expect(() => validateVariantId("../escape")).toThrow();
    expect(STYLE_PRESET_IDS).toHaveLength(6);
    for (const id of STYLE_PRESET_IDS) {
      expect(validateStylePreset(id)).toBe(id);
      expect(STYLE_AUDIO_PROFILES[id]).toBeDefined();
    }
    expect(STYLE_AUDIO_PROFILES["real-native-ugc"].bgmFile).toBeNull();
    expect(() => validateStylePreset("invalid-preset")).toThrow();
  });

  it("solves Voice-First shot durations and aligns captions across pauses", () => {
    const solved = solveShots(
      [
        { role: "a", start: 0.5, end: 4.0, snapToBoundaries: false },
        { role: "b", start: 5.0, end: 9.0, snapToBoundaries: false },
      ],
      { info: { duration: 20, width: 1080, height: 1920, hasAudio: true, sizeBytes: 1000 }, sceneCuts: [], silences: [] },
      9.0
    );
    expect(solved.totalDuration).toBeGreaterThan(8.8);
    expect(solved.totalDuration).toBeLessThan(9.5);

    const words = alignDisplayScript(
      "Thật ra mình ngại kem mắt, nhưng chấm 3 hạt thấm ráo luôn.",
      [
        { text: "Thật", start: 0.0, end: 0.2 },
        { text: "ra", start: 0.2, end: 0.35 },
        { text: "mình", start: 0.35, end: 0.55 },
        { text: "ngại", start: 0.55, end: 0.8 },
        { text: "kem", start: 0.8, end: 1.0 },
        { text: "mắt,", start: 1.0, end: 1.3 },
        { text: "nhưng", start: 1.6, end: 1.85 },
        { text: "chấm", start: 1.85, end: 2.1 },
        { text: "ba", start: 2.1, end: 2.3 },
        { text: "hạt", start: 2.3, end: 2.5 },
        { text: "thấm", start: 2.5, end: 2.75 },
        { text: "ráo", start: 2.75, end: 3.0 },
        { text: "luôn.", start: 3.0, end: 3.3 },
      ],
      3.3
    );
    expect(normalizeKeywordToken("i7-10700KF")).toBe("i710700kf");
    const cues = buildStyleCaptions(words, ["ngại kem mắt,", "thấm ráo luôn."]);
    expect(cues).toHaveLength(2);
    expect(cues[0].highlight).toBe("ngại kem mắt,");
    expect(cues[1].highlight).toBe("thấm ráo luôn.");
    expect(cues[0].endSec).toBeLessThanOrEqual(cues[1].startSec);
  });
});
