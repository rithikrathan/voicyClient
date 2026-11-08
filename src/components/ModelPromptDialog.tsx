import React from 'react';
import { Cpu, X } from 'lucide-react';

interface ModelPromptDialogProps {
  isOpen: boolean;
  isLoading: boolean;
  progressPercent: number;
  progressStatus: string;
  onLoad: () => void;
  onClose: () => void;
}

export const ModelPromptDialog: React.FC<ModelPromptDialogProps> = ({
  isOpen,
  isLoading,
  progressPercent,
  progressStatus,
  onLoad,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-red-500 font-semibold tracking-wider text-xs uppercase">
            <Cpu size={18} />
            <span>On-Device Speech Model</span>
          </div>
          {!isLoading && (
            <button
              onClick={onClose}
              className="text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <p className="text-sm text-zinc-300 leading-relaxed">
          Load the packaged <span className="text-zinc-100 font-medium">Sherpa Whisper ONNX</span> model? Transcription will run 100% locally on your device.
        </p>

        {isLoading ? (
          <div className="space-y-2 pt-2">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-zinc-400">{progressStatus || 'Loading model...'}</span>
              <span className="text-red-400 font-semibold">{progressPercent}%</span>
            </div>
            <div className="w-full bg-zinc-900 rounded-full h-2 overflow-hidden border border-zinc-800">
              <div
                className="bg-red-600 h-2 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex space-x-3 pt-2">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-xs font-medium text-zinc-400 hover:bg-zinc-900 transition-colors"
            >
              Later
            </button>
            <button
              onClick={onLoad}
              className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white flex items-center justify-center space-x-1.5 transition-colors shadow-lg shadow-red-950/50"
            >
              <Cpu size={14} />
              <span>Load Model</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
