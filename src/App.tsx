import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Settings,
  ArrowLeft,
  Server,
  CornerDownLeft,
  XOctagon,
  Volume2,
  Check,
  Radio,
  SlidersHorizontal,
  Trash2,
  Cpu,
  Play
} from 'lucide-react';
import { OrbState } from './components/WebpOrb';
import { VectorOrb } from './components/VectorOrb';
import { localTts } from './services/LocalTtsService';
import { localStt } from './services/LocalSttService';
import { ModelPromptDialog } from './components/ModelPromptDialog';

export default function App() {
  // Connection and Settings
  const [daemonHost, setDaemonHost] = useState(() => localStorage.getItem('voicy_host') || '192.168.1.100');
  const [daemonPort, setDaemonPort] = useState(() => localStorage.getItem('voicy_port') || '9099');
  const [showSettings, setShowSettings] = useState(false);
  const [connected, setConnected] = useState(false);
  const [isModelLoaded, setIsModelLoaded] = useState(() => localStt.isModelReady());
  const [isModelLoading, setIsModelLoading] = useState(() => localStt.isModelLoading());
  const [modelProgressPercent, setModelProgressPercent] = useState(0);
  const [modelProgressStatus, setModelProgressStatus] = useState('');
  const [showModelPrompt, setShowModelPrompt] = useState(false);

  // Client Status & Target
  const [clientEnabled, setClientEnabled] = useState(true);
  const [target, setTarget] = useState<string>('window');

  // Save Settings
  const saveHostSettings = (host: string, port: string) => {
    setDaemonHost(host);
    setDaemonPort(port);
    localStorage.setItem('voicy_host', host);
    localStorage.setItem('voicy_port', port);
  };

  // State Machine
  const [activeState, setActiveState] = useState<OrbState>('idle');

  // Mic and Gesture State
  const [isRecording, setIsRecording] = useState(false);
  const [dragDownY, setDragDownY] = useState(0);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const isRecordingRef = useRef(false);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    localStt.onModelStatusChange((loaded) => {
      setIsModelLoaded(loaded);
      setIsModelLoading(localStt.isModelLoading());
    });
    localStt.onModelProgress((percent, status) => {
      setModelProgressPercent(percent);
      setModelProgressStatus(status);
    });
    const hasPrompted = sessionStorage.getItem('voicy_prompted_model');
    if (!localStt.isModelReady() && !hasPrompted) {
      sessionStorage.setItem('voicy_prompted_model', 'true');
      setShowModelPrompt(true);
    }
  }, []);

  const handleTriggerLoadModel = () => {
    setIsModelLoading(true);
    localStt.triggerLoadModel();
  };

  // Transcript Display
  const [liveText, setLiveText] = useState('');
  const [transcriptHistory, setTranscriptHistory] = useState<string[]>([]);
  const [lastAction, setLastAction] = useState('Voicy Ready');
  const [activeVoice, setActiveVoice] = useState(() => localStorage.getItem('voicy_active_voice') || 'Alba');
  const [volume, setVolume] = useState(100);
  const [sttAvailable, setSttAvailable] = useState(true);

  // Refs for WebSocket
  const wsRef = useRef<WebSocket | null>(null);

  const favoriteVoices = ['Alba', 'Noa', 'Aldo', 'Teddy', 'Spencer', 'Alfie', 'Edwin', 'Hugh', 'Toby'];

  // Sound effects
  const playSound = (src: string) => {
    try {
      const audio = new Audio(src);
      audio.volume = Math.max(0.1, Math.min(1.0, volume / 100));
      audio.play().catch(() => {});
    } catch {}
  };

  useEffect(() => {
    setSttAvailable(localStt.isSupported());
  }, []);

  // WebSocket Connection Management
  useEffect(() => {
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let activeWs: WebSocket | null = null;

    const connectWs = () => {
      try {
        const url = `ws://${daemonHost}:${daemonPort}`;
        const ws = new WebSocket(url);
        activeWs = ws;
        wsRef.current = ws;

        ws.onopen = () => {
          setConnected(true);
          setLastAction('Daemon connected');
        };

        ws.onmessage = (event) => {
          if (typeof event.data === 'string') {
            try {
              const data = JSON.parse(event.data);
              switch (data.type) {
                case 'CLIENT_STATUS':
                  setClientEnabled(Boolean(data.enabled));
                  if (!data.enabled) {
                    setLastAction('Client disabled by daemon');
                  }
                  break;
                case 'STATUS_UPDATE':
                  if (data.target !== undefined) {
                    setTarget(data.target);
                  }
                  break;
                case 'TARGET_UPDATE':
                  if (data.target !== undefined) {
                    setTarget(data.target);
                  }
                  break;
                case 'TTS_PROMPT':
                  if (data.text) {
                    setActiveState('response');
                    setLastAction(`TTS: "${data.text.slice(0, 20)}..."`);
                    localTts.speak(data.text, { voice: activeVoice, volume }).then(() => {
                      setActiveState('idle');
                    });
                  }
                  break;
                case 'ERROR':
                  setLastAction(`Error: ${data.message || 'unknown'}`);
                  break;
                default:
                  break;
              }
            } catch {
              // Non-JSON frame
            }
          }
        };

        ws.onclose = () => {
          setConnected(false);
          setLastAction('Reconnecting...');
          reconnectTimeout = setTimeout(connectWs, 2000);
        };

        ws.onerror = () => {
          setConnected(false);
        };
      } catch {
        reconnectTimeout = setTimeout(connectWs, 2500);
      }
    };

    connectWs();

    return () => {
      clearTimeout(reconnectTimeout);
      if (activeWs) {
        activeWs.close();
      }
    };
  }, [daemonHost, daemonPort, activeVoice, volume]);

  // Handle final transcribed text on device
  const handleFinalTranscript = (text: string) => {
    if (!text || !text.trim()) {
      setActiveState('idle');
      return;
    }
    const cleanText = text.trim();
    setLiveText('');
    setTranscriptHistory((prev) => [cleanText, ...prev.slice(0, 19)]);
    setLastAction(`Transcribed: "${cleanText.slice(0, 24)}..."`);
    playSound('/sounds/delivered.mp3');
    setActiveState('transcribing');

    // Deliver on-device transcribed text to voicyd daemon for typing/injection
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'DELIVER_TEXT', text: cleanText }));
    }

    setTimeout(() => {
      setActiveState('idle');
    }, 850);
  };

  const startRecording = () => {
    if (!isModelLoaded && !localStt.isModelReady()) {
      setLastAction('Load the model first');
      setShowModelPrompt(true);
      return;
    }
    if (!clientEnabled) {
      setLastAction('Client disabled by daemon');
      return;
    }
    playSound('/sounds/agentPop.mp3');
    setIsRecording(true);
    setActiveState('listening');
    setLastAction('Listening (on-device)');
    setLiveText('');

    localStt.start({
      onPartial: (text) => {
        setLiveText(text);
      },
      onFinal: (text) => {
        setIsRecording(false);
        handleFinalTranscript(text);
      },
      onError: (err) => {
        setLastAction(`STT notice: ${err}`);
      },
      onStateChange: (listening) => {
        if (!listening && !isRecordingRef.current) {
          // Finished listening
        }
      }
    });
  };

  const stopRecording = () => {
    setIsRecording(false);
    setDragDownY(0);
    setActiveState('transcribing');
    setLastAction('Transcribing...');

    localStt.stop();
  };

  const discardRecording = () => {
    setIsDiscarding(true);
    playSound('/sounds/discard.mp3');
    localStt.abort();

    setTimeout(() => {
      setIsRecording(false);
      setIsDiscarding(false);
      setDragDownY(0);
      setActiveState('idle');
      setLiveText('');
      setLastAction('Discarded');
    }, 280);
  };

  // Toggle Mic Handler
  const toggleRecording = () => {
    if (isRecordingRef.current) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  // Touch handlers for swipe down discard
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null || !isRecordingRef.current) return;
    const deltaY = e.touches[0].clientY - touchStartYRef.current;
    if (deltaY > 0) {
      setDragDownY(deltaY);
      if (deltaY > 90) {
        touchStartYRef.current = null;
        discardRecording();
      }
    }
  };

  const handleTouchEnd = () => {
    touchStartYRef.current = null;
    setDragDownY(0);
  };

  // Remote Virtual Keys
  const sendRemoteKey = (key: string, label: string) => {
    if (!clientEnabled) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'KEY_PRESS', key }));
      setLastAction(`Key: ${label}`);
    }
  };

  const selectVoice = (voice: string) => {
    setActiveVoice(voice);
    localTts.setActiveVoiceName(voice);
  };

  const testVoicePlayback = () => {
    setActiveState('response');
    setLastAction(`Testing voice: ${activeVoice}`);
    localTts
      .speak(`Voicy on-device speech engine active with ${activeVoice} voice.`, {
        voice: activeVoice,
        volume
      })
      .then(() => {
        setActiveState('idle');
      });
  };

  return (
    <div className="flex flex-col h-[100dvh] w-screen bg-black text-white select-none overflow-hidden justify-between pt-[max(env(safe-area-inset-top,0px),12px)] pb-[max(env(safe-area-inset-bottom,0px),28px)]">
      {/* Top Header */}
      <header className="pt-3 pb-3 px-5 border-b border-zinc-900 bg-black/95 backdrop-blur z-30">
        <div className="flex items-center justify-between">
          {/* Left: Brand Dot (Green/Red) & Spaced Logo */}
          <div className="flex items-center gap-2">
            <div
              className={`w-2.5 h-2.5 rounded-full transition-colors ${
                connected
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]'
                  : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]'
              }`}
            />
            <span className="font-black tracking-wider text-xs uppercase text-red-500">
              VOICY <span className="text-zinc-600 font-normal">CLIENT</span>
            </span>
          </div>

          {/* Right: Target Badge & Settings Button */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-300">
              <Radio size={11} className={connected ? 'text-emerald-400' : 'text-zinc-600'} />
              <span>
                {`Target: ${target.startsWith('%') ? target : target === 'none' ? 'clipboard' : 'window'}`}
              </span>
            </div>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className="p-1.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-red-900/50 text-zinc-400 hover:text-red-400 transition active:scale-95"
              aria-label="Settings"
            >
              {showSettings ? <ArrowLeft size={16} /> : <Settings size={16} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Screen Body */}
      {!showSettings ? (
        <main className="flex-1 flex flex-col justify-between px-6 pt-0 pb-4 relative overflow-hidden">
          {/* Top Vector Orb */}
          <div className="w-full flex-1 min-h-[300px] relative flex items-center justify-center overflow-visible">
            <VectorOrb state={activeState} />
          </div>

          {/* Transcript History / Feed Area */}
          <div className="w-full flex flex-col justify-end py-1 overflow-hidden">
            <div className="space-y-2 overflow-y-auto max-h-[18vh] pr-1">
              {liveText && (
                <div className="p-3.5 rounded-2xl bg-zinc-950 border border-red-900/40 text-red-300 text-sm font-mono leading-relaxed animate-pulse">
                  {liveText}
                </div>
              )}

              {transcriptHistory.map((text, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-zinc-950/40 border border-zinc-900/60 text-zinc-300 text-xs font-mono leading-relaxed"
                >
                  {text}
                </div>
              ))}
            </div>
          </div>

          {/* Near-Center Section: Toggle Mic Button & Animated Trash Drop Zone (Elevated) */}
          <div className="w-full flex flex-col items-center justify-center my-auto pt-1 pb-4 relative">
            {/* Primary Toggle Mic Button */}
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative flex items-center justify-center"
            >
              {isRecording && !isDiscarding && (
                <div className="absolute w-32 h-32 rounded-full bg-red-600/20 animate-ping pointer-events-none" />
              )}

              <button
                onClick={toggleRecording}
                disabled={!clientEnabled || isDiscarding}
                style={{
                  transform: isDiscarding
                    ? 'translateY(120px) scale(0.15)'
                    : dragDownY > 0
                    ? `translateY(${dragDownY}px) scale(${Math.max(0.7, 1 - dragDownY / 200)})`
                    : undefined,
                  opacity: isDiscarding ? 0 : 1,
                  transition: isDiscarding
                    ? 'transform 260ms cubic-bezier(0.4, 0, 0.2, 1), opacity 240ms ease-out'
                    : 'none'
                }}
                className={`relative w-28 h-28 rounded-full flex items-center justify-center border-2 shadow-2xl active:scale-95 cursor-pointer ${
                  !clientEnabled
                    ? 'bg-zinc-950 border-zinc-800 text-zinc-700 cursor-not-allowed'
                    : isRecording
                    ? 'bg-red-600 border-red-400 text-white shadow-[0_0_35px_rgba(239,68,68,0.6)] ring-4 ring-red-950'
                    : 'bg-zinc-950 border-zinc-800 hover:border-red-900/60 text-red-500 hover:text-red-400'
                }`}
                aria-label="Microphone Toggle"
              >
                {isRecording ? <Mic size={42} /> : <MicOff size={42} />}
              </button>
            </div>

            {/* Trash Drop Zone Below Mic (Appears when dragging down) */}
            <div
              className={`flex flex-col items-center justify-center transition-all duration-200 mt-3 ${
                dragDownY > 20 || isDiscarding
                  ? 'opacity-100 scale-100 translate-y-0'
                  : 'opacity-0 scale-75 -translate-y-2 pointer-events-none'
              }`}
            >
              <div
                className={`p-3 rounded-full border transition-colors ${
                  dragDownY > 60 || isDiscarding
                    ? 'bg-red-600 border-red-400 text-white animate-bounce shadow-[0_0_20px_rgba(239,68,68,0.7)]'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                }`}
              >
                <Trash2 size={24} />
              </div>
            </div>
          </div>

          {/* Action Status Line directly above bottom buttons */}
          <div className="w-full text-center text-[11px] font-mono text-zinc-500 truncate pb-1">
            {lastAction}
          </div>

          {/* Bottom Action Key Bar with Guaranteed System Nav Clearance */}
          <div className="w-full grid grid-cols-4 gap-2 pt-2 pb-6 px-1">
            <button
              onClick={() => sendRemoteKey('Enter', 'Enter')}
              className="py-3 rounded-xl bg-zinc-950 border border-zinc-900 hover:border-zinc-800 active:border-red-600 text-zinc-300 font-mono text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition"
            >
              <CornerDownLeft size={14} className="text-zinc-400" />
              <span className="text-[10px]">Enter</span>
            </button>

            <button
              onClick={() => sendRemoteKey('Escape', 'Esc')}
              className="py-3 rounded-xl bg-zinc-950 border border-zinc-900 hover:border-zinc-800 active:border-red-600 text-zinc-300 font-mono text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition"
            >
              <span className="text-xs font-bold text-zinc-400">ESC</span>
              <span className="text-[10px]">Abort</span>
            </button>

            <button
              onClick={() => sendRemoteKey('Ctrl+C', 'Ctrl+C')}
              className="py-3 rounded-xl bg-zinc-950 border border-zinc-900 hover:border-zinc-800 active:border-red-600 text-zinc-300 font-mono text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition"
            >
              <XOctagon size={14} className="text-red-500" />
              <span className="text-[10px]">Ctrl+C</span>
            </button>

            <button
              onClick={() => sendRemoteKey('Alt+M', 'Alt+M')}
              className="py-3 rounded-xl bg-zinc-950 border border-zinc-900 hover:border-zinc-800 active:border-red-600 text-zinc-300 font-mono text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition"
            >
              <SlidersHorizontal size={14} className="text-zinc-400" />
              <span className="text-[10px]">Alt+M</span>
            </button>
          </div>
        </main>
      ) : (
        /* Settings Screen with Safe Areas */
        <div className="flex-1 flex flex-col justify-between px-6 py-4 space-y-6 overflow-y-auto">
          <div className="space-y-5">
            {/* On-Device Whisper Model Loader */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <Cpu size={15} /> Sherpa Whisper ONNX Model
              </h2>
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Model Status</span>
                  <span className={"font-mono text-[11px] " + (isModelLoaded ? "text-emerald-400 font-semibold" : isModelLoading ? "text-amber-400" : "text-zinc-500")}>
                    {isModelLoaded ? "Loaded & Active" : isModelLoading ? (modelProgressStatus || "Loading...") + " (" + modelProgressPercent + "%)" : "Not Loaded"}
                  </span>
                </div>
                <button
                  onClick={handleTriggerLoadModel}
                  disabled={isModelLoaded || isModelLoading}
                  className={"w-full py-2.5 px-4 rounded-lg text-xs font-semibold flex items-center justify-center space-x-2 transition-colors " + (isModelLoaded ? "bg-zinc-900 text-zinc-500 cursor-default" : isModelLoading ? "bg-amber-600/30 text-amber-300 border border-amber-600/50" : "bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-950/50")}
                >
                  <Cpu size={14} />
                  <span>{isModelLoaded ? "Model Loaded" : isModelLoading ? "Loading Model..." : "Load Model"}</span>
                </button>
              </div>
            </div>

            {/* On-Device Engine Status */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <Cpu size={15} /> On-Device Processing Engine
              </h2>
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">STT Engine</span>
                  <span className={`font-mono text-[11px] ${sttAvailable ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {sttAvailable ? 'Web Speech / On-Device (Ready)' : 'Fallback Recording'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">TTS Engine</span>
                  <span className="font-mono text-[11px] text-emerald-400">Local SpeechSynthesis (Active)</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Data Boundary</span>
                  <span className="font-mono text-[11px] text-zinc-400">Audio stays on device; text only</span>
                </div>
              </div>
            </div>

            {/* Daemon Host Settings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                  <Server size={15} /> Daemon Connection Settings
                </h2>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-3">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                    Daemon IP Address / Host
                  </label>
                  <input
                    type="text"
                    value={daemonHost}
                    onChange={(e) => saveHostSettings(e.target.value, daemonPort)}
                    className="w-full mt-1.5 px-3 py-2 bg-black border border-zinc-800 rounded-lg text-xs font-mono text-red-400 focus:outline-none focus:border-red-600"
                    placeholder="e.g. 192.168.1.50 or localhost"
                  />
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                    Daemon WebSocket Port
                  </label>
                  <input
                    type="text"
                    value={daemonPort}
                    onChange={(e) => saveHostSettings(daemonHost, e.target.value)}
                    className="w-full mt-1.5 px-3 py-2 bg-black border border-zinc-800 rounded-lg text-xs font-mono text-red-400 focus:outline-none focus:border-red-600"
                    placeholder="9099"
                  />
                </div>
              </div>
            </div>

            {/* Voice & TTS Settings */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                  <Volume2 size={15} /> TTS Voice Selection
                </h3>
                <button
                  onClick={testVoicePlayback}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-red-900 text-[10px] font-mono text-zinc-300 hover:text-white transition active:scale-95"
                >
                  <Play size={10} className="text-red-400" />
                  <span>Test Voice</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {favoriteVoices.map((voice) => (
                  <button
                    key={voice}
                    onClick={() => selectVoice(voice)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition active:scale-95 ${
                      activeVoice === voice
                        ? 'bg-red-950/40 border-red-600 text-red-300'
                        : 'bg-zinc-950 border-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>{voice}</span>
                    {activeVoice === voice && <Check size={12} className="text-red-400" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Volume Slider */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <Volume2 size={15} /> Audio Volume ({volume}%)
              </h3>
              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-900">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-full accent-red-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Done Button */}
          <div className="pt-4 border-t border-zinc-900 flex justify-center pb-6">
            <button
              onClick={() => setShowSettings(false)}
              className="px-8 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs tracking-wider uppercase active:scale-95 transition"
            >
              Done
            </button>
          </div>
        </div>
      )}
      {/* Model Prompt Dialog */}
      <ModelPromptDialog
        isOpen={showModelPrompt && !isModelLoaded}
        isLoading={isModelLoading}
        progressPercent={modelProgressPercent}
        progressStatus={modelProgressStatus}
        onLoad={() => {
          handleTriggerLoadModel();
        }}
        onClose={() => setShowModelPrompt(false)}
      />
    </div>
  );
}
