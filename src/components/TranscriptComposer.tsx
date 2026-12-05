export interface TranscriptComposerProps {
  text: string;
  onChange: (value: string) => void;
  onClear: () => void;
  isRecording: boolean;
  isBtwMode: boolean;
  targetLabel: string;
}

export function TranscriptComposer({
  text,
  onChange,
  onClear,
  isRecording,
  isBtwMode,
  targetLabel,
}: TranscriptComposerProps) {
  const hasText = text.length > 0;
  const isAppending = isRecording && text.trim().length > 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col px-6 pt-3 pb-2">
      {/* Minimal unobtrusive utility strip (no box / border around the editor) */}
      <div className="flex items-center gap-2 pb-1.5 min-h-[20px]">
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          {isBtwMode && (
            <span className="shrink-0 rounded-full border border-red-900/60 bg-red-950/30 px-2 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider text-red-400">
              /btw
            </span>
          )}
          {targetLabel && (
            <span className="max-w-[45%] shrink-0 truncate rounded-full border border-zinc-900 bg-zinc-950 px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500">
              {targetLabel}
            </span>
          )}
          {isAppending && (
            <span className="shrink-0 animate-pulse text-[9px] font-mono uppercase tracking-wider text-red-400/80">
              Appending...
            </span>
          )}
        </div>

        <div className="ml-auto shrink-0">
          {hasText && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-md px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-zinc-600 transition hover:text-red-400 active:scale-95"
            >
              Clear
            </button>
          )}
        </div>
      </div>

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
        spellCheck={false}
        className="w-full flex-1 min-h-0 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 ring-0 resize-none text-zinc-100 placeholder:text-zinc-700 text-lg leading-relaxed font-normal overflow-y-auto selection:bg-red-900/40 select-text caret-red-500"
      />
    </div>
  );
}
