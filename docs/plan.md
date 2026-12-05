# Master Implementation Plan: Voicy Client UI Redesign & Daemon Parity

**Target Problem Statement**: [`docs/prompt.md`](./prompt.md)  
**Parity Audit Reference**: [`../DAEMON_PARITY.md`](../DAEMON_PARITY.md)  
**Client Repo / Branch**: `/mnt/sda4/projects/voicyClient` (branch `feat/daemon-parity`, React 19 / TypeScript 5.7 strict / Vite 6 / Tailwind CSS v4 / Tauri v2)  
**Daemon Repo / Branch**: `/mnt/sda4/projects/voicy` (branch `agent-audit`, Rust)

---

## 0. Hard Rules for Every Swarm Agent (Read First)

1. **Daemon Scope Lock**:
   - `/mnt/sda4/projects/voicy` is the **single source of truth**.
   - **ONLY** `/mnt/sda4/projects/voicy/src/client/remote/ws_server.rs` may be edited in the daemon repo.
   - **DO NOT** modify `daemon.rs`, `main.rs`, `output.rs`, `target.rs`, `tmux.rs`, `ipc.rs`, `config.rs`, `paths.rs`, or any other daemon file.
   - **DO NOT** run `./install.sh` or `cargo build` in `/mnt/sda4/projects/voicy`. Validate Rust changes **only** with `cargo check --all-targets && cargo clippy --all-targets`.
2. **Offline Phone Engines & No Desktop Mic Control**:
   - Keep on-device Sherpa-ONNX Whisper (`LocalSttService.ts` / `VoicyBridge.kt`) and Phonon 31M TTS (`LocalTtsService.ts` / `VoicyBridge.kt`) 100% offline. Do **NOT** switch STT to Android OS `SpeechRecognizer` or cloud APIs.
   - Do **NOT** add UI buttons or WS actions that start, stop, toggle, or cancel the desktop daemon's microphone.
3. **Strict Color & Surface Constraints Requested by User**:
   - Record button background fill MUST be **black** (`bg-black`) in both idle and active/recording states (NO `bg-red-600` fill on the button body; keep red outer ring/glow and red `VectorOrb` dots/lattice visible).
   - Both the **Trash Can** popup (`Trash2` icon on downward swipe) and the **Send Paper Rocket** popup (`Send` icon on upward swipe) MUST have **black background fill** (`bg-black`) — zero red background fill!
   - Upper transcript composer box MUST be **borderless** (`border-0 outline-none ring-0 bg-transparent`).
4. **Strict TypeScript Compiler Flags**:
   - `/mnt/sda4/projects/voicyClient/tsconfig.json` enforces `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`. Remove unused imports/vars immediately.
5. **Dual TTS Stop Parity**:
   - Both `Stop Speech` and `Queue Free` MUST stop phone playback (`localTts.stop()`) **AND** send `{ type: 'ACTION', action: 'stop_tts' }` or `{ type: 'ACTION', action: 'queue_free' }` to the daemon.
6. **File Ownership**:
   - Only modify or create the exact files assigned to your Worker section. Run waves in strict numeric order (**Wave 1 -> Wave 2 -> Wave 3 -> Wave 4**).

---

## 1. Swarm Roster & Execution Waves

| Wave | Worker | Owned Files (Exclusive) | Depends On | Summary of Work |
| :--- | :--- | :--- | :--- | :--- |
| **Wave 1** | **Worker 1 (`ws-bridge`)** | `/mnt/sda4/projects/voicy/src/client/remote/ws_server.rs` | None | Fix `ActionResult` replies, `SPEAK:` quoting, `DeliverText` (`is_dictate`, `slot`, `target`, `press_enter`), `KeyPress` normalization & desktop fallback, target/slot/pane/model/dataset/voice/status actions, initial handshake sync, clippy fix. |
| **Wave 1** | **Worker 2 (`types-and-css`)** | `/mnt/sda4/projects/voicyClient/src/types/voicy.ts` (new)<br>`/mnt/sda4/projects/voicyClient/src/index.css` | None | Define shared TS types matching `ws_server.rs`; add upward chevron wave `@keyframes` and drawer animation helpers in `index.css`. |
| **Wave 1** | **Worker 3 (`local-services`)** | `/mnt/sda4/projects/voicyClient/src/services/LocalSttService.ts`<br>`/mnt/sda4/projects/voicyClient/src/services/LocalTtsService.ts` | None | Fix stuck `'transcribing'` bug on empty STT transcript, track real `AudioContext.sampleRate`, fix double-callback on mic error; fix `LocalTtsService` timeout leak, Web Speech volume scaling, and add `getEngineInfo()`. |
| **Wave 2** | **Worker 4 (`daemon-client`)** | `/mnt/sda4/projects/voicyClient/src/services/DaemonClient.ts` (new) | Worker 2 | WebSocket manager with stable dependency lifecycle (no reconnect on voice/volume change), `request_id` RPC correlation, typed senders/queries for all daemon features. |
| **Wave 2** | **Worker 5 (`vector-orb`)** | `/mnt/sda4/projects/voicyClient/src/components/VectorOrb.tsx` | Worker 2 | Button-scaled orb radius/dots/strokes, ref-driven live `audioLevelRef`, zero-allocation typed-array **boid-like dot trails** while swiping up/down and clean sphere reformation at rest. |
| **Wave 2** | **Worker 6 (`target-ui`)** | `/mnt/sda4/projects/voicyClient/src/components/LotusIcon.tsx` (new)<br>`/mnt/sda4/projects/voicyClient/src/components/TargetDropdown.tsx` (new) | Worker 2 | Inline SVG lotus symbol + interactive header target pill & dropdown supporting primary target (`LotusIcon`), `0–9` quick slots, `0..=255` custom slots, live tmux pane list, `--dictate`, and `Clear All`. |
| **Wave 2** | **Worker 7 (`drawer-and-composer`)** | `/mnt/sda4/projects/voicyClient/src/components/ActionDrawer.tsx` (new)<br>`/mnt/sda4/projects/voicyClient/src/components/TranscriptComposer.tsx` (new) | Worker 2 | Borderless editable upper `<textarea>` composer + bottom slide-up modal drawer with closed-state wave-animated upward `>` arrow trigger, fixed `Stop Speech`/`Queue Free`, `/btw`, `--dictate`, `Resend`, 12 virtual keys, desktop `SPEAK` prompt, and status pill. |
| **Wave 2** | **Worker 8 (`settings-daemon-panel`)** | `/mnt/sda4/projects/voicyClient/src/components/DaemonSettingsSection.tsx` (new) | Worker 2 | Daemon telemetry (`STATUS_FULL` + memory RSS/model usage), Whisper `MODEL` hot-swapper, `DATASET` audio/text toggles, and full `voices.json` voice catalog selector with search & descriptions. |
| **Wave 3** | **Worker 9 (`app-integration`)** | `/mnt/sda4/projects/voicyClient/src/App.tsx`<br>Delete: `WebpOrb.tsx`, `ThinkingOrb.tsx`, `ModelPromptDialog.tsx`, `PlexusWaveBackup.tsx` | Workers 1–8 | Assemble new main layout, lower record button with embedded `VectorOrb`, unified Pointer swipe-up Send (black paper rocket) & swipe-down Discard (black trash), append-to-draft STT flow, dynamic engine labels, `handleHardwareBack` for overlays, delete dead components. |
| **Wave 4** | **Worker 10 (`verification`)** | Read-only checks & builds | Worker 9 | Run `cargo check --all-targets && cargo clippy --all-targets` (`voicy`), verify `git diff` scope lock, run `pnpm exec tsc --noEmit && pnpm build` (`voicyClient`). |

---

## 2. Exact Protocol Contract Between `ws_server.rs` and `voicyClient`

Every agent in Wave 1 and Wave 2 MUST use these exact JSON field names (`serde` tag = `"type"`).

### A. Client -> Daemon (`ClientInMessage`)
1. `DELIVER_TEXT`:
   ```json
   {
     "type": "DELIVER_TEXT",
     "text": "hello world",
     "is_btw": false,
     "is_dictate": false,
     "slot": 1,
     "target": null,
     "press_enter": true
   }
   ```
   - Backward-compatible defaults: `is_btw = false`, `is_dictate = false`, `slot = null`, `target = null`, `press_enter = true`.
   - Target precedence when `is_dictate == false`: `target` (if non-empty string) -> `TargetState::load().get_slot(slot)` (if `slot` is `Some`) -> `state.active_target`.
   - If `slot` is `Some(s)` and unassigned, reject cleanly with `sound::play_rejected_sound()` + `ActionResult { action: "deliver_text", success: false, message: "There are no targets attached to target <s>." }`.

2. `KEY_PRESS`:
   ```json
   {
     "type": "KEY_PRESS",
     "key": "C-c",
     "is_dictate": false,
     "slot": null,
     "target": null
   }
   ```
   - `is_dictate`, `slot`, `target` default to `false` / `null`.

3. `CLIENT_STATE`:
   ```json
   { "type": "CLIENT_STATE", "state": "IDLE" }
   ```
   Values: `"IDLE"`, `"LISTENING"`, `"TRANSMITTING"`, `"RESPONSE"`. (`ws_server.rs` lowercases.)

4. `SET_TTS_ROUTING`:
   ```json
   { "type": "SET_TTS_ROUTING", "route_to_phone": true }
   ```

