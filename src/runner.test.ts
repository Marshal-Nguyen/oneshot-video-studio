import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectVoiceBeatCuts, isHyperFramesStyle } from "./hyperframes.js";
import { evaluateVoiceSwapTier } from "./core/voice-swap.js";
import { StudioStore } from "./server/store.js";
import { StudioQueue } from "./server/queue.js";
import { createStudioApp } from "./server/app.js";
import {
  STYLE_AUDIO_PROFILES,
  STYLE_PRESET_IDS,
  alignDisplayScript,
  buildStyleCaptions,
  normalizeKeywordToken,
  resolveAudioProfileForStyle,
  solveShots,
  validateStylePreset,
  validateVariantId,
} from "./runner.js";
import type { CustomStyleRecipe } from "./styles/presets.js";

describe("oneshot-video-studio portable runner (v2.0 — HyperFrames Pro + 10 styles + custom recipes)", () => {
  it("validates variant IDs, all 10 built-in style presets, HyperFrames routing, and custom reverse-engineered recipes", async () => {
    expect(validateVariantId("v1-ig-editorial")).toBe("v1-ig-editorial");
    expect(() => validateVariantId("../escape")).toThrow();
    expect(STYLE_PRESET_IDS).toHaveLength(10);
    expect(STYLE_PRESET_IDS).toContain("creator-reel-editorial");
    expect(STYLE_PRESET_IDS).toContain("high-energy-morph");
    expect(STYLE_PRESET_IDS).toContain("blueprint-xray");
    expect(STYLE_PRESET_IDS).toContain("kinetic-launch");

    expect(isHyperFramesStyle("creator-reel-editorial")).toBe(true);
    expect(isHyperFramesStyle("high-energy-morph")).toBe(true);
    expect(isHyperFramesStyle("quiet-luxury")).toBe(false);

    const fallbackCuts = await detectVoiceBeatCuts(null, 15.0);
    expect(fallbackCuts).toHaveLength(4);
    expect(fallbackCuts[0]).toBeLessThan(fallbackCuts[1]);
    expect(fallbackCuts[1]).toBeLessThan(fallbackCuts[2]);
    expect(fallbackCuts[2]).toBeLessThan(fallbackCuts[3]);

    for (const id of STYLE_PRESET_IDS) {
      expect(validateStylePreset(id)).toBe(id);
      expect(STYLE_AUDIO_PROFILES[id]).toBeDefined();
    }
    expect(STYLE_AUDIO_PROFILES["real-native-ugc"].bgmFile).toBeNull();
    expect(STYLE_AUDIO_PROFILES["creator-reel-editorial"].sfx(15, fallbackCuts).length).toBeGreaterThanOrEqual(6);
    expect(() => validateStylePreset("invalid-preset")).toThrow();

    // Custom recipe validation & audio routing
    const customMap = new Map<string, CustomStyleRecipe>([
      [
        "paris-cafe-vlog",
        {
          id: "paris-cafe-vlog",
          name: "Paris Cafe Vlog",
          palette: { bg: "#F5EFE6", surface: "#FFFDF9", text: "#2C2119", accent: "#C87D55" },
          typography: { headingFont: "serifLuxury", headingItalic: true },
          layout: { mode: "polaroid", borderStyle: "hairline", transitionMode: "dissolve" },
          audio: { bgmMood: "luxury", bgmVolume: 0.13, sfxMode: "whisper" },
        },
      ],
    ]);
    expect(validateStylePreset("paris-cafe-vlog", customMap)).toBe("paris-cafe-vlog");
    const customAudio = resolveAudioProfileForStyle("paris-cafe-vlog", customMap);
    expect(customAudio.bgmFile).toContain("luxury_ambient.wav");
    expect(customAudio.sfx(15)).toHaveLength(1);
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

describe("oneshot-video-studio v3.0 — StudioStore, 2-Tier Voice Swap & Universal MCP Server", () => {
  it("enforces Vietnamese tonal ±10% cap vs English ±12% and script-change escalation in evaluateVoiceSwapTier", () => {
    // Vietnamese within 10% -> fast_remux
    const viFast = evaluateVoiceSwapTier({
      hasVisualMaster: true,
      oldScript: "Thật ra mình ngại kem mắt, nhưng chấm 3 hạt thấm ráo luôn.",
      newScript: null,
      oldDurationSec: 15.0,
      newDurationSec: 16.2, // +8%
      language: "vi",
      requestedMode: "auto",
    });
    expect(viFast.recommendedTier).toBe("fast_remux");
    expect(viFast.tonalThreshold).toBe(0.1);
    expect(viFast.atempoApplied).toBeGreaterThan(1.0);
    expect(viFast.atempoApplied).toBeLessThanOrEqual(1.1);

    // Vietnamese exceeding 10% (+11.5%) -> auto escalates to smart_resync
    const viEscalate = evaluateVoiceSwapTier({
      hasVisualMaster: true,
      oldScript: "Same script",
      newScript: "Same script",
      oldDurationSec: 15.0,
      newDurationSec: 16.8, // +12%
      language: "vi",
      requestedMode: "auto",
    });
    expect(viEscalate.recommendedTier).toBe("smart_resync");

    // English within 12% (+11%) -> fast_remux
    const enFast = evaluateVoiceSwapTier({
      hasVisualMaster: true,
      oldScript: "Same English script",
      newScript: "Same English script",
      oldDurationSec: 15.0,
      newDurationSec: 16.65, // +11%
      language: "en",
      requestedMode: "auto",
    });
    expect(enFast.recommendedTier).toBe("fast_remux");
    expect(enFast.tonalThreshold).toBe(0.12);

    // Script changed -> smart_resync
    const scriptChanged = evaluateVoiceSwapTier({
      hasVisualMaster: true,
      oldScript: "Original review line",
      newScript: "Completely rewritten product hook",
      oldDurationSec: 15.0,
      newDurationSec: 15.1,
      language: "vi",
      requestedMode: "auto",
    });
    expect(scriptChanged.recommendedTier).toBe("smart_resync");
    expect(scriptChanged.scriptChanged).toBe(true);
  });

  it("persists projects/variants/tokens in SQLite WAL store and exposes 15 MCP tools + remote Bearer auth guard", async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "oneshot-v3-test-"));
    const dbPath = path.join(tmpDir, "studio.db");
    const store = new StudioStore(dbPath);
    const queue = new StudioQueue(store);
    const app = createStudioApp({ store, queue, port: 17510, localToken: "local-dev-secret" });

    try {
      // 1. Store CRUD + API token SHA-256 verification
      const proj = store.createProject({
        name: "Serum Review Test",
        product: "Glow Serum",
        sourcePath: "/tmp/source.mp4",
        outDir: path.join(tmpDir, "p1"),
        clientTag: "gemini",
        tags: ["skincare", "vertical"],
      });
      expect(proj.client_tag).toBe("gemini");
      expect(store.listProjects()).toHaveLength(1);

      const createdToken = store.createApiToken("ChatGPT Test");
      expect(createdToken.token.startsWith("osvs_")).toBe(true);
      expect(store.verifyApiToken(createdToken.token)).not.toBeNull();
      expect(store.verifyApiToken("osvs_invalid")).toBeNull();

      // 2. Local REST health & styles (loopback allowed without token)
      const healthRes = await app.request("http://127.0.0.1:17510/api/v1/health");
      expect(healthRes.status).toBe(200);
      const stylesRes = await app.request("http://127.0.0.1:17510/api/v1/styles");
      expect(stylesRes.status).toBe(200);
      const stylesJson = (await stylesRes.json()) as { styles: Array<{ id: string }> };
      expect(stylesJson.styles.length).toBeGreaterThanOrEqual(10);

      // 3. Remote Host / X-Forwarded-For MUST reject without Bearer token
      const unauthRemote = await app.request("https://demo.trycloudflare.com/api/v1/projects", {
        headers: { Host: "demo.trycloudflare.com" },
      });
      expect(unauthRemote.status).toBe(401);

      // With valid Bearer token -> allowed!
      const authRemote = await app.request("https://demo.trycloudflare.com/api/v1/projects", {
        headers: {
          Host: "demo.trycloudflare.com",
          Authorization: `Bearer ${createdToken.token}`,
        },
      });
      expect(authRemote.status).toBe(200);

      // 4. Streamable HTTP MCP endpoint -> tools/list exposes all 15 tools
      const mcpRes = await app.request("http://127.0.0.1:17510/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "X-Studio-Client": "claude",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      expect(mcpRes.status).toBe(200);
      const mcpText = await mcpRes.text();
      expect(mcpText).toContain("create_video_batch");
      expect(mcpText).toContain("swap_variant_voice");
      expect(mcpText).toContain("list_styles");
      expect(mcpText).toContain("reverse_style");
      expect(mcpText).toContain("studio_doctor");

      // Remote MCP without token -> 401
      const unauthMcp = await app.request("https://demo.trycloudflare.com/mcp", {
        method: "POST",
        headers: {
          Host: "demo.trycloudflare.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      });
      expect(unauthMcp.status).toBe(401);

      store.revokeApiToken(createdToken.id);
      expect(store.verifyApiToken(createdToken.token)).toBeNull();

      // 5. LAN mode (allowLan: true) allows direct RFC1918 LAN requests & rewrites media/MCP URLs,
      //    while STILL blocking tunneled/public remote hosts without Bearer token!
      const lanApp = createStudioApp({ store, queue, port: 17510, localToken: "local-dev-secret", allowLan: true });
      const lanProjects = await lanApp.request("http://192.168.88.7:17510/api/v1/projects", {
        headers: { Host: "192.168.88.7:17510" },
      });
      expect(lanProjects.status).toBe(200);

      const lanConfigs = await lanApp.request("http://192.168.88.7:17510/api/v1/mcp/configs", {
        headers: { Host: "192.168.88.7:17510" },
      });
      expect(lanConfigs.status).toBe(200);
      const lanConfigsJson = (await lanConfigs.json()) as { studioUrl: string; httpMcpUrl: string };
      expect(lanConfigsJson.studioUrl).toBe("http://192.168.88.7:17510");
      expect(lanConfigsJson.httpMcpUrl).toBe("http://192.168.88.7:17510/mcp");

      // Public domain or proxied request MUST still fail with 401 even in LAN mode
      const lanPublicBlocked = await lanApp.request("https://demo.trycloudflare.com/api/v1/projects", {
        headers: { Host: "demo.trycloudflare.com" },
      });
      expect(lanPublicBlocked.status).toBe(401);
      const lanProxiedBlocked = await lanApp.request("http://192.168.88.7:17510/api/v1/projects", {
        headers: { Host: "192.168.88.7:17510", "X-Forwarded-For": "203.0.113.5" },
      });
      expect(lanProxiedBlocked.status).toBe(401);
    } finally {
      store.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
