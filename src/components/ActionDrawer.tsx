import { useRef, useState } from 'react';
import type { FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  CornerDownLeft,
  Delete,
  Keyboard,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Square,
  VolumeX,
  X,
  XOctagon,
} from 'lucide-react';
import type { DaemonStatusFull, OrbState } from '../types/voicy';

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

interface KeyDef {
  key: string;
  label: string;
  icon?: ReactNode;
}

const PRIMARY_KEYS: KeyDef[] = [
  { key: 'Enter', label: 'Enter', icon: <CornerDownLeft size={14} /> },
  { key: 'Escape', label: 'ESC', icon: <span className="text-[10px] font-bold">ESC</span> },
  { key: 'C-c', label: 'Ctrl+C', icon: <XOctagon size={14} /> },
  { key: 'M-m', label: 'Alt+M', icon: <SlidersHorizontal size={14} /> },
];

const EXTENDED_KEYS: KeyDef[] = [
  { key: 'Tab', label: 'Tab', icon: <Keyboard size={14} /> },
  { key: 'Backspace', label: 'Bksp', icon: <Delete size={14} /> },
  { key: 'Up', label: '↑', icon: <ArrowUp size={14} /> },
  { key: 'Down', label: '↓', icon: <ArrowDown size={14} /> },
  { key: 'Left', label: '←', icon: <ArrowLeft size={14} /> },
  { key: 'Right', label: '→', icon: <ArrowRight size={14} /> },
  { key: 'C-d', label: 'Ctrl+D', icon: <span className="text-[10px] font-bold">^D</span> },
  { key: 'C-z', label: 'Ctrl+Z', icon: <span className="text-[10px] font-bold">^Z</span> },
];