5. `ACTION`:
   ```json
   {
     "type": "ACTION",
     "action": "status",
     "payload": null,
     "request_id": "req-1"
   }
   ```
   Supported `action` strings and exact `ActionResult.message` schemas:
   - `"stop_tts"` -> daemon IPC `"STOP_TTS"` -> `message`: `"ok"` (plain string)
   - `"queue_free"` -> daemon IPC `"TTS_CLEAR_AND_STOP"` -> `message`: `"ok"` (plain string)
   - `"speak"` -> `payload`: `{ "text": string, "voice"?: string, "volume"?: number }` (or plain string). Sends `SPEAK:<json_or_text>` -> `message`: `"ok"`
   - `"status"` | `"status_full"` -> daemon IPC `"STATUS_FULL"` + augmented JSON string in `message`:
     `{ "state": string, "target": string | null, "slots": Record<string, string>, "is_dictate": boolean, "is_btw": boolean, "whisper_model": string, "tts_model": string, "tts_enabled": boolean, "tts_speaking": boolean, "voice": string, "memory": { "process_rss_mb": number, "process_vmsize_mb": number, "stt_model_memory_mb": number, "tts_model_memory_mb": number }, "dataset": { "audio_enabled": boolean, "audio_dir": string, "embed_transcript": boolean, "text_enabled": boolean, "log_file": string | null }, "client_mode_enabled": boolean, "client_connected": boolean, "route_tts_to_phone": boolean }`
   - `"list_voices"` -> reads `crate::paths::get_voices_json_paths()` (fallback parsing `LIST_VOICES` text) -> JSON array string in `message`:
     `[{"name": "Alba", "description": "..."}, ...]`
   - `"target_list"` -> JSON object string in `message`:
     `{ "primary": string | null, "slots": Record<string, string> }`
   - `"target_set"` -> `payload`: `{ "target": string }` -> forwards `TARGET:<target>` (or `TARGET:none` if empty/`"clear"`/`"null"`), broadcasts `TARGETS_UPDATE`, returns JSON string `{ "primary": string | null, "slots": Record<string, string> }`.
   - `"target_slot_set"` -> `payload`: `{ "slot": number, "target": string }` (`0 <= slot <= 255`) -> forwards `TARGET:<target>:SLOT:<slot>`, broadcasts `TARGETS_UPDATE`, returns JSON string `{ "primary": string | null, "slots": Record<string, string> }`.
   - `"target_slot_clear"` -> `payload`: `{ "slot": number }` -> forwards `TARGET:none:SLOT:<slot>`, broadcasts `TARGETS_UPDATE`, returns JSON string `{ "primary": string | null, "slots": Record<string, string> }`.
   - `"target_clear_all"` -> forwards `TARGET:CLR_ALL`, broadcasts `TARGETS_UPDATE`, returns JSON string `{ "primary": null, "slots": {} }`.
   - `"list_tmux_panes"` -> queries `tmux list-panes -a` read-only -> JSON array string in `message`:
     `[{"id":"%3","label":"main:0.1","command":"nvim","active":true}]` (empty `"[]"` if tmux unavailable).
   - `"list_models"` -> forwards `"MODEL"`, parses `Active STT model: <active>` and `Available models: a, b` -> JSON string in `message`:
     `{ "active": string, "available": string[] }`
   - `"set_model"` -> `payload`: `{ "name": string }` -> forwards `MODEL:<name>`; `success = resp.starts_with("Successfully switched")`; `message = trimmed resp`.
   - `"dataset_status"` -> forwards `"STATUS_FULL"` or `"DATASET:STATUS"` -> client primarily reads dataset flags from `status`, plus `"dataset_audio"` / `"dataset_text"` return JSON `{ "audio_enabled": boolean, "text_enabled": boolean }` or updated message.
   - `"dataset_audio"` -> `payload`: `{ "enabled": boolean }` -> forwards `"DATASET:AUDIO:ON"` or `"DATASET:AUDIO:OFF"`.
   - `"dataset_text"` -> `payload`: `{ "enabled": boolean }` -> forwards `"DATASET:TEXT:ON"` or `"DATASET:TEXT:OFF"`.

   **IMPORTANT**: Do **NOT** allow desktop mic triggers (`START` / `STOP` / `TOGGLE` / `CANCEL`) from UI; in `ws_server.rs`, do NOT expose desktop mic actions in the client, and optionally keep/guard `ws_server.rs` focused strictly on remote parity actions above.

### B. Daemon -> Client (`DaemonOutMessage`)
1. `STATUS_UPDATE` (unchanged struct fields so `daemon.rs` compiles untouched):
   `{ "type": "STATUS_UPDATE", "target": "%3", "is_btw": false }`
2. `CLIENT_STATUS` (unchanged):
   `{ "type": "CLIENT_STATUS", "enabled": true }`
3. `STATE_UPDATE`:
   `{ "type": "STATE_UPDATE", "state": "idle" }`
4. `TTS_PROMPT` (unchanged):
   `{ "type": "TTS_PROMPT", "text": "..." }`
5. `TARGETS_UPDATE` (new variant in `ws_server.rs`):
   `{ "type": "TARGETS_UPDATE", "primary": "%3", "slots": { "1": "%5" } }`
6. `ACTION_RESULT` (enhanced with optional `request_id`):
   `{ "type": "ACTION_RESULT", "action": "status", "success": true, "message": "{...}", "request_id": "req-1" }`

---

## 3. Detailed Wave 1 Specifications

### Worker 1 (`ws-bridge`): `/mnt/sda4/projects/voicy/src/client/remote/ws_server.rs`

Read `/mnt/sda4/projects/voicy/src/client/remote/ws_server.rs` (`L1-351`) and verify `src/daemon.rs` compatibility constraints first.

#### Exact Changes in `ws_server.rs`:
1. **Preserve Public API Required by `src/daemon.rs`**:
   - Keep `SharedDaemonState` fields **100% identical** (`client_mode_enabled`, `client_connected`, `route_tts_to_phone`, `client_active_state`, `input_lock`, `active_target`, `is_typing`, `log_file`, `socket_path`).
   - Keep `WsServer::new`, `WsServer::start`, `WsServer::broadcast`.
   - Keep `DaemonOutMessage::StatusUpdate { target: Option<String>, is_btw: bool }`, `DaemonOutMessage::ClientStatus { enabled: bool }`, `DaemonOutMessage::StateUpdate { state: String }`, `DaemonOutMessage::TtsPrompt { text: String }`.
2. **Add Helper Functions & Update `ClientInMessage` / `DaemonOutMessage`**:
   - Add `fn default_true() -> bool { true }`.
   - Update `ClientInMessage`:
     - `DeliverText { text: String, #[serde(default)] is_btw: bool, #[serde(default)] is_dictate: bool, #[serde(default)] slot: Option<u8>, #[serde(default)] target: Option<String>, #[serde(default = "default_true")] press_enter: bool }`
     - `KeyPress { key: String, #[serde(default)] is_dictate: bool, #[serde(default)] slot: Option<u8>, #[serde(default)] target: Option<String> }`
     - Keep `ClientState { state: String }`, `SetTtsRouting { route_to_phone: bool }`.
     - Update `Action { action: String, #[serde(default)] payload: Option<serde_json::Value>, #[serde(default)] request_id: Option<String> }`.
   - Update `DaemonOutMessage`:
     - Add `#[serde(rename = "TARGETS_UPDATE")] TargetsUpdate { primary: Option<String>, slots: HashMap<u8, String> }`.
     - Add `#[serde(skip_serializing_if = "Option::is_none")] request_id: Option<String>` to `ActionResult`.
3. **Add Client Send Helpers**:
   - Notice `clients_for_worker: Arc<Mutex<HashMap<usize, WebSocket<TcpStream>>>>`:
     ```rust
     fn send_to_client(
         clients: &Arc<Mutex<HashMap<usize, WebSocket<TcpStream>>>>,
         client_id: usize,
         msg: &DaemonOutMessage,
     ) {
         if let Ok(json) = serde_json::to_string(msg) {
             if let Ok(mut map) = clients.lock() {
                 if let Some(ws) = map.get_mut(&client_id) {
                     let _ = ws.send(Message::Text(json.into()));
                 }
             }
         }
     }

     fn broadcast_msg(
         clients: &Arc<Mutex<HashMap<usize, WebSocket<TcpStream>>>>,
         msg: &DaemonOutMessage,
     ) {
         if let Ok(json) = serde_json::to_string(msg) {
             if let Ok(mut map) = clients.lock() {
                 map.retain(|_id, ws| ws.send(Message::Text(json.clone().into())).is_ok());
             }
         }
     }
     ```
   - On new connection (`start` accept block, around `ws_server.rs:110-127`), ALSO send initial `TargetsUpdate` loaded via `crate::client::local::TargetState::load()` (using `active_target` for `primary`, `ts.slots` for `slots`) and `StateUpdate { state: initial_client_state }`.
   - Pass `id` and `&clients_for_worker` into `handle_client_message(&txt, id, &clients_for_worker, &state_clone)`.
