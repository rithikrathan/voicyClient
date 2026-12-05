import { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Cpu,
  Database,
  HardDrive,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Search,
  Server,
  Star,
  Volume2,
} from 'lucide-react';
import {
  FAVORITE_VOICES,
  type DaemonStatusFull,
  type ModelsSnapshot,
  type VoiceCatalogEntry,
} from '../types/voicy';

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

const FAVORITES = new Set<string>(FAVORITE_VOICES);

const formatMb = (value?: number): string =>
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)} MB` : '—';

const formatState = (state: string): string => {
  if (!state) return 'unknown';
  return state.replace(/_/g, ' ');
};

function TelemetryRow({
  label,
  value,
  mono = true,
  tone,
}: {
  label: string;
  value: string;
  mono?: boolean;
  tone?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="text-zinc-400 shrink-0">{label}</span>
      <span
        className={`text-right break-words ${mono ? 'font-mono text-[11px]' : 'text-[11px]'} ${
          tone ?? 'text-zinc-200'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function ModePill({ enabled, onLabel = 'ON', offLabel = 'OFF' }: { enabled: boolean; onLabel?: string; offLabel?: string }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold tracking-wide ${
        enabled ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'
      }`}
    >
      {enabled ? onLabel : offLabel}
    </span>
  );
}

export function DaemonSettingsSection({
  connected,
  statusFull,
  modelsSnapshot,
  isSwitchingModel,
  voices,
  activeVoice,
  onSelectVoice,
  onTestVoice,
  onRefreshStatus,
  onSelectModel,
  onToggleDatasetAudio,
  onToggleDatasetText,
}: DaemonSettingsSectionProps) {
  const [voiceQuery, setVoiceQuery] = useState('');
  const [showAllVoices, setShowAllVoices] = useState(false);

  const catalog = useMemo<VoiceCatalogEntry[]>(() => {
    if (voices.length > 0) return voices;
    return FAVORITE_VOICES.map((name) => ({ name, description: 'Bundled default voice' }));
  }, [voices]);

  const query = voiceQuery.trim().toLowerCase();
  const matchingVoices = useMemo(() => {
    if (!query) return null;
    return catalog.filter(
      (voice) =>
        voice.name.toLowerCase().includes(query) || voice.description.toLowerCase().includes(query),
    );
  }, [catalog, query]);

  const favoriteVoices = useMemo(() => {
    const favorites = catalog.filter((voice) => FAVORITES.has(voice.name));
    const withActive = favorites.some((voice) => voice.name === activeVoice)
      ? favorites
      : [{ name: activeVoice, description: 'Currently selected voice' }, ...favorites];
    return withActive.length > 0 ? withActive : catalog;
  }, [catalog, activeVoice]);

  const visibleVoices = matchingVoices ?? (showAllVoices ? catalog : favoriteVoices);

  const activeModel = statusFull?.whisper_model || modelsSnapshot?.active || null;
  const availableModels = modelsSnapshot?.available ?? [];
  const dataset = statusFull?.dataset;
  const audioEnabled = dataset?.audio_enabled ?? false;
  const textEnabled = dataset?.text_enabled ?? false;
  const memory = statusFull?.memory;

  const ttsLabel = statusFull
    ? `${statusFull.tts_model} · ${
        statusFull.tts_enabled ? (statusFull.tts_speaking ? 'Speaking' : 'Ready') : 'Disabled'
      } · Voice: ${statusFull.voice}`
    : 'Not synced with daemon';

  return (
    <div className="space-y-5">
      {/* Daemon Telemetry & Diagnostics */}
      <div className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
          <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
            <Activity size={15} /> Daemon Telemetry
          </h2>
          <div className="flex items-center gap-2">
            <span
              className={`flex items-center gap-1.5 text-[10px] font-mono ${
                connected ? 'text-emerald-400' : 'text-zinc-500'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
                }`}
              />
              {connected ? 'linked' : 'offline'}
            </span>
            <button
              type="button"
              onClick={onRefreshStatus}
              aria-label="Refresh daemon status"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-red-900 text-[10px] font-mono text-zinc-300 hover:text-white transition active:scale-95"
            >
              <RefreshCw size={10} className="text-red-400" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-2.5">
          <TelemetryRow
            label="Daemon State"
            value={formatState(statusFull?.state ?? (connected ? 'connected' : 'offline'))}
            tone={
              statusFull?.state === 'speaking'
                ? 'text-red-300'
                : statusFull?.state
                  ? 'text-emerald-300'
                  : 'text-zinc-500'
            }
          />
          <TelemetryRow
            label="Client Bridge Mode"
            value={
              statusFull
                ? statusFull.client_mode_enabled
                  ? 'Enabled'
                  : 'Disabled by daemon'
                : 'unknown'
            }
            tone={statusFull?.client_mode_enabled ? 'text-emerald-400' : 'text-zinc-500'}
          />
          <TelemetryRow
            label="Active Target & Fallback"
            value={statusFull?.target || 'none (dictation fallback)'}
            tone={statusFull?.target ? 'text-zinc-200' : 'text-amber-400'}
          />
          <TelemetryRow
            label="TTS Status"
            value={ttsLabel}
            tone={statusFull?.tts_speaking ? 'text-red-300' : 'text-zinc-200'}
          />

          {statusFull && (
            <div className="flex items-center gap-2 pt-1">
              <ModePill enabled={statusFull.is_btw} onLabel="/btw" offLabel="no /btw" />
              <ModePill enabled={statusFull.is_dictate} onLabel="--dictate" offLabel="targeted" />
              {typeof statusFull.route_tts_to_phone === 'boolean' && (
                <ModePill
                  enabled={statusFull.route_tts_to_phone}
                  onLabel="TTS on phone"
                  offLabel="TTS on daemon"
                />
              )}
            </div>
          )}

          {memory && (
            <div className="pt-3 mt-1 border-t border-zinc-900 space-y-2">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                <HardDrive size={11} className="text-red-400" />
                <span>Memory Telemetry</span>
              </div>
              <TelemetryRow label="Process RSS" value={formatMb(memory.process_rss_mb)} />
              <TelemetryRow label="VmSize" value={formatMb(memory.process_vmsize_mb)} />
              <TelemetryRow label="STT Model" value={formatMb(memory.stt_model_memory_mb)} />
              <TelemetryRow label="TTS Model" value={formatMb(memory.tts_model_memory_mb)} />
            </div>
          )}
        </div>
      </div>

      {/* Daemon Whisper Model Hot-Swapper */}
      <div className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
          <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
            <Cpu size={15} /> Daemon Whisper Model
          </h2>
          <span className="text-[10px] font-mono text-zinc-500">
            {availableModels.length} available
          </span>
        </div>

        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-3">
          <TelemetryRow
            label="Active Model"
            value={activeModel ?? 'unknown'}
            tone={activeModel ? 'text-emerald-300' : 'text-zinc-500'}
          />

          {availableModels.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {availableModels.map((name) => {
                const isActive = name === activeModel;
                return (
                  <button
                    key={name}
                    type="button"
                    disabled={isActive || isSwitchingModel}
                    onClick={() => onSelectModel(name)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono transition active:scale-95 ${
                      isActive
                        ? 'bg-red-950/40 border-red-600 text-red-300'
                        : 'bg-black border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700'
                    } ${isSwitchingModel && !isActive ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {isActive && <Check size={10} className="text-red-400" />}
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] font-mono text-zinc-500">
              No daemon models reported. Connect to list Whisper models.
            </p>
          )}

          {isSwitchingModel && (
            <div className="flex items-center gap-2 text-[11px] font-mono text-amber-300">
              <Loader2 size={12} className="animate-spin" />
              <span>Reloading model on daemon...</span>
            </div>
          )}
        </div>
      </div>

      {/* Daemon Dataset Collection Toggles */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
          <Database size={15} /> Daemon Datasets
        </h2>

        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <Mic size={12} className="text-red-400" />
                  <span>Audio Dataset</span>
                </div>
                <div className="text-[10px] text-zinc-500 font-mono truncate">
                  {dataset?.audio_dir || 'directory not reported'}
                </div>
              </div>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onToggleDatasetAudio(!audioEnabled)}
                className={`shrink-0 px-3 py-1 rounded-full text-[10px] font-mono font-semibold transition active:scale-95 ${
                  audioEnabled ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'
                } ${!connected ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                {audioEnabled ? 'ENABLED' : 'DISABLED'}
              </button>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500">
              <span className="text-zinc-600">transcript embedding</span>
              <ModePill enabled={dataset?.embed_transcript ?? false} />
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-900 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Database size={12} className="text-red-400" />
                <span>Text Dataset</span>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono truncate">
                {dataset?.log_file || 'none'}
              </div>
            </div>
            <button
              type="button"
              disabled={!connected}
              onClick={() => onToggleDatasetText(!textEnabled)}
              className={`shrink-0 px-3 py-1 rounded-full text-[10px] font-mono font-semibold transition active:scale-95 ${
                textEnabled ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'
              } ${!connected ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {textEnabled ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>
        </div>
      </div>

      {/* On-device Engine Labels */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
          <Server size={15} /> Speech Engines
        </h2>
        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-2.5">
          <TelemetryRow
            label="Phone STT"
            value="Sherpa-ONNX Whisper · offline"
            tone="text-emerald-400"
          />
          <TelemetryRow
            label="Phone TTS"
            value={`Phonon on-device · ${activeVoice}`}
            tone="text-emerald-400"
          />
          <TelemetryRow
            label="Daemon STT"
            value={statusFull?.whisper_model || 'not synced'}
            tone={statusFull ? 'text-zinc-200' : 'text-zinc-500'}
          />
          <TelemetryRow
            label="Daemon TTS"
            value={
              statusFull
                ? `${statusFull.tts_model} · ${
                    statusFull.tts_speaking
                      ? 'speaking'
                      : statusFull.tts_enabled
                        ? 'ready'
                        : 'disabled'
                  }`
                : 'not synced'
            }
            tone={statusFull?.tts_speaking ? 'text-red-300' : statusFull ? 'text-zinc-200' : 'text-zinc-500'}
          />
        </div>
      </div>

      {/* Full Daemon TTS Voice Catalog */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
            <Volume2 size={15} /> Daemon Voice Catalog
          </h3>
          <button
            type="button"
            onClick={onTestVoice}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-red-900 text-[10px] font-mono text-zinc-300 hover:text-white transition active:scale-95"
          >
            <Play size={10} className="text-red-400" />
            <span>Test Voice</span>
          </button>
        </div>

        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-3">
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
            />
            <input
              type="text"
              value={voiceQuery}
              onChange={(e) => setVoiceQuery(e.target.value)}
              placeholder="Search voices or descriptions..."
              className="w-full pl-9 pr-3 py-2 bg-black border border-zinc-800 rounded-lg text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-red-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAllVoices(false)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-mono transition active:scale-95 ${
                !showAllVoices && !query
                  ? 'bg-red-950/40 border-red-600 text-red-300'
                  : 'bg-black border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Star size={10} className={!showAllVoices && !query ? 'text-red-400' : 'text-zinc-500'} />
              <span>Favorites</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAllVoices(true)}
              className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono transition active:scale-95 ${
                showAllVoices || query
                  ? 'bg-red-950/40 border-red-600 text-red-300'
                  : 'bg-black border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All ({catalog.length})
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
            {visibleVoices.length === 0 ? (
              <p className="text-[11px] font-mono text-zinc-500 py-2">
                No voices match "{voiceQuery.trim()}".
              </p>
            ) : (
              visibleVoices.map((voice) => {
                const isActive = voice.name === activeVoice;
                return (
                  <button
                    key={voice.name}
                    type="button"
                    onClick={() => onSelectVoice(voice.name)}
                    className={`w-full flex items-start justify-between gap-3 px-3 py-2 rounded-lg border text-left transition active:scale-[0.99] ${
                      isActive
                        ? 'bg-red-950/40 border-red-600'
                        : 'bg-black border-zinc-900 hover:border-zinc-700'
                    }`}
                  >
                    <span className="min-w-0">
                      <span
                        className={`block text-xs font-medium ${
                          isActive ? 'text-red-300' : 'text-zinc-300'
                        }`}
                      >
                        {voice.name}
                      </span>
                      <span className="block text-[10px] text-zinc-500 leading-snug line-clamp-2">
                        {voice.description}
                      </span>
                    </span>
                    {isActive && <Check size={12} className="text-red-400 shrink-0 mt-0.5" />}
                  </button>
                );
              })
            )}
          </div>

          <p className="text-[10px] font-mono text-zinc-600">
            {query
              ? `${visibleVoices.length} match${visibleVoices.length === 1 ? '' : 'es'}`
              : showAllVoices
                ? 'Full voices.json catalog'
                : 'Favorites (tap All for full catalog)'}
          </p>
        </div>
      </div>
    </div>
  );
}

export default DaemonSettingsSection;
