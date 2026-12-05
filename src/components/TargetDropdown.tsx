import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Keyboard, RefreshCw, X } from 'lucide-react';
import type { DeliveryTargetSelection, TmuxPaneInfo } from '../types/voicy';
import { LotusIcon } from './LotusIcon';

export interface TargetDropdownProps {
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

const QUICK_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const clampSlotInput = (raw: string): string => {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return String(Math.min(255, Math.max(0, Number.parseInt(digits, 10))));
};

const parseSlot = (raw: string): number | null => {
  if (!raw.trim()) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed)) return null;
  return Math.min(255, Math.max(0, parsed));
};

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="pt-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">{children}</div>
);

export const TargetDropdown: React.FC<TargetDropdownProps> = ({
  connected,
  isOpen,
  onToggleOpen,
  onClose,
  selection,
  onSelectDeliveryMode,
  primaryTarget,
  slots,
  tmuxPanes,
  onRefreshTargets,
  onSetPrimary,
  onSetSlot,
  onClearSlot,
  onClearAll,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const assignRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const [draftDest, setDraftDest] = useState('');
  const [slotInput, setSlotInput] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }

    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = {
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      };
      setPosition((prev) =>
        prev && prev.top === next.top && prev.right === next.right ? prev : next,
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const configuredSlots = useMemo(
    () =>
      Object.entries(slots)
        .map(([key, dest]) => ({ slot: Number(key), dest }))
        .filter(({ slot }) => Number.isInteger(slot) && slot >= 0 && slot <= 255)
        .sort((a, b) => a.slot - b.slot),
    [slots],
  );

  const parsedSlot = parseSlot(slotInput);
  const primaryLabel =
    primaryTarget && primaryTarget !== 'none' ? primaryTarget : 'none (dictation fallback)';
  const headerPrimaryLabel =
    primaryTarget && primaryTarget !== 'none' ? primaryTarget : 'dictate (fallback)';
  const hasPrimary = primaryTarget !== null;

  const run = (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    void Promise.resolve()
      .then(action)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Target update failed');
      })
      .finally(() => setBusy(false));
  };

  const handleSelect = (next: DeliveryTargetSelection) => {
    onSelectDeliveryMode(next);
    onClose();
  };

  const handleQuickSlot = (slot: number) => {
    if (slots[String(slot)]) {
      handleSelect({ kind: 'slot', slot });
    } else {
      setSlotInput(String(slot));
      setError(null);
      requestAnimationFrame(() => {
        assignRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleSetPrimary = () => {
    const dest = draftDest.trim();
    if (!dest) {
      setError('Enter a tmux pane id or destination first.');
      return;
    }
    run(() => onSetPrimary(dest));
  };

  const handleSetSlot = () => {
    const dest = draftDest.trim();
    if (!dest) {
      setError('Enter a tmux pane id or destination first.');
      return;
    }
    if (parsedSlot === null) {
      setError('Slot must be a number between 0 and 255.');
      return;
    }
    run(() => onSetSlot(parsedSlot, dest));
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggleOpen}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Change delivery target"
        className="inline-flex max-w-[46vw] min-w-0 items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-[11px] font-mono text-zinc-300 transition hover:border-red-900/50 active:scale-95"
      >
        <span
          title={connected ? 'Daemon connected' : 'Daemon disconnected'}
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            connected
              ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]'
              : 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.7)]'
          }`}
        />
        {selection.kind === 'primary' && (
          <>
            <LotusIcon size={12} className="shrink-0 text-red-400" />
            <span className="min-w-0 truncate">{headerPrimaryLabel}</span>
          </>
        )}
        {selection.kind === 'slot' && (
          <>
            <span className="shrink-0 font-bold text-red-400">S{selection.slot}</span>
            <span className="min-w-0 truncate">
              {slots[String(selection.slot)] || 'unset'}
            </span>
          </>
        )}
        {selection.kind === 'dictate' && (
          <>
            <Keyboard size={12} className="shrink-0 text-amber-400" />
            <span>--dictate</span>
          </>
        )}
        <ChevronDown
          size={13}
          className={`shrink-0 text-zinc-500 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen &&
        position &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40 bg-black/55"
              onPointerDown={onClose}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-label="Delivery target"
              style={{
                top: position.top,
                right: position.right,
                width: 'min(360px, calc(100vw - 24px))',
                maxHeight: 'min(78dvh, 640px)',
              }}
              className="fixed z-50 space-y-3 overflow-y-auto rounded-2xl border border-zinc-800 bg-black p-3 text-left shadow-[0_18px_50px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  Delivery Target
                  {!connected && (
                    <span className="ml-1 text-[9px] font-mono tracking-normal text-red-500">
                      offline
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onRefreshTargets}
                  title="Refresh targets and tmux panes"
                  aria-label="Refresh targets and tmux panes"
                  className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-500 transition hover:border-red-900/50 hover:text-red-400 active:scale-95"
                >
                  <RefreshCw size={13} />
                </button>
              </div>

              <div className="space-y-1.5">
                <SectionLabel>Active Delivery Routing</SectionLabel>

                <div className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelect({ kind: 'primary' })}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                      selection.kind === 'primary'
                        ? 'border-red-900/70 bg-red-950/25'
                        : 'border-zinc-800 bg-zinc-950 hover:border-red-900/50'
                    }`}
                  >
                    <LotusIcon
                      size={14}
                      className={
                        selection.kind === 'primary' ? 'shrink-0 text-red-400' : 'shrink-0 text-zinc-500'
                      }
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs font-semibold text-zinc-200">Primary</span>
                      <span className="truncate text-[10px] font-mono text-zinc-500">
                        {primaryLabel}
                      </span>
                    </span>
                  </button>
                  {hasPrimary && (
                    <button
                      type="button"
                      onClick={() => run(() => onSetPrimary('none'))}
                      title="Clear primary target"
                      aria-label="Clear primary target"
                      className="rounded-xl border border-zinc-800 bg-zinc-950 px-2 text-zinc-500 transition hover:border-red-900/60 hover:text-red-400 active:scale-95"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleSelect({ kind: 'dictate' })}
                  className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                    selection.kind === 'dictate'
                      ? 'border-red-900/70 bg-red-950/25'
                      : 'border-zinc-800 bg-zinc-950 hover:border-red-900/50'
                  }`}
                >
                  <Keyboard
                    size={14}
                    className={
                      selection.kind === 'dictate' ? 'shrink-0 text-amber-400' : 'shrink-0 text-zinc-500'
                    }
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-xs font-semibold text-zinc-200">Desktop Dictate</span>
                    <span className="truncate text-[10px] font-mono text-zinc-500">
                      Active window (wtype/ydotool)
                    </span>
                  </span>
                </button>
              </div>

              <div className="space-y-1.5">
                <SectionLabel>
                  Slots{' '}
                  <span className="normal-case tracking-normal text-zinc-600">
                    0–9 quick · 0..=255
                  </span>
                </SectionLabel>

                <div className="grid grid-cols-10 gap-1">
                  {QUICK_SLOTS.map((slot) => {
                    const dest = slots[String(slot)];
                    const isAssigned = Boolean(dest);
                    const isSelected = selection.kind === 'slot' && selection.slot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleQuickSlot(slot)}
                        title={
                          isAssigned
                            ? `Slot ${slot}: ${dest}`
                            : `Slot ${slot}: unassigned (tap to fill slot number)`
                        }
                        aria-label={
                          isAssigned
                            ? `Use slot ${slot}, ${dest}`
                            : `Prepare assignment for slot ${slot}`
                        }
                        className={`relative flex h-8 items-center justify-center rounded-lg border font-mono text-[11px] font-bold transition active:scale-95 ${
                          isAssigned
                            ? isSelected
                              ? 'border-red-500 bg-red-950/40 text-red-300 shadow-[0_0_10px_rgba(239,68,68,0.25)]'
                              : 'border-red-900/60 bg-zinc-950 text-red-400 hover:border-red-700'
                            : isSelected
                              ? 'border-zinc-600 bg-zinc-900 text-zinc-300'
                              : 'border-zinc-800 bg-black text-zinc-600 hover:border-zinc-700 hover:text-zinc-400'
                        }`}
                      >
                        {slot}
                        {isAssigned && (
                          <span className="absolute right-0.5 top-0.5 h-1 w-1 rounded-full bg-red-400" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {configuredSlots.length === 0 ? (
                  <p className="py-1 text-[10px] font-mono text-zinc-600">
                    No slots assigned yet. Pick a pane below and assign slot 0–255.
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                    {configuredSlots.map(({ slot, dest }) => {
                      const isSelected = selection.kind === 'slot' && selection.slot === slot;
                      return (
                        <div
                          key={slot}
                          className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 ${
                            isSelected
                              ? 'border-red-900/70 bg-red-950/20'
                              : 'border-zinc-800 bg-black'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelect({ kind: 'slot', slot })}
                            className="group flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] font-mono font-bold text-red-400">
                              Slot #{slot}
                            </span>
                            <span className="truncate text-[10px] font-mono text-zinc-400 group-hover:text-zinc-200">
                              {dest}
                            </span>
                            <span className="ml-auto shrink-0 text-[8px] uppercase tracking-wide text-zinc-600 group-hover:text-red-400">
                              Use
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => run(() => onSetPrimary(dest))}
                            title="Make this slot the primary target"
                            aria-label={`Make slot ${slot} primary`}
                            className="rounded p-0.5 text-zinc-600 transition hover:text-red-400 active:scale-95"
                          >
                            <LotusIcon size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => run(() => onClearSlot(slot))}
                            title={`Clear slot ${slot}`}
                            aria-label={`Clear slot ${slot}`}
                            className="rounded p-0.5 text-zinc-600 transition hover:text-red-400 active:scale-95"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div ref={assignRef} className="space-y-1.5">
                <SectionLabel>Assign Primary / Slot Target</SectionLabel>

                {tmuxPanes.length === 0 ? (
                  <p className="text-[10px] font-mono text-zinc-600">No tmux panes detected.</p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {tmuxPanes.map((pane) => {
                      const isDraft = draftDest === pane.id;
                      return (
                        <div
                          key={pane.id}
                          className={`flex items-stretch overflow-hidden rounded-lg border ${
                            isDraft
                              ? 'border-red-900/70 bg-red-950/20'
                              : 'border-zinc-800 bg-black'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setDraftDest(pane.id);
                              setError(null);
                            }}
                            title={`Use ${pane.id} · ${pane.label}${
                              pane.command ? ` (${pane.command})` : ''
                            }`}
                            className="flex max-w-[220px] items-center gap-1 px-1.5 py-1 text-[9px] font-mono transition hover:bg-zinc-900"
                          >
                            {pane.active && (
                              <span className="h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                            )}
                            <span className="text-red-400">{pane.id}</span>
                            <span className="text-zinc-600">·</span>
                            <span className="truncate text-zinc-500">{pane.label}</span>
                            {pane.command && (
                              <span className="truncate text-zinc-600">({pane.command})</span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => run(() => onSetPrimary(pane.id))}
                            title={`Set ${pane.id} as primary`}
                            aria-label={`Set ${pane.id} as primary`}
                            className="border-l border-zinc-800 px-1 text-zinc-600 transition hover:text-red-400 active:scale-95"
                          >
                            <LotusIcon size={11} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    value={draftDest}
                    onChange={(event) => {
                      setDraftDest(event.target.value);
                      setError(null);
                    }}
                    placeholder="%pane or session:window.pane"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    aria-label="Destination pane or target"
                    className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-[11px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-red-900/70"
                  />
                  <input
                    value={slotInput}
                    onChange={(event) => {
                      setSlotInput(clampSlotInput(event.target.value));
                      setError(null);
                    }}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="slot"
                    aria-label="Slot number from 0 to 255"
                    className="w-14 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-center font-mono text-[11px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-red-900/70"
                  />
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleSetPrimary}
                    disabled={busy || !draftDest.trim()}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-red-900/60 bg-zinc-950 py-1.5 text-[10px] font-mono font-semibold text-red-300 transition hover:border-red-700 hover:bg-red-950/30 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <LotusIcon size={12} />
                    Set Primary
                  </button>
                  <button
                    type="button"
                    onClick={handleSetSlot}
                    disabled={busy || !draftDest.trim() || parsedSlot === null}
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 text-[10px] font-mono font-semibold text-zinc-300 transition hover:border-red-800 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Set Slot #{parsedSlot ?? '—'}
                  </button>
                </div>
              </div>

              {error && (
                <p role="alert" className="text-[10px] font-mono leading-snug text-red-400">
                  {error}
                </p>
              )}

              <div className="border-t border-zinc-900 pt-2">
                <button
                  type="button"
                  onClick={() => run(onClearAll)}
                  disabled={busy}
                  className="w-full rounded-lg border border-red-950 bg-black py-1.5 text-[10px] font-mono uppercase tracking-wider text-red-500/80 transition hover:border-red-900/70 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Clear All (clra)
                </button>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
};