4. **Add Target Resolution & Key Normalization Helpers**:
   - `enum ResolvedTarget { Dictate, Target(Option<String>), InvalidSlot(u8) }`
   - `fn resolve_target(is_dictate: bool, target: Option<&str>, slot: Option<u8>, state: &SharedDaemonState) -> ResolvedTarget`:
     - If `is_dictate`, return `ResolvedTarget::Dictate`.
     - Else if `let Some(t) = target` where `!t.trim().is_empty()`: return `ResolvedTarget::Target(Some(t.trim().to_string()))`.
     - Else if `let Some(s) = slot`: load `TargetState::load()`, check `get_slot(s).cloned()`. If `Some(t)` return `ResolvedTarget::Target(Some(t))`; else return `ResolvedTarget::InvalidSlot(s)`.
     - Else read `state.active_target.lock().ok().and_then(|t| t.clone())`, return `ResolvedTarget::Target(active)`.
   - `fn normalize_key_for_tmux(raw: &str) -> &str`:
     Map case-insensitively:
     - `"enter"` | `"return"` -> `"Enter"`
     - `"backspace"` | `"bspace"` -> `"BSpace"`
     - `"tab"` -> `"Tab"`
     - `"escape"` | `"esc"` -> `"Escape"`
     - `"arrowup"` | `"up"` -> `"Up"`
     - `"arrowdown"` | `"down"` -> `"Down"`
     - `"arrowleft"` | `"left"` -> `"Left"`
     - `"arrowright"` | `"right"` -> `"Right"`
     - `"ctrl+c"` | `"c-c"` -> `"C-c"`
     - `"ctrl+d"` | `"c-d"` -> `"C-d"`
     - `"ctrl+z"` | `"c-z"` -> `"C-z"`
     - `"ctrl+l"` | `"c-l"` -> `"C-l"`
     - `"alt+m"` | `"m-m"` -> `"M-m"`
     - `_` -> `raw`
   - `fn send_desktop_key(key: &str) -> Result<(), String>`:
     Resolve `WAYLAND_DISPLAY` (`wayland-1` / `wayland-0` inside `XDG_RUNTIME_DIR` fallback just like `output.rs`), try `wtype` first (e.g., `"C-c"` -> `wtype -M ctrl -k c`, `"M-m"` -> `wtype -M alt -k m`, `"Enter"` -> `wtype -k Return`, `"BSpace"` -> `wtype -k BackSpace`, `"Escape"` -> `wtype -k Escape`, `"Tab"` -> `wtype -k Tab`, `"Up"`/`"Down"`/`"Left"`/`"Right"` -> `-k Up` etc.), fallback to `xdotool key` (`ctrl+c`, `alt+m`, `Return`, `BackSpace`, `Escape`, `Tab`, `Up`, etc.) if `wtype` is absent.
5. **Update `DeliverText` Handler**:
   - Check `if text.trim() == "__VOICY_RESEND__"` AND `crate::client::local::output::get_last_delivered().is_none()`: send `ActionResult { action: "resend".into(), success: false, message: "No previous message recorded to resend".into(), request_id: None }` and return early.
   - Resolve target via `resolve_target`. If `InvalidSlot(s)`, call `crate::utils::sound::play_rejected_sound()`, send `ActionResult { action: "deliver_text".into(), success: false, message: format!("There are no targets attached to target {}.", s), request_id: None }`, reset `is_typing`/`client_active_state`, return.
   - Set `client_active_state = "typing"`, `is_typing = true`, broadcast `StateUpdate { state: "typing".into() }`.
   - Call `crate::client::local::output::deliver_text_with_mode(&text, is_dictate_eff, is_btw, true, target_str, state.log_file.as_deref(), false)`.
   - If `press_enter`, call `crate::client::local::output::press_enter_key(is_dictate_eff, target_str)`.
   - Call `crate::utils::sound::play_delivered_sound()`.
   - Reset `is_typing = false`, `client_active_state = "idle"`, broadcast `StateUpdate { state: "idle".into() }`.
6. **Update `KeyPress` Handler (Fixing `ws_server.rs:263` Clippy Warning Too)**:
   - Resolve target (`resolve_target(is_dictate, target.as_deref(), slot, state)`).
   - If `InvalidSlot(s)`: send failure `ActionResult` for `"key_press"`.
   - Normalize key via `normalize_key_for_tmux(&key)`.
   - If `ResolvedTarget::Target(Some(ref t))` where `t != "none" && !t.is_empty()`: call `crate::client::local::tmux::send_key(t, norm_key)`; on Err send failure `ActionResult`.
   - Else (`Dictate`, `None`, or `"none"`): call `send_desktop_key(norm_key)`; on Err send failure `ActionResult`.
7. **Update `ClientState` Handler**:
   - Store lowercased state in `state.client_active_state` AND broadcast `DaemonOutMessage::StateUpdate { state: state_lower }` (mapping `"listening"` -> `"client_listening"`, `"transmitting"` -> `"client_transmitting"`, else as-is or `"idle"`).
8. **Update `Action` Handler & `dispatch_action`**:
   - Send all daemon IPC commands using `crate::client::ipc::send_command_to_path(&state.socket_path, cmd)`.
   - Fix `speak`: unwrap `Value::String(s)` without outer quotes -> `format!("SPEAK:{}", s)`, else `format!("SPEAK:{}", val)`.
   - Implement clean structured handlers for:
     - `"stop_tts" | "stop-tts" | "tts_stop"` -> `"STOP_TTS"`
     - `"queue_free" | "queue-free" | "tts_clear" | "clear_tts"` -> `"TTS_CLEAR_AND_STOP"`
     - `"status" | "status_full"` -> call `"STATUS_FULL"`, parse `serde_json::Value`, insert `"client_mode_enabled"`, `"client_connected"`, `"route_tts_to_phone"`, return `.to_string()`.
     - `"list_voices"` -> check `crate::paths::get_voices_json_paths()`, return JSON array string directly if parsed, else parse `"LIST_VOICES"` response `- Name: Desc` lines into `[{"name":..., "description":...}]`.
     - `"target_list"` -> build JSON `{ "primary": state.active_target..., "slots": TargetState::load().slots }`.
     - `"target_set"` -> extract `"target"` string (trim; empty/`"clear"`/`"null"` -> `"none"`), call IPC `"TARGET:<dest>"`, load `TargetState`, read `active_target`, broadcast `TargetsUpdate { primary, slots }`, return JSON `{ primary, slots }`.
     - `"target_slot_set"` -> extract `"slot"` (`u8`) and `"target"` (`String`), call IPC `"TARGET:<dest>:SLOT:<slot>"`, load `TargetState`, broadcast `TargetsUpdate`, return JSON `{ primary, slots }`.
     - `"target_slot_clear"` -> extract `"slot"` (`u8`), call IPC `"TARGET:none:SLOT:<slot>"`, load `TargetState`, broadcast `TargetsUpdate`, return JSON `{ primary, slots }`.
     - `"target_clear_all"` -> call IPC `"TARGET:CLR_ALL"`, broadcast `TargetsUpdate { primary: None, slots: HashMap::new() }`, return JSON `{ primary: null, slots: {} }`.
     - `"list_tmux_panes"` -> run `std::process::Command::new("tmux").args(["list-panes", "-a", "-F", "#{pane_id}\t#{session_name}:#{window_index}.#{pane_index}\t#{pane_current_command}\t#{?pane_active,1,0}"])`, parse TSV lines into JSON `Vec<{ id, label, command, active }>` (`[]` if tmux unavailable).
     - `"list_models"` -> call IPC `"MODEL"`, parse lines `"Active STT model: <active>"` and `"Available models: a, b"` -> JSON `{ "active": ..., "available": [...] }`.
     - `"set_model"` -> extract `"name"` -> call IPC `MODEL:<name>`, compute `success = resp.starts_with("Successfully switched")`.
     - `"dataset_status"` | `"dataset_audio"` | `"dataset_text"` -> forward `"DATASET:STATUS"`, `"DATASET:AUDIO:ON|OFF"`, `"DATASET:TEXT:ON|OFF"`.
   - Always send `DaemonOutMessage::ActionResult { action, success, message, request_id }` back via `send_to_client(clients, client_id, ...)`.
   - Notice: Do NOT expose `"toggle"`/`"cancel"` for desktop mic on new client actions (or remove `"cancel"`/`"toggle"` desktop-mic passthrough if unused, keeping unknown `custom` read/safe-only or returning error if desired; keeping `"stop_tts"`, `"queue_free"`, `"speak"`, `"status"`, and the parity actions above ensures strict adherence).

---

### Worker 2 (`types-and-css`): `src/types/voicy.ts` & `src/index.css`

#### A. Create `/mnt/sda4/projects/voicyClient/src/types/voicy.ts`
Include these exact exports (zero unused symbols):
- `export type OrbState = 'idle' | 'listening' | 'transcribing' | 'response' | 'compute';`
- `export type DeliveryTargetSelection = { kind: 'primary' } | { kind: 'slot'; slot: number } | { kind: 'dictate' };`
- `export interface DaemonMemoryUsage { process_rss_mb: number; process_vmsize_mb: number; stt_model_memory_mb: number; tts_model_memory_mb: number; }`
- `export interface DaemonDatasetStatus { audio_enabled: boolean; audio_dir: string; embed_transcript: boolean; text_enabled: boolean; log_file: string | null; }`
- `export interface DaemonStatusFull { state: string; target: string | null; slots: Record<string, string>; is_dictate: boolean; is_btw: boolean; whisper_model: string; tts_model: string; tts_enabled: boolean; tts_speaking: boolean; voice: string; memory?: DaemonMemoryUsage; dataset?: DaemonDatasetStatus; client_mode_enabled?: boolean; client_connected?: boolean; route_tts_to_phone?: boolean; }`
- `export interface VoiceCatalogEntry { name: string; description: string; }`
- `export interface TmuxPaneInfo { id: string; label: string; command: string; active: boolean; }`
- `export interface TargetsSnapshot { primary: string | null; slots: Record<string, string>; }`
- `export interface ModelsSnapshot { active: string; available: string[]; }`
- `export interface ActionResultMessage { type: 'ACTION_RESULT'; action: string; success: boolean; message: string; request_id?: string; }`
- Union `DaemonOutEvent` covering `STATUS_UPDATE`, `CLIENT_STATUS`, `STATE_UPDATE`, `TARGETS_UPDATE`, `TTS_PROMPT`, `ACTION_RESULT`, `ERROR`.
- Constants:
  - `export const FAVORITE_VOICES = ['Alba', 'Noa', 'Aldo', 'Teddy', 'Spencer', 'Alfie', 'Edwin', 'Hugh', 'Toby'] as const;`
  - `export const STORAGE_KEYS = { host: 'voicy_host', port: 'voicy_port', activeVoice: 'voicy_active_voice', volume: 'voicy_volume', isBtw: 'voicy_is_btw', phoneTts: 'voicy_phone_tts', headsetMode: 'voicy_headset_mode', targetMode: 'voicy_target_mode', draftText: 'voicy_draft_text' } as const;`

