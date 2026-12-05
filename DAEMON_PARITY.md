# Voicy Client <-> Daemon Parity & Architecture Plan

**Branch**: `feat/daemon-parity` (branched from `master` `d1de882`)  
**Principle**: The `voicy` daemon is the **single source of truth**. `voicyClient` (Android/Tauri) acts as a **remote control** exposing every daemon capability without changing the core user interaction flow (orb + toggle/PTT mic + swipe-to-discard + quick actions).  
**Scope Lock**:
- Do **NOT** modify `voicy` daemon core files (`daemon.rs`, `main.rs`, `output.rs`, etc.).
- Daemon-side bridge changes are permitted **only** in `/mnt/sda4/projects/voicy/src/client/remote/ws_server.rs` (if needed to forward/broadcast daemon state or action results cleanly).

---

## 1. Two Open Discussion Points (Confirm Before Coding)

1. **Speech-to-Text (STT) Mode**:
   - Currently `LocalSttService.ts` captures Web Audio PCM, resamples to 16kHz, and calls `AndroidVoicy.transcribeAudioBase64(...)` once on `stop()`, running on-device Sherpa-ONNX Whisper and sending final text via `DELIVER_TEXT`.
   - Meanwhile, the daemon already exposes `ACTION: "toggle"` and `ACTION: "cancel"` in `ws_server.rs` for desktop mic recording.
   - Decision needed: Keep on-device Android Whisper as the primary dictation source while adding optional remote daemon-mic controls, and decide whether partial/streaming feedback is needed on Android.

2. **`Stop Speech` & `Queue Free` Buttons Bug**:
   - Confirmed in `src/App.tsx`: `handleStopTts()` and `handleQueueFree()` currently call `localTts.stop()` (stopping phone-side playback) and send `{ type: 'STOP_TTS' }` / `{ type: 'QUEUE_FREE' }`.
   - `ws_server.rs` ignores both frames because `ClientInMessage` requires `{ type: 'ACTION', action: 'stop_tts' }` and `{ type: 'ACTION', action: 'queue_free' }`.
   - Result: pressing `Stop Speech` or `Queue Free` on the phone stops phone TTS only, **not** desktop daemon Phonon TTS.

---

## 2. Full Daemon <-> Client Feature Gaps

### A. Broken / Unwired WebSocket Messages
- Fix `STOP_TTS` and `QUEUE_FREE` in `src/App.tsx` to send `{ type: 'ACTION', action: 'stop_tts' }` and `{ type: 'ACTION', action: 'queue_free' }`.
- Handle `STATE_UPDATE` and `ACTION_RESULT` from `ws_server.rs` (and surface `ACTION_RESULT` responses so queries like `STATUS_FULL`, `LIST_VOICES`, `TARGET:LIST`, `MODEL`, `DATASET:STATUS` populate UI state).
- Fix `App.tsx` WebSocket `useEffect` dependencies (`[daemonHost, daemonPort, activeVoice, volume]` currently closes & reconnects the WebSocket on every volume/voice change).

### B. Target & Slot Control (`0–9` / `0..=255` + `--dictate`)
- Expose primary target + slots (`0..=9` quick slots and `0..=255` support) via `TARGET:LIST`, `TARGET:<dest>`, `TARGET:<dest>:SLOT:<n>`, `TARGET:CLR_ALL`, and slot-scoped recording.
- Support switching between tmux targeted delivery and desktop dictation (`--dictate`), instead of hardcoding `is_dictate: false` on `DELIVER_TEXT`.

### C. Remote Daemon Recording, Status & Diagnostics
- Wire `ACTION: "toggle"` / `"cancel"` (and `START` / `STOP` via `ACTION`) so the phone can control/cancel desktop daemon recording & in-flight transcription.
- Fetch & display `STATUS_FULL`: daemon state (`recording`, `transcribing`, `typing`, `speaking`, `idle`), `client_mode_enabled`, process RSS/virtual memory, STT/TTS model memory, active Whisper model, TTS enabled/speaking status, and active desktop voice.

### D. STT Model & Dataset Controls
- Query available Whisper profiles (`MODEL`) and allow hot-swapping active daemon model (`MODEL:<name>`).
- View and toggle daemon dataset collection (`DATASET:STATUS`, `DATASET:AUDIO:ON/OFF`, `DATASET:TEXT:ON/OFF`).

### E. Full TTS Voice Catalog & Desktop `SPEAK`
- Replace hardcoded 9 `favoriteVoices` in `App.tsx` with the daemon's `voices.json` catalog (`LIST_VOICES`) synced from the daemon.
- Support triggering desktop speech (`ACTION: "speak"`) in addition to phone TTS playback routing (`SET_TTS_ROUTING`).
- Review local TTS fallback wording/engine state in `LocalTtsService.ts` (`AndroidVoicy` native bridge vs WebView `speechSynthesis`).

### F. Virtual Keys, Resend & Unused Components
- Expand key controls beyond `Enter`, `ESC`, `Ctrl+C`, `Alt+M` (`Backspace`, `Tab`, arrows, `Ctrl+D`, `Ctrl+Z`, and `resend` / `__VOICY_RESEND__`).
- Wire or clean up unused components (`ModelPromptDialog.tsx`, `ThinkingOrb.tsx`, `WebpOrb.tsx`, `PlexusWaveBackup.tsx`) and `onPartial` transcript preview.