export function ActionDrawer({
  isOpen,
  onOpen,
  onClose,
  lastAction,
  connected,
  clientEnabled,
  isTtsSpeaking,
  activeState,
  isBtwMode,
  onToggleBtw,
  isDictateMode,
  onToggleDictate,
  onStopTts,
  onQueueFree,
  onResend,
  onSendKey,
  onSpeakDesktop,
  daemonStatus,
  onRefreshStatus,
  onOpenSettings,
}: ActionDrawerProps) {
  const triggerStartY = useRef<number | null>(null);
  const handleStartY = useRef<number | null>(null);
  const [speakInput, setSpeakInput] = useState('');

  const speechActive = isTtsSpeaking || activeState === 'response';
  const keysDisabled = !clientEnabled || !connected;
  const statusLabel = daemonStatus?.state || (connected ? 'connected' : 'offline');
  const clientModeEnabled = daemonStatus?.client_mode_enabled;

  const handleTriggerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    triggerStartY.current = e.clientY;
  };

  const handleTriggerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (triggerStartY.current === null) return;
    if (e.clientY - triggerStartY.current < -30) {
      triggerStartY.current = null;
      onOpen();
    }
  };

  const handleTriggerPointerUp = () => {
    triggerStartY.current = null;
  };

  const handleSheetPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    handleStartY.current = e.clientY;
  };

  const handleSheetPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (handleStartY.current === null) return;
    if (e.clientY - handleStartY.current > 55) {
      handleStartY.current = null;
      onClose();
    }
  };

  const handleSheetPointerUp = () => {
    handleStartY.current = null;
  };

  const handleSpeakSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = speakInput.trim();
    if (!text) return;
    onSpeakDesktop(text);
    setSpeakInput('');
  };

  const keyButtonClass = `flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 font-mono transition active:scale-95 ${
    keysDisabled
      ? 'cursor-not-allowed border-zinc-900 bg-black text-zinc-700 opacity-50'
      : 'border-zinc-900 bg-black text-zinc-300 hover:border-zinc-700 hover:text-white'
  }`;

  const renderKey = (def: KeyDef) => (
    <button
      key={def.key}
      type="button"
      disabled={keysDisabled}
      onClick={() => onSendKey(def.key, def.label)}
      className={keyButtonClass}
      title={def.label}
    >
      <span className="text-zinc-400">{def.icon}</span>
      <span className="text-[9px] tracking-wide">{def.label}</span>
    </button>
  );

  return (
    <>
      {/* Closed trigger strip pinned to the bottom edge */}
      <div className="w-full shrink-0 select-none">
        <div className="px-6 pb-0.5 text-center text-[10px] font-mono text-zinc-600 truncate">
          {lastAction}
        </div>
        <div
          role="button"
          tabIndex={0}
          aria-label="Open action drawer"
          onPointerDown={handleTriggerPointerDown}
          onPointerMove={handleTriggerPointerMove}
          onPointerUp={handleTriggerPointerUp}
          onPointerCancel={handleTriggerPointerUp}
          onClick={onOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpen();
            }
          }}
          className="flex w-full touch-none cursor-pointer flex-col items-center justify-end pt-0.5 pb-1 transition active:opacity-70"
        >
          <div className="flex flex-col items-center -space-y-2.5">
            <ChevronRight size={15} className="-rotate-90 text-zinc-500 animate-drawer-wave-3" />
            <ChevronRight size={15} className="-rotate-90 text-zinc-500 animate-drawer-wave-2" />
            <ChevronRight size={15} className="-rotate-90 text-zinc-500 animate-drawer-wave-1" />
          </div>
          <span className="text-[9px] uppercase tracking-widest text-zinc-600">Actions</span>
        </div>
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <style>{`@keyframes action-drawer-up { from { transform: translateY(100%); } to { transform: translateY(0); } }`}</style>

          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

          <div className="relative max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t border-zinc-800 bg-zinc-950 px-5 pt-3 pb-[max(env(safe-area-inset-bottom,0px),20px)] shadow-[0_-12px_40px_rgba(0,0,0,0.85)] animate-[action-drawer-up_240ms_cubic-bezier(0.32,0.72,0,1)]">
            {/* Swipe-down handle */}
            <div
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={handleSheetPointerUp}
              onPointerCancel={handleSheetPointerUp}
              className="flex touch-none cursor-grab flex-col items-center pb-3 active:cursor-grabbing"
            >
              <div className="h-1.5 w-12 rounded-full bg-zinc-700" />
            </div>

            {/* Header + live status pill */}
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="text-[11px] font-black uppercase tracking-widest text-zinc-300">
                  Actions
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider ${
                    connected
                      ? 'border-emerald-900/70 bg-black text-emerald-400'
                      : 'border-red-900/70 bg-black text-red-400'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      connected ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]' : 'bg-red-500'
                    }`}
                  />
                  {statusLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close action drawer"
                className="rounded-lg border border-zinc-900 bg-black p-1 text-zinc-500 transition hover:text-zinc-200 active:scale-95"
              >
                <X size={14} />
              </button>
            </div>

            {/* Section A — Speech & Delivery Modes */}
            <div className="pb-4">
              <h3 className="pb-2 text-[9px] font-mono uppercase tracking-widest text-zinc-600">
                Speech &amp; Delivery
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onStopTts}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition active:scale-95 ${
                    speechActive
                      ? 'border-red-800 bg-black text-red-400'
                      : 'border-zinc-900 bg-black text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <Square size={13} className={speechActive ? 'fill-red-400 text-red-400' : 'text-zinc-500'} />
                  Stop Speech
                </button>
                <button
                  type="button"
                  onClick={onQueueFree}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition active:scale-95 ${
                    speechActive
                      ? 'border-red-800 bg-black text-red-400'
                      : 'border-zinc-900 bg-black text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <VolumeX size={13} className={speechActive ? 'text-red-400' : 'text-zinc-500'} />
                  Queue Free
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2">
                <button
                  type="button"
                  onClick={onToggleBtw}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2.5 font-mono transition active:scale-95 ${
                    isBtwMode
                      ? 'border-red-700 bg-black text-red-400'
                      : 'border-zinc-900 bg-black text-zinc-500 hover:border-zinc-700'
                  }`}
                >
                  <span className="text-[11px] font-black">/btw</span>
                  <span className="text-[9px] uppercase tracking-wider">{isBtwMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleDictate}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2.5 font-mono transition active:scale-95 ${
                    isDictateMode
                      ? 'border-red-700 bg-black text-red-400'
                      : 'border-zinc-900 bg-black text-zinc-500 hover:border-zinc-700'
                  }`}
                >
                  <span className="text-[11px] font-black">--dictate</span>
                  <span className="text-[9px] uppercase tracking-wider">{isDictateMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={onResend}
                  disabled={keysDisabled}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2.5 font-mono transition active:scale-95 ${
                    keysDisabled
                      ? 'cursor-not-allowed border-zinc-900 bg-black text-zinc-700 opacity-50'
                      : 'border-zinc-900 bg-black text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <RotateCcw size={13} className="text-zinc-400" />
                  <span className="text-[9px] uppercase tracking-wider">Resend</span>
                </button>
              </div>
            </div>

            {/* Section B — Terminal & Desktop Virtual Keys */}
            <div className="pb-4">
              <h3 className="pb-2 text-[9px] font-mono uppercase tracking-widest text-zinc-600">
                Terminal Keys
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {PRIMARY_KEYS.map(renderKey)}
                {EXTENDED_KEYS.map(renderKey)}
              </div>
              {keysDisabled && (
                <p className="pt-1.5 text-[9px] font-mono text-zinc-600">
                  {!connected ? 'Daemon offline — keys unavailable' : 'Client disabled by daemon'}
                </p>
              )}
            </div>

            {/* Section C — Speak via Daemon (SPEAK:) */}
            <div className="pb-4">
              <h3 className="pb-2 text-[9px] font-mono uppercase tracking-widest text-zinc-600">
                Speak via Daemon
              </h3>
              <form onSubmit={handleSpeakSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={speakInput}
                  onChange={(e) => setSpeakInput(e.target.value)}
                  placeholder="Text to speak on desktop..."
                  className="min-w-0 flex-1 rounded-xl border border-zinc-900 bg-black px-3 py-2 text-xs font-mono text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-red-900/60"
                />
                <button
                  type="submit"
                  disabled={!connected || !speakInput.trim()}
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider transition active:scale-95 ${
                    !connected || !speakInput.trim()
                      ? 'cursor-not-allowed border-zinc-900 bg-black text-zinc-700 opacity-50'
                      : 'border-zinc-800 bg-black text-red-400 hover:border-red-900'
                  }`}
                >
                  <Play size={12} />
                  Speak
                </button>
              </form>
            </div>

            {/* Section D — Compact Live Daemon Status Strip */}
            <div className="rounded-2xl border border-zinc-900 bg-black p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      connected ? 'bg-emerald-400' : 'bg-red-500'
                    }`}
                  />
                  <span className="truncate text-[10px] font-mono uppercase tracking-wider text-zinc-300">
                    {statusLabel}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onRefreshStatus}
                    aria-label="Refresh daemon status"
                    className="rounded-lg border border-zinc-900 bg-black p-1.5 text-zinc-500 transition hover:text-zinc-200 active:scale-95"
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="flex items-center gap-1 rounded-lg border border-zinc-900 bg-black px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400 transition hover:text-zinc-100 active:scale-95"
                  >
                    <Settings size={12} />
                    Settings
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md border border-zinc-900 bg-black px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                  Whisper: {daemonStatus?.whisper_model || '—'}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider ${
                    clientModeEnabled
                      ? 'border-emerald-900/70 bg-black text-emerald-400'
                      : 'border-zinc-900 bg-black text-zinc-500'
                  }`}
                >
                  Client {clientModeEnabled ? 'ON' : 'OFF'}
                </span>
                {daemonStatus?.tts_model && (
                  <span className="rounded-md border border-zinc-900 bg-black px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                    TTS: {daemonStatus.tts_model}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