#### B. Update `/mnt/sda4/projects/voicyClient/src/index.css`
Preserve all existing rules (`@import "tailwindcss"`, `body`, `pulse-ring`, `pulse-glow`, `wave-bounce`, `.animate-pulse-ring-*`, `.animate-glow`) and **append**:
- `@keyframes drawer-arrow-wave`:
  - `0%, 100% { transform: translateY(3px); opacity: 0.28; }`
  - `45% { transform: translateY(-4px); opacity: 1; }`
- `.animate-drawer-wave-1`, `.animate-drawer-wave-2`, `.animate-drawer-wave-3` with `1.6s ease-in-out infinite` and staggered `animation-delay: 0s`, `0.2s`, `0.4s` (bottom-to-top wave ripple for upward-rotated `>` chevrons).

---

### Worker 3 (`local-services`): `src/services/LocalSttService.ts` & `src/services/LocalTtsService.ts`

1. **`LocalSttService.ts` Fixes**:
   - Add `private actualSampleRate: number = 16000;`.
   - In `start()` (`L175`): store `this.actualSampleRate = ctx.sampleRate || 16000;` so even if Android WebView ignores `sampleRate: 16000` (e.g. falls back to `48000`Hz), `transcribeAudioBase64` passes the real capture rate (`L277`).
   - Fix `catch` block in `start()` (`L212-215`): do NOT call `this.stop()` in a way that overwrites `onError` with `onFinal('')` — cleanup mic/audio resources inside a helper `private cleanupCapture()` (resetting `isListeningActive = false`, stopping tracks/processor/context/RAF, firing `onAudioLevel(0)` & `onStateChange(false)`) and call `cleanupCapture()` in both `catch` and `stop()`! Wait: still call `abandonMediaPause()` in `catch` if audio focus was requested!
   - Fix empty transcript hang in `window.onVoicyTranscript` (`L69-76`):
     Change:
     ```ts
     window.onVoicyTranscript = (text: string) => {
       if (typeof window !== 'undefined' && window.AndroidVoicy?.abandonMediaPause) {
         window.AndroidVoicy.abandonMediaPause();
       }
       if (!this.isAborted) {
         this.callbacks.onFinal?.(text.trim());
       }
     };
     ```
     Previously `if (!this.isAborted && text.trim())` silently dropped `""`, trapping `App.tsx` in `'transcribing'` forever!
   - Add `isNativeBridgeAvailable(): boolean { return typeof window !== 'undefined' && Boolean(window.AndroidVoicy); }` and return accurate engine status in `getEngineInfo()` (`isAvailable: this.isNativeBridgeAvailable()`).

2. **`LocalTtsService.ts` Fixes**:
   - Add `private safetyTimer: ReturnType<typeof setTimeout> | null = null;`.
   - Clear `this.safetyTimer` inside `finish()` and inside `stop()` before clearing `isSynthesizing` so stale timers never resolve a later `speak()` promise prematurely.
   - Set `utterance.volume = Math.max(0, Math.min(1, (options.volume ?? 100) / 100));` on Web `SpeechSynthesisUtterance` fallback (`L79-90`).
   - Add `public getEngineInfo(): { label: string; isNativePhonon: boolean }`:
     - When `typeof window !== 'undefined' && Boolean(window.AndroidVoicy?.speak)` -> `{ label: 'On-Device Phonon 31M (Native)', isNativePhonon: true }`
     - Else when `typeof window !== 'undefined' && 'speechSynthesis' in window` -> `{ label: 'Web SpeechSynthesis (Fallback)', isNativePhonon: false }`
     - Else -> `{ label: 'Unavailable', isNativePhonon: false }`.

---

## 4. Detailed Wave 2 Specifications (All Depend Strictly on Worker 2 Types)

### Worker 4 (`daemon-client`): `/mnt/sda4/projects/voicyClient/src/services/DaemonClient.ts`

Create hook `useDaemonSocket(options: UseDaemonSocketOptions): DaemonClientApi` with these **exact** exported TypeScript interfaces (so Wave 3 `App.tsx` matches 100%):

```ts
export interface UseDaemonSocketOptions {
  host: string;
  port: string;
  phoneTtsEnabled: boolean;
  onClientStatus: (enabled: boolean) => void;
  onStatusUpdate: (target: string | null, isBtw: boolean) => void;
  onStateUpdate: (state: string) => void;
  onTargetsUpdate: (snapshot: TargetsSnapshot) => void;
  onTtsPrompt: (text: string) => void;
  onActionError: (message: string) => void;
  onStatusFull: (status: DaemonStatusFull) => void;
  onVoicesLoaded: (voices: VoiceCatalogEntry[]) => void;
  onModelsLoaded: (models: ModelsSnapshot) => void;
  onTmuxPanesLoaded: (panes: TmuxPaneInfo[]) => void;
  onConnectionChange: (connected: boolean, notice: string) => void;
}

export interface DeliverTextParams {
  text: string;
  isBtw?: boolean;
  isDictate?: boolean;
  slot?: number;
  target?: string;
  pressEnter?: boolean;
}

export interface SendKeyParams {
  key: string;
  isDictate?: boolean;
  slot?: number;
  target?: string;
}

export interface DaemonClientApi {
  connected: boolean;
  deliverText: (params: DeliverTextParams) => boolean;
  sendKey: (params: SendKeyParams) => boolean;
  sendClientState: (state: 'IDLE' | 'LISTENING' | 'TRANSMITTING' | 'RESPONSE') => void;
  setTtsRouting: (routeToPhone: boolean) => void;
  stopDaemonTts: () => Promise<ActionResultMessage>;
  queueFreeDaemonTts: () => Promise<ActionResultMessage>;
  speakDesktop: (text: string, voice?: string, volumePercent?: number) => Promise<ActionResultMessage>;
  fetchStatusFull: () => Promise<DaemonStatusFull | null>;
  fetchTargets: () => Promise<TargetsSnapshot | null>;
  fetchTmuxPanes: () => Promise<TmuxPaneInfo[]>;
  setPrimaryTarget: (target: string) => Promise<ActionResultMessage>;
  setTargetSlot: (slot: number, target: string) => Promise<ActionResultMessage>;
  clearTargetSlot: (slot: number) => Promise<ActionResultMessage>;
  clearAllTargets: () => Promise<ActionResultMessage>;
  fetchModels: () => Promise<ModelsSnapshot | null>;
  setModel: (name: string) => Promise<ActionResultMessage>;
  fetchVoices: () => Promise<VoiceCatalogEntry[]>;
  setDatasetAudio: (enabled: boolean) => Promise<ActionResultMessage>;
  setDatasetText: (enabled: boolean) => Promise<ActionResultMessage>;
  refreshAll: () => Promise<void>;
}
```

Implementation Rules:
- **Reconnection Dependency Rule (Fixes `App.tsx:286` Bug)**:
  The `useEffect` managing `new WebSocket(...)` MUST depend ONLY on `[options.host, options.port]`! Store `options` inside `const optionsRef = useRef(options); optionsRef.current = options;` so changes to callbacks, `phoneTtsEnabled`, `activeVoice`, or `volume` NEVER disconnect/reconnect the socket!
- **Request/Response RPC Correlation**:
  - Track `pendingRef = useRef<Map<string, { resolve: (r: ActionResultMessage) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>>(new Map())`.
  - Helper `sendAction(action: string, payload?: unknown, timeoutMs = 6000): Promise<ActionResultMessage>`:
    - If `wsRef.current?.readyState !== WebSocket.OPEN`, return `{ type: 'ACTION_RESULT', action, success: false, message: 'Daemon disconnected' }` (or reject cleanly; resolving `{ success: false, ... }` OR catching cleanly in helpers prevents unhandled promise rejections!). Better: resolve `{ type: 'ACTION_RESULT', action, success: false, message: 'Daemon disconnected' }` when disconnected or timed out, AND inspect `res.success` inside `fetch*` helpers so callers stay clean and crash-free!
    - Generate `request_id = \`req_\${++seqRef.current}_\${Date.now()}\``.
    - Send `{ type: 'ACTION', action, payload: payload ?? null, request_id }`.
    - On `ACTION_RESULT` in `ws.onmessage`: if `data.request_id` matches `pendingRef.current`, clear timer and resolve; if `data.success === false` and unmatched, call `optionsRef.current.onActionError(data.message)`.
- **On WS `onopen`**:
  1. `setConnected(true)` + `optionsRef.current.onConnectionChange(true, 'Daemon connected')`.
  2. Send `{ type: 'SET_TTS_ROUTING', route_to_phone: optionsRef.current.phoneTtsEnabled }`.
  3. Call `refreshAll()` (`fetchStatusFull`, `fetchTargets`, `fetchVoices`, `fetchModels`, `fetchTmuxPanes`).
