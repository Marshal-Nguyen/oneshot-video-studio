# Third-Party Notices & License Boundaries

One-Shot Video Studio v4.0 keeps licensing boundaries strictly separated between bundled source code and optional runtime downloads:

| Component | License | Integration Method |
| :--- | :--- | :--- |
| **One-Shot Video Studio Core** | MIT | Root monorepo source (`src/`, `public/`, `skills/`) |
| **HyperFrames (`hyperframes@0.10.70`)** | Apache-2.0 | Standard `npm` dependency installed via `npm install` |
| **Remotion (`remotion`, `@remotion/*`)** | Remotion License | Standard `npm` dependency |
| **Voice Studio Backend & Web UI** (`services/voice-studio/`) | MIT (`Voicebox Contributors`) | Embedded lean FastAPI + static SPA source (`services/voice-studio/LICENSE`) |
| **Kokoro 82M / Whisper Base / Qwen TTS 0.6B** | Apache-2.0 / MIT | Downloaded at runtime into `~/.oneshot-studio/voice/models` (not committed to Git) |
| **Concat.app** (`jub0t/Concat`) | **AGPL-3.0** | **Not vendored in source.** Optional external macOS binary installed via `./setup.sh --with-concat` and invoked over stdio MCP; built-in FFmpeg assembly is used otherwise. |
| **Mimvox Engine** (Vietnamese voice cloning + RVC) | **PolyForm Noncommercial (NC)** | **Not vendored in source.** Optional runtime installed via `./setup.sh --with-mimvox` into `~/.oneshot-studio/voice/mimvox`; guarded in `src/clients/voice-client.ts` against commercial usage when `commercialUse: true`. |