- **Critical Scaling & Cleanup Details**:
  - Inside `speakDesktop(text, voice, volumePercent)`: send `volume: volumePercent !== undefined ? volumePercent / 100 : undefined` (divide UI `0..100` by `100` because daemon `rodio::Sink::set_volume` takes `0.0..1.0`!).
  - After `setPrimaryTarget`, `setTargetSlot`, `clearTargetSlot`, `clearAllTargets`: parse JSON snapshot if present and call `optionsRef.current.onTargetsUpdate(...)`.
  - After `setDatasetAudio` / `setDatasetText` / `setModel`: call `fetchStatusFull()` / `fetchModels()` so UI telemetry stays synced.
  - On unmount or `(host, port)` change: clear reconnect timeout, resolve/clear all `pendingRef` timers, null `ws.onopen`/`onmessage`/`onclose`/`onerror`, call `ws.close()`.
- Do **NOT** add desktop mic control actions (`START`/`STOP`/`TOGGLE`/`CANCEL`).

---

### Worker 5 (`vector-orb`): `/mnt/sda4/projects/voicyClient/src/components/VectorOrb.tsx`

Read `VectorOrb.tsx` (`L1-237`) and `OrbState` now imported from `../types/voicy`.

#### Exact Visual & Physics Requirements:
1. **Props**:
   ```ts
   interface VectorOrbProps {
     state: OrbState;
     audioLevelRef?: React.MutableRefObject<number>;
     audioLevel?: number;
     dragOffsetYRef?: React.MutableRefObject<number>;
     isDraggingRef?: React.MutableRefObject<boolean>;
     scaleMode?: 'button' | 'full'; // default 'button'
     className?: string;
   }
   ```
   - NEVER put `audioLevelRef`, `dragOffsetYRef`, or `isDraggingRef` in `useEffect` deps (keep `[state, scaleMode]` only so animations run smoothly at 60fps without restarting RAF on touch moves!).
   - Keep `ResizeObserver` on `canvas` (with `window.addEventListener('resize', resize)` fallback) so DPR sizing stays exact even if button/container resizes cleanly. Inside `resize()`, reset `histInit = false;` so resized canvas never draws corner-to-center streaks!
   - Inside `render()`, immediately after computing `width` and `height`, guard `if (width < 4 || height < 4) { animId = requestAnimationFrame(render); return; }` so initial zero-size frames never poison typed arrays with `NaN`.
   - Export `VectorOrbProps` (`export interface VectorOrbProps { ... }`).
2. **Proportional Shrinking Inside Record Button**:
   - Radius: for `'button'` mode, use `const R = Math.min(width, height) * 0.36;` (for `'full'`, `0.44`). Using `0.36` inside a `112px` circular button (`R ≈ 40.3px`) gives comfortable padding inside the ring so audio ripples and motion trails don't get cut off abruptly at the button border.
   - Proportional Scale Factor:
     ```ts
     const refR = 115.0; // baseline large orb radius
     const orbScale = Math.max(0.42, Math.min(1.0, R / refR));
     const baseDotR = 2.1 * orbScale;   // ~0.88px - 1.0px at button size
     const strokeW = Math.max(0.32, 0.7 * orbScale); // ~0.32px - 0.38px crisp lattice
     ```
   - Use `ctx.lineWidth = strokeW;` for constellation lattice lines.
3. **Efficient Boid-Like Dot Trails on Swipe Up/Down + Orb Reformation at Rest**:
   Pre-allocate typed arrays ONCE inside `useEffect` (outside `render()` — **zero GC allocations per frame**, `O(420)` loop):
   - Constants:
     ```ts
     const N = 420;
     const TRAIL_LEN = 4; // 4 historical points per dot for fast comet trails
     ```
   - Buffers:
     - `const ox = new Float32Array(N);` (displacement X in px from rest sphere coordinate)
     - `const oy = new Float32Array(N);` (displacement Y in px from rest sphere coordinate)
     - `const velX = new Float32Array(N);`
     - `const velY = new Float32Array(N);`
     - `const histX = new Float32Array(N * TRAIL_LEN);`
     - `const histY = new Float32Array(N * TRAIL_LEN);`
     - `let histInit = false;`
     - `let prevDragY = dragOffsetYRef?.current ?? 0;`
   - Precompute deterministic per-dot boid personality traits once outside `render()`:
     - `inertia[i]`: pseudo-random `0.55..1.35` (`0.55 + 0.80 * fract(sin(i * 12.9898) * 43758.5453)`) so outer/lighter dots trail further like a cohesive flock!
     - `flockPhase[i]`: `(i % 13 - 6) * 0.14` subtle lateral spread perpendicular to vertical swipe so dots flare slightly like boids rather than moving as a rigid staircase.
   - Per-frame physics inside `render()`:
     - Read `const curDragY = dragOffsetYRef?.current ?? 0;` and `const dragging = isDraggingRef?.current ?? false;`.
     - Compute `const dragDelta = curDragY - prevDragY; prevDragY = curDragY;` (clamp extreme jumps: `Math.max(-24, Math.min(24, dragDelta))`).
     - Compute normalized motion activity `const dragSpeed = Math.abs(dragDelta);` and displacement energy.
     - For each point `i`:
       - Compute canonical sphere target `(targetX, targetY)` as before (`centerX + baseVx * R`, `centerY - baseVy * R`).
       - Apply swipe wake impulse opposite to drag movement (because container button translates by `+dragDelta`, inertial dots lag by `-dragDelta * inertia[i]` inside the button frame!):
         - `if (Math.abs(dragDelta) > 0.05) {`
           `velY[i] -= dragDelta * 0.42 * inertia[i];`
           `velX[i] += dragDelta * flockPhase[i] * (0.6 + 0.4 * (1.0 - d)) * Math.sin(time * 6.0 + i);`
           `}`
       - Spring back smoothly toward canonical orb position `(0, 0)`:
         - `const kSpring = dragging ? 0.095 : 0.19;` (softer stretch while actively swiping, brisk elastic snap-back into crisp orb upon release / at rest!)
         - `const damping = dragging ? 0.78 : 0.74;`
         - `velX[i] = (velX[i] - ox[i] * kSpring) * damping;`
         - `velY[i] = (velY[i] - oy[i] * kSpring) * damping;`
         - `ox[i] += velX[i];`
         - `oy[i] += velY[i];`
         - Softly clamp `ox[i]`, `oy[i]` within `[-R * 0.55, R * 0.55]` so trailing dots never vanish completely off-button.
         - Snap tiny residual jitter `< 0.02` when `!dragging` & `Math.abs(curDragY) < 0.5` so resting orb is rock-steady.
       - Compute final point `(drawX = targetX + ox[i], drawY = targetY + oy[i])`.
       - Update 4-slot trail history (`histX`, `histY`): if `!histInit`, initialize all `TRAIL_LEN` slots for `i` to `(drawX, drawY)`; otherwise shift `k = TRAIL_LEN - 1` down to `1`, set slot `0` to `(drawX, drawY)`.
   - Compute global `motionEnergy` (average or max `|ox[i]| + |oy[i]|` normalized `0..1`):
     - **Constellation lattice lines**: attenuate subtly when dispersed (`const latticeScale = Math.max(0.25, 1.0 - motionEnergy * 0.75);`), connecting `(projected[i].x, projected[i].y)` -> `(projected[j].x, projected[j].y)` so the lattice stretches and then cleanly locks back when the orb reforms!
     - **Boid dot trails**: when a point's displacement `dispSq = ox[i]*ox[i] + oy[i]*oy[i] > 0.45`:
       Draw 3 tapered glowing trail segments / circles (from slot `3` -> `2` -> `1`) with `strokeStyle = rgba(239, 68, 68, trailAlpha)` or decaying circles (`r * 0.72`, `r * 0.5`, `r * 0.32`) behind the head dot `(drawX, drawY)`. Keep all `fillStyle` / `beginPath()` lean!
     - Render leading dots `(drawX, drawY, r, a)` crisp in `#ef4444` (`rgba(239, 68, 68, pt.a)`).

---

### Worker 6 (`target-ui`): `src/components/LotusIcon.tsx` & `src/components/TargetDropdown.tsx`

1. **`src/components/LotusIcon.tsx`**:
   Create crisp vector inline SVG component representing a symmetric lotus flower (renders identically on all Android WebViews, inherits `currentColor`):
   ```tsx
   import React from 'react';

   interface LotusIconProps {
     size?: number;
     className?: string;
   }

   export const LotusIcon: React.FC<LotusIconProps> = ({ size = 14, className = '' }) => (
     <svg
       width={size}
       height={size}
       viewBox="0 0 24 24"
       fill="none"
       stroke="currentColor"
       strokeWidth="1.8"
       strokeLinecap="round"
       strokeLinejoin="round"
       className={className}
       aria-hidden="true"
     >
       <path d="M12 3c2.2 3.1 2.8 6.4 0 11-2.8-4.6-2.2-7.9 0-11Z" fill="currentColor" fillOpacity="0.22" />
       <path d="M12 14C9.2 12.2 7.1 9.5 6.8 6c3 .9 4.8 3.2 5.2 8Z" />
       <path d="M12 14c2.8-1.8 4.9-4.5 5.2-8-3 .9-4.8 3.2-5.2 8Z" />
       <path d="M12 15.5C8.1 15.4 5 13.7 3 10.5c3.2-.2 5.9 1.1 9 5Z" />
       <path d="M12 15.5c3.9-.1 7-1.8 9-5-3.2-.2-5.9 1.1-9 5Z" />
       <path d="M6 19.2c3.8 1 8.2 1 12 0" />
     </svg>
   );
   ```

2. **`src/components/TargetDropdown.tsx`**:
   Props:
   ```ts
   interface TargetDropdownProps {
     connected: boolean;
     isOpen: boolean;
     onToggleOpen: () => void;
     onClose: () => void;
     selection: DeliveryTargetSelection;
     onSelectDeliveryMode: (mode: DeliveryTargetSelection) => void;
     primaryTarget: string | null;
     slots: Record<string, string>;
     tmuxPanes: TmuxPaneInfo[];
     onRefreshTargets: () => void;
     onSetPrimary: (dest: string) => Promise<void>;
     onSetSlot: (slot: number, dest: string) => Promise<void>;
     onClearSlot: (slot: number) => Promise<void>;
     onClearAll: () => Promise<void>;
   }
   ```
   UI & Behavior Requirements:
   - **Header Trigger Button** (replaces static `Target:` pill):
     - Shows connection indicator + destination summary + `ChevronDown` (rotates `180deg` when open):
       - When `selection.kind === 'primary'`: renders `<LotusIcon size={12} className="text-red-400" />` + `<span>{primaryTarget && primaryTarget !== 'none' ? primaryTarget : 'dictate (fallback)'}</span>`.
       - When `selection.kind === 'slot'`: renders `<span className="text-red-400 font-bold">S{selection.slot}</span>` + `<span>{slots[String(selection.slot)] || 'unset'}</span>`.
       - When `selection.kind === 'dictate'`: renders `<Keyboard size={12} className="text-amber-400" />` + `<span>--dictate</span>`.
   - **Dropdown Popover Panel** (visible when `isOpen` is `true`, fixed/absolute right-aligned beneath header with high `z-40`, backdrop click-outside dismiss overlay):
     - Header bar inside dropdown: `"Delivery Target"` + `RefreshCw` button (`onRefreshTargets`).
     - **Section 1 — Active Delivery Routing**:
       - **Primary Target Button**: displays `<LotusIcon size={14} />` + `"Primary"` + current `primaryTarget || 'none (dictation fallback)'`, highlighted when `selection.kind === 'primary'`. Clicking selects `{ kind: 'primary' }` and closes dropdown. Quick `"Clear"` icon (`X`) next to it calls `onSetPrimary('none')` when primary is non-null.
       - **Desktop Dictate (`--dictate`) Button**: displays `<Keyboard size={14} />` + `"Desktop Dictate"` + `"Active window (wtype/ydotool)"`, highlighted when `selection.kind === 'dictate'`. Clicking selects `{ kind: 'dictate' }` and closes dropdown.
     - **Section 2 — Slots (`0–9` Quick Bar + `0..=255` Slots)**:
       - Render quick 10-button strip (`0`..`9`): assigned slots show subtle accent dot/border and tooltip/subtitle of pane ID (e.g. `%3`); tapping an assigned quick slot immediately selects `{ kind: 'slot', slot: n }`! Tapping an unassigned quick slot pre-fills the Assign input slot number to `n`.
       - Beneath quick strip, list **all configured slots** from `Object.entries(slots)` sorted numerically (`0..=255`), including slots `> 9`: each row shows `Slot #N`, destination string, a `"Use"` tap area (`onSelectDeliveryMode({ kind: 'slot', slot: N })`), a `"Lotus / Make Primary"` action or `"X"` clear action (`onClearSlot(N)`).
     - **Section 3 — Assign Primary / Slot Target**:
       - Live Tmux Panes chips (from `tmuxPanes` list, e.g., `%3 · main:0.1 (nvim)`): tapping a chip fills `draftDest` (or has 1-tap `Set Primary` / `-> Slot` buttons).
       - Text input `draftDest` (placeholder `%pane or session:window.pane`) + numeric Slot input (`0–255`, empty/blank or number; clamp `0..=255`).
       - Two action buttons: `Set Primary` (with `<LotusIcon size={12} />`) and `Set Slot #<N>`!
     - **Footer**: `"Clear All (clra)"` danger/subtle button calling `onClearAll()`.

---

### Worker 7 (`drawer-and-composer`): `src/components/TranscriptComposer.tsx` & `src/components/ActionDrawer.tsx`

1. **`src/components/TranscriptComposer.tsx`**:
   Exact exported interface:
   ```ts
   export interface TranscriptComposerProps {
     text: string;
     onChange: (value: string) => void;
     onClear: () => void;
     isRecording: boolean;
     isBtwMode: boolean;
     targetLabel: string;
   }
   ```
   Requirements:
   - Occupies the freed upper area directly below the top header (`flex-1 min-h-0 flex flex-col px-6 pt-3 pb-2`).
   - Completely **borderless editable `<textarea>`**:
     ```tsx
     <textarea
       value={text}
       onChange={(e) => onChange(e.target.value)}
       placeholder={
         isRecording
           ? text.trim()
             ? 'Listening (will append)...'
             : 'Listening on device...'
           : 'Tap orb to speak, edit here, swipe orb up to send...'
       }
       rows={4}
       className="w-full flex-1 min-h-0 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 ring-0 resize-none text-zinc-100 placeholder:text-zinc-700 text-lg leading-relaxed font-normal overflow-y-auto selection:bg-red-900/40"
     />
     ```
   - Minimal unobtrusive top utility strip (NO heavy box or border around text area): shows active modifiers subtly if set (e.g., `/btw` tag pill in red-400, `targetLabel` subtle tag, `"Appending..."` hint if `isRecording && text.trim().length > 0`, plus a small `"Clear"` button at right ONLY when `text.length > 0` calling `onClear()`).
   - User can tap `<textarea>` anytime to fix STT typos before swiping the record button up to deliver!

2. **`src/components/ActionDrawer.tsx`**:
   Exact exported interface:
   ```ts
   export interface ActionDrawerProps {
     isOpen: boolean;
     onOpen: () => void;
     onClose: () => void;
     lastAction: string;
     connected: boolean;
     clientEnabled: boolean;
     isTtsSpeaking: boolean;
     activeState: OrbState;
     isBtwMode: boolean;
     onToggleBtw: () => void;
     isDictateMode: boolean;
     onToggleDictate: () => void;
     onStopTts: () => void;
     onQueueFree: () => void;
     onResend: () => void;
     onSendKey: (key: string, label: string) => void;
     onSpeakDesktop: (text: string) => void;
     daemonStatus: DaemonStatusFull | null;
     onRefreshStatus: () => void;
     onOpenSettings: () => void;
   }
   ```
   Requirements:
   - Renders two parts (`<> ... </>`):
     1. **Closed Trigger Strip at Bottom Edge** (always rendered at bottom of main view):
        - Shows tiny muted `lastAction` single-line text directly above the trigger, then a full-width touch/pointer trigger zone (`onPointerDown` / `onPointerMove` / `onPointerUp` tracking upward drag `deltaY < -30` -> `onOpen()`, OR tap `onClick` -> `onOpen()`).
        - Displays the **wave-animated upward `>` arrow indicator**:
          Stack 3 `<ChevronRight size={15} className="-rotate-90 text-zinc-500 animate-drawer-wave-3" />`, `.animate-drawer-wave-2`, `.animate-drawer-wave-1` inside `flex flex-col items-center -space-y-2.5` so the `>` arrows point UPWARD (`^`) and ripple cleanly in a wave from bottom to top! Plus tiny muted micro-label `Actions` (`text-[9px] text-zinc-600 tracking-widest uppercase`).
     2. **Slide-Up Modal Sheet (`isOpen` overlay)**:
        - Fixed overlay `inset-0 z-50 flex flex-col justify-end`.
        - Dimmed backdrop (`bg-black/75 backdrop-blur-sm`, `onClick={onClose}`).
        - Sheet container (`bg-zinc-950 border-t border-zinc-800 rounded-t-3xl px-5 pt-3 pb-[max(env(safe-area-inset-bottom,0px),20px)] max-h-[82dvh] overflow-y-auto shadow-[0_-12px_40px_rgba(0,0,0,0.85)]`).
        - Top swipe-down handle pill: pointer drag downward `> 55px` calls `onClose()`.
        - **Section A — Speech & Delivery Modes**:
          - `Stop Speech` (`Square` icon) -> `onStopTts()`
          - `Queue Free` (`VolumeX` icon) -> `onQueueFree()`
          - `/btw` toggle button (`ON` / `OFF`) -> `onToggleBtw()`
          - `--dictate` toggle button (`ON` / `OFF`) -> `onToggleDictate()`
          - `Resend` (`RotateCcw` icon) -> `onResend()`
        - **Section B — Terminal & Desktop Virtual Keys** (canonical daemon key names!):
          - Primary row: `Enter` (`'Enter'`), `ESC` (`'Escape'`), `Ctrl+C` (`'C-c'`), `Alt+M` (`'M-m'`)
          - Extended parity row (`tmux::send_key` + desktop fallback): `Tab` (`'Tab'`), `Bksp` (`'Backspace'`), `↑` (`'Up'`), `↓` (`'Down'`), `←` (`'Left'`), `→` (`'Right'`), `Ctrl+D` (`'C-d'`), `Ctrl+Z` (`'C-z'`).
          - Call `onSendKey(key, label)` (disabled cleanly when `!clientEnabled` or `!connected`).
        - **Section C — Speak via Daemon (`SPEAK:`)**:
          - Local state `speakInput` + `Play` / `"Speak"` submit button calling `onSpeakDesktop(speakInput.trim())` and clearing `speakInput` on submit.
        - **Section D — Compact Live Daemon Status Strip**:
          - Displays daemon `daemonStatus?.state || (connected ? 'connected' : 'offline')`, `daemonStatus?.whisper_model`, `daemonStatus?.client_mode_enabled` pill, a `RefreshCw` button (`onRefreshStatus`), and a quick `"Settings"` button (`onOpenSettings`).
          - Remember: **ZERO desktop mic record/toggle/cancel buttons anywhere!**

---

### Worker 8 (`settings-daemon-panel`): `/mnt/sda4/projects/voicyClient/src/components/DaemonSettingsSection.tsx`

Exact exported interface:
```ts
export interface DaemonSettingsSectionProps {
  connected: boolean;
  statusFull: DaemonStatusFull | null;
  modelsSnapshot: ModelsSnapshot | null;
  isSwitchingModel: boolean;
  voices: VoiceCatalogEntry[];
  activeVoice: string;
  onSelectVoice: (voice: string) => void;
  onTestVoice: () => void;
  onRefreshStatus: () => void;
  onSelectModel: (name: string) => void;
  onToggleDatasetAudio: (enabled: boolean) => void;
  onToggleDatasetText: (enabled: boolean) => void;
}
```
Requirements inside `DaemonSettingsSection.tsx`:
1. **Daemon Telemetry & Diagnostics Card (`STATUS_FULL`)**:
   - Refresh button (`onRefreshStatus`).
   - Displays:
     - Daemon State (`statusFull.state`, e.g., `idle`, `speaking`, `client_listening`, `client_transmitting`, `typing`)
     - Client Bridge Mode (`statusFull.client_mode_enabled ? 'Enabled' : 'Disabled by daemon'`)
     - Active Target & Fallback (`statusFull.target || 'none (dictation fallback)'`)
     - TTS Status (`${statusFull.tts_model} · ${statusFull.tts_enabled ? (statusFull.tts_speaking ? 'Speaking' : 'Ready') : 'Disabled'} · Voice: ${statusFull.voice}`)
     - Memory Telemetry (if `statusFull.memory` exists): Process RSS (`MB`), VmSize (`MB`), STT Model (`MB`), TTS Model (`MB`).
2. **Daemon Whisper Model Hot-Swapper (`MODEL` / `MODEL:<name>`)**:
   - Shows currently active daemon Whisper model (`statusFull?.whisper_model || modelsSnapshot?.active`).
   - Lists `modelsSnapshot.available` as tappable buttons/chips; tapping a non-active model calls `onSelectModel(name)` and shows an inline `"Reloading model on daemon..."` indicator when `isSwitchingModel` is `true`.
3. **Daemon Dataset Collection Toggles (`DATASET:AUDIO`, `DATASET:TEXT`)**:
   - Audio Dataset toggle button (`statusFull?.dataset?.audio_enabled`) calling `onToggleDatasetAudio(!enabled)`, displaying `audio_dir` & `embed_transcript`.
   - Text Dataset toggle button (`statusFull?.dataset?.text_enabled`) calling `onToggleDatasetText(!enabled)`, displaying `log_file || 'none'`.
4. **Full Daemon TTS Voice Catalog (`voices.json` via `LIST_VOICES`)**:
   - Compute `catalog = voices.length > 0 ? voices : FAVORITE_VOICES.map((name) => ({ name, description: 'Bundled default voice' }))`.
   - Local `voiceQuery` filter input + `"Favorites"` vs `"All (${catalog.length})"` toggle (default `'Favorites'` so Settings stays compact, or show filtered matches automatically when typing in search box!).
   - Tapping any voice calls `onSelectVoice(voice.name)` (shows `description` subtitle cleanly).
   - Keep `Test Voice` button calling `onTestVoice()`.

---

## 5. Detailed Wave 3 Specification (`App.tsx` Assembly & Cleanup)

### Worker 9 (`app-integration`): `/mnt/sda4/projects/voicyClient/src/App.tsx` & Legacy Deletion

Read `src/App.tsx` (`L1-876`) completely before editing. Apply every change below carefully:

1. **Delete Unused Legacy Component Files**:
   - Delete `/mnt/sda4/projects/voicyClient/src/components/WebpOrb.tsx` (after importing `OrbState` from `./types/voicy`)
   - Delete `/mnt/sda4/projects/voicyClient/src/components/ThinkingOrb.tsx`
   - Delete `/mnt/sda4/projects/voicyClient/src/components/ModelPromptDialog.tsx`
   - Delete `/mnt/sda4/projects/voicyClient/src/components/PlexusWaveBackup.tsx`

2. **Clean Imports & State Setup in `App.tsx`**:
   - Import `OrbState`, `DeliveryTargetSelection`, `DaemonStatusFull`, `VoiceCatalogEntry`, `TmuxPaneInfo`, `ModelsSnapshot`, `FAVORITE_VOICES`, `STORAGE_KEYS` from `./types/voicy`.
   - Import `useDaemonSocket` from `./services/DaemonClient`.
   - Import `VectorOrb` from `./components/VectorOrb`.
   - Import `TargetDropdown` from `./components/TargetDropdown`.
   - Import `TranscriptComposer` from `./components/TranscriptComposer`.
   - Import `ActionDrawer` from `./components/ActionDrawer`.
   - Import `DaemonSettingsSection` from `./components/DaemonSettingsSection`.
   - Import Lucide icons: `Settings`, `ArrowLeft`, `Server`, `SlidersHorizontal`, `Trash2`, `Send`, `Cpu`, `Volume2` (remove unused `Mic`, `MicOff`, `Radio`, `CornerDownLeft`, `XOctagon`, `Check`, `Play`, `VolumeX`, `Square`!).
   - Persist `draftText` in state (and optionally `localStorage.getItem(STORAGE_KEYS.draftText)` so edits aren't lost on accidental rotation), `volume` (`STORAGE_KEYS.volume` default `100`), `targetMode` (`STORAGE_KEYS.targetMode` default `{ kind: 'primary' }`), `isDrawerOpen`, `isTargetMenuOpen`.
   - Refs for 60fps canvas animation without React re-renders:
     - `const audioLevelRef = useRef(0);`
     - `const dragOffsetYRef = useRef(0);`
     - `const isDraggingRef = useRef(false);`
     - `const autoSendAfterStopRef = useRef(false);`
     - `const wasSwipeGestureRef = useRef(false);`
     - `const draftTextRef = useRef(draftText);` (keep synced in `useEffect` so STT async `onFinal` callback NEVER sees stale closure state!)
   - State for smooth drag visual feedback on button & popups:
     - `const [dragY, setDragY] = useState(0);` (`< 0` = swiping UP to send, `> 0` = swiping DOWN to discard)
     - `const [isSendingAnim, setIsSendingAnim] = useState(false);`
     - Keep `[isDiscarding, setIsDiscarding]` for discard animation.

3. **Connect `useDaemonSocket` (Zero Reconnect Churn)**:
   - Wire `connected`, `daemonStatusFull`, `primaryTarget`, `slots`, `tmuxPanes`, `modelsSnapshot`, `voicesCatalog` (defaulting to favorites offline), `clientEnabled`, `isTtsSpeaking` / TTS prompt handler cleanly.
   - Do **NOT** reconnect when `activeVoice` or `volume` changes.
   - Sync `onTtsPrompt` (`phoneTtsEnabledRef`, `activeVoiceRef`, `volumeRef`): calls `localTts.speak(text, { voice, volume })`.

4. **Append-Aware STT + Auto-Send Logic**:
   - Helper `deliverCurrentText(textToSend: string)`:
     - Trims text; if empty (`textToSend.trim() === ''`), reset to idle and return.
     - Determine active target delivery options from `targetSelection` state/ref (`isBtwMode`, `isDictate: targetSelection.kind === 'dictate'`, `slot: targetSelection.kind === 'slot' ? targetSelection.slot : undefined`).
     - Call `daemon.deliverText({ text: textToSend.trim(), isBtw: isBtwMode, isDictate: ..., slot: ..., pressEnter: true })`.
     - Call `playSound('/sounds/delivered.mp3')`, clear `setDraftText('')`, send `CLIENT_STATE: 'IDLE'`, update `lastAction`.
   - In `startRecording()`:
     - Do **NOT** clear `draftText`! Keeping `draftText` untouched preserves existing text for appending!
     - Pass `onAudioLevel: (lvl) => { audioLevelRef.current = lvl; }` to `localStt.start(...)` so the button orb waves reactively with speech amplitude!
     - Pass `onFinal: (text) => { ... }`:
       - Compute `const incoming = text.trim();`
       - Build merged draft using `draftTextRef.current` (`const base = draftTextRef.current; const nextText = !incoming ? base : !base.trim() ? incoming : \`\${base}\${/\\s$/.test(base) ? '' : ' '}\${incoming}\`;`).
       - `setDraftText(nextText);`
       - Check `if (autoSendAfterStopRef.current)`:
         - `autoSendAfterStopRef.current = false;`
         - `if (nextText.trim()) { deliverCurrentText(nextText); } else { setActiveState('idle'); daemon.sendClientState('IDLE'); setLastAction('Nothing captured'); }`
       - Else:
         - `setActiveState('idle'); daemon.sendClientState('IDLE'); setLastAction(incoming ? 'Transcript added — edit or swipe up to send' : 'No speech detected');`
     - Pass `onError: (err) => { autoSendAfterStopRef.current = false; setIsRecording(false); setActiveState('idle'); daemon.sendClientState('IDLE'); setLastAction(\`STT notice: \${err}\`); }`.

5. **Unified Record Button Pointer Swipe Gestures (Swipe Up = Send, Swipe Down = Discard)**:
   Replace `onTouchStart` / `onTouchMove` / `onTouchEnd` on the record button wrapper with **Pointer Events** (`touch-none` class on wrapper + `onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel` using `e.currentTarget.setPointerCapture(e.pointerId)`):
   - Thresholds:
     - `SWIPE_ACTIVATE_PX = 18` (show Trash / Send popup & consider drag active)
     - `DISCARD_TRIGGER_PX = 85` (downward swipe)
     - `SEND_TRIGGER_PX = 85` (upward swipe)
     - `TAP_SLOP_PX = 12` (`if (Math.abs(deltaY) > 12) wasSwipeGestureRef.current = true;` so `onClick` NEVER accidentally toggles recording after a swipe!)
   - **On `onPointerMove`**:
     - `const deltaY = e.clientY - pointerStartYRef.current;`
     - Wait: allow `deltaY > 0` (downward swipe) **only when `isRecordingRef.current`** (for cancelling active recording), OR clamp slight downward bounce? Allowing `deltaY > 0` only when `isRecordingRef.current` ensures idle users can't trigger discard accidentally while giving full downward drag when recording!
     - Allow `deltaY < 0` (upward swipe) whenever **`isRecordingRef.current || Boolean(draftTextRef.current.trim())`**!
     - Update `dragOffsetYRef.current = clampedDeltaY` (e.g. clamped `[-115, 115]`) and `setDragY(clampedDeltaY)`.
   - **On `onPointerUp` / release**:
     - Release pointer capture, set `isDraggingRef.current = false`.
     - If `deltaY >= DISCARD_TRIGGER_PX && isRecordingRef.current`:
       - Call `discardRecording()` (which aborts STT and resets `dragY`/`dragOffsetYRef`).
     - Else if `deltaY <= -SEND_TRIGGER_PX`:
       - Trigger **Swipe Up Send**:
         - If `isRecordingRef.current`: set `autoSendAfterStopRef.current = true`, animate brief send bounce or snap back & call `stopRecording()` (which will auto-deliver merged `draftText` as soon as Whisper finishes!).
         - Else if `draftTextRef.current.trim()`: trigger brief `setIsSendingAnim(true)` (button slides up cleanly and returns in `240ms`), call `deliverCurrentText(draftTextRef.current)`!
     - Else: reset `dragOffsetYRef.current = 0; setDragY(0);`.
   - **On `onClick` of Record Button**:
     - `if (wasSwipeGestureRef.current) { wasSwipeGestureRef.current = false; return; }`
     - Otherwise call `toggleRecording()`.

6. **New Main Screen Layout (`!showSettings`)**:
   Strict top-to-bottom vertical architecture matching user's redesign:
   1. **Top Header (`<header>`)**:
      - Left: connection status dot (`emerald-500` / `red-500`) + `"VOICY CLIENT"` wordmark.
      - Right: `<TargetDropdown ... />` (with `<LotusIcon />` on primary!) + `<Settings />` gear toggle button (`ArrowLeft` when in Settings).
   2. **Upper Editable Borderless Transcript Box (`<TranscriptComposer />`)**:
      - Uses the entire freed upper space (`flex-1 min-h-0`) cleanly beneath `<header>`.
   3. **Send Paper Rocket Popup (Directly ABOVE Record Button)**:
      - Visible when `dragY < -18 || isSendingAnim` (`opacity-100 scale-100` vs `opacity-0 scale-75 pointer-events-none`).
      - Popup circle **MUST have black background fill (`bg-black`)** — **NO `bg-red-600` fill**:
        - Armed (`dragY <= -65 || isSendingAnim`): `bg-black border-red-500 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.45)] animate-bounce`
        - Approaching: `bg-black border-zinc-700 text-zinc-400`
        - Icon inside: `<Send size={22} />` (paper rocket icon!).
   4. **Repositioned Lower Circular Record Button (`w-28 h-28 rounded-full`)**:
      - Positioned in the lower-middle / lower third (`shrink-0 flex flex-col items-center justify-center pb-2`) while keeping generous clearance below for the Trash Can drop popup + bottom Drawer trigger!
      - Surrounding rings (preserved exact interaction effects):
        - Recording ping (`bg-red-600/20 animate-ping`) when `isRecording && !isDiscarding`
        - Model loading spinner ring (`border-t-red-500 animate-spin`) when `isModelLoading`
        - TTS speaking dashed spinner & pulse rings (`border-red-500`) when `isTtsSpeaking || activeState === 'response'`
      - Button styles:
        - Transform synced to drag:
          - `isDiscarding`: `translateY(120px) scale(0.15)` (`opacity: 0`)
          - `isSendingAnim`: `translateY(-95px) scale(0.75)` (`opacity: 0.2`)
          - `dragY !== 0`: `translateY(${dragY}px) scale(${Math.max(0.72, 1 - Math.abs(dragY) / 220)})`
        - Background fill: **ALWAYS BLACK (`bg-black`)**!
          - Disabled: `bg-black border-zinc-800 opacity-50 cursor-not-allowed`
          - Recording: `bg-black border-red-500 shadow-[0_0_35px_rgba(239,68,68,0.55)] ring-4 ring-red-950/80` (**NO red background fill!**)
          - Idle: `bg-black border-zinc-800 hover:border-red-900/60`
      - Inside button (NO `Mic` or `MicOff` icon!):
        ```tsx
        <VectorOrb
          state={activeState}
          audioLevelRef={audioLevelRef}
          dragOffsetYRef={dragOffsetYRef}
          isDraggingRef={isDraggingRef}
          scaleMode="button"
          className="pointer-events-none"
        />
        ```
   5. **Trash Can Drop Popup (Directly BELOW Record Button)**:
      - Visible when `dragY > 18 || isDiscarding`.
      - Popup circle **MUST have black background fill (`bg-black`)** — **NO `bg-red-600` fill**:
        - Armed (`dragY >= 65 || isDiscarding`): `bg-black border-red-500 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.45)] animate-bounce`
        - Approaching: `bg-black border-zinc-700 text-zinc-400`
        - Icon inside: `<Trash2 size={22} />`.
   6. **Bottom Slide-Up Action Drawer & Wave-Animated Upward `>` Arrow (`<ActionDrawer />`)**:
      - Anchored cleanly at bottom edge (`shrink-0`). When closed, renders only subtle `lastAction` line + upward wave-animated `>` chevrons trigger. When opened, renders full modal controls.

7. **Updated Settings View (`showSettings === true`)**:
   - Keep existing sections: Sherpa Whisper ONNX Model Loader, On-Device Processing Engine (updating STT label to `sttAvailable ? 'On-Device Sherpa-ONNX Whisper' : 'Native Bridge Unavailable'` and TTS label cleanly using **`localTts.getEngineInfo().label`** instead of stale `"Local SpeechSynthesis (Active)"`!), Daemon Connection Settings, Interaction & Audio Routing (`Play Daemon TTS on Phone`, `Headset Button Behavior`), Audio Volume Slider (`0..100%`, persisted to `localStorage`).
   - Replace hardcoded `favoriteVoices` block cleanly with `<DaemonSettingsSection />` (or embed Voice Catalog + Daemon Telemetry + Model Hot-Swapper + Dataset Audio/Text Toggles cleanly via `<DaemonSettingsSection />`).

8. **Android Hardware Back Button Integration (`window.handleHardwareBack`)**:
   In `useEffect` (`MainActivity.kt` evaluates `window.handleHardwareBack()`), close in priority order:
   1. If `isTargetMenuOpen`: close menu, return `'true'`.
   2. Else if `isDrawerOpen`: close drawer, return `'true'`.
   3. Else if `showSettings`: close settings, return `'true'`.
   4. Else return `'false'`.

---

## 6. Wave 4 Verification Checklist (Worker 10)

After Wave 3 completes, Worker 10 MUST execute these exact checks and report verbatim results:

1. **Daemon Scope Verification**:
   ```bash
   git -C /mnt/sda4/projects/voicy diff --name-only
   ```
   Expected: **ONLY** `src/client/remote/ws_server.rs` changed among tracked Rust files (besides pre-existing workspace files like `session.sh` if already modified). **Zero** edits in `daemon.rs`, `main.rs`, `output.rs`, `target.rs`, `tmux.rs`, `config.rs`, etc.
2. **Daemon Rust Check & Clippy** (strictly NO `./install.sh` or `cargo build`):
   ```bash
   cargo check --manifest-path /mnt/sda4/projects/voicy/Cargo.toml --all-targets
   cargo clippy --manifest-path /mnt/sda4/projects/voicy/Cargo.toml --all-targets
   ```
   Expected: exit `0`, zero errors, zero warnings in `ws_server.rs`.
3. **Client TypeScript & Vite Bundle Check**:
   ```bash
   pnpm --dir /mnt/sda4/projects/voicyClient exec tsc --noEmit
   pnpm --dir /mnt/sda4/projects/voicyClient build
   ```
   Expected: exit `0`, zero TS errors (`strict`, `noUnusedLocals`, `noUnusedParameters` all green), clean `dist/` bundle.
4. **Checklist Audit Against User Spec**:
   - Record button contains `VectorOrb` (scaled down, dots & stroke thinner, live audio reactive, boid trails on swipe up/down, settles to orb at rest), NO mic icon inside, black background fill (`bg-black`).
   - Both Trash Can and Send Paper Rocket popups have black fill (`bg-black`).
   - Upper borderless editable transcript box receives STT text, appends when recording again with existing text, delivers on swipe up (after editing OR immediately/while recording).
   - Main screen bottom button grid moved into bottom slide-up modal drawer; closed bottom edge shows wave-animated upward `>` arrow chevrons.
   - `Stop Speech` and `Queue Free` stop both local `localTts.stop()` AND daemon `ACTION: stop_tts` / `ACTION: queue_free`.
   - Top bar Target pill is an interactive dropdown backed by daemon primary target (marked with `<LotusIcon />`), `0–9` quick slots, `0..=255` arbitrary slots, live tmux panes, and `--dictate`.
   - No desktop microphone start/stop/toggle controls anywhere; STT and TTS stay 100% offline on-device.
