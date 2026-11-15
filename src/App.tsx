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
  Play,
  VolumeX,
  Square
} from 'lucide-react';
import { OrbState } from './components/WebpOrb';
import { VectorOrb } from './components/VectorOrb';
import { localTts } from './services/LocalTtsService';
import { localStt } from './services/LocalSttService';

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

  // Client Status & Target
  const [clientEnabled, setClientEnabled] = useState(true);
  const [target, setTarget] = useState<string>('window');
  const [isBtwMode, setIsBtwMode] = useState<boolean>(() => localStorage.getItem('voicy_is_btw') === 'true');

  // Save Settings
  const saveHostSettings = (host: string, port: string) => {
    setDaemonHost(host);
    setDaemonPort(port);
    localStorage.setItem('voicy_host', host);
    localStorage.setItem('voicy_port', port);
  };

  // State Machine
  const [activeState, setActiveState] = useState<OrbState>('idle');

  // Action and Voice State
  const [lastAction, setLastAction] = useState('Voicy Ready');
  const [activeVoice, setActiveVoice] = useState(() => localStorage.getItem('voicy_active_voice') || 'Alba');
  const [volume, setVolume] = useState(100);

  // Additional User Configurable Modes (Default: Phone TTS is OFF; audio plays on desktop only)
  const [phoneTtsEnabled, setPhoneTtsEnabled] = useState<boolean>(() => localStorage.getItem('voicy_phone_tts') === 'true');
  const [headsetMode, setHeadsetMode] = useState<'toggle' | 'ptt'>(() => (localStorage.getItem('voicy_headset_mode') as 'toggle' | 'ptt') || 'toggle');
  const [sttAvailable, setSttAvailable] = useState(true);
  const [isTtsSpeaking, setIsTtsSpeaking] = useState(false);

  const phoneTtsEnabledRef = useRef(phoneTtsEnabled);
  useEffect(() => {
    phoneTtsEnabledRef.current = phoneTtsEnabled;
  }, [phoneTtsEnabled]);

  const activeVoiceRef = useRef(activeVoice);
  useEffect(() => {
    activeVoiceRef.current = activeVoice;
  }, [activeVoice]);

  const volumeRef = useRef(volume);
  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  // Mic and Gesture State
  const [isRecording, setIsRecording] = useState(false);
  const [dragDownY, setDragDownY] = useState(0);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const isRecordingRef = useRef(false);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Headset event & Hardware Back handler binding
  useEffect(() => {
    (window as any).handleHardwareBack = () => {
      if (showSettings) {
        setShowSettings(false);
        return 'true';
      }
      return 'false';
    };

    (window as any).onHeadsetEvent = (evt: 'down' | 'up' | 'toggle') => {
      if (!clientEnabled) return;
      if (evt === 'toggle') {
        toggleRecording();
      } else if (headsetMode === 'ptt') {
        if (evt === 'down') {
          if (!isRecordingRef.current) startRecording();
        } else if (evt === 'up') {
          if (isRecordingRef.current) stopRecording();
        }
      } else if (evt === 'down') {
        toggleRecording();
      }
    };

    return () => {
      delete (window as any).handleHardwareBack;
      delete (window as any).onHeadsetEvent;
    };
  }, [showSettings, clientEnabled, headsetMode, isModelLoaded]);

  // Auto-load model on launch and automatically when page regains visibility/focus
  useEffect(() => {
    localStt.onModelStatusChange((loaded) => {
      setIsModelLoaded(loaded);
      setIsModelLoading(localStt.isModelLoading());
    });
    localStt.onModelProgress((percent, status) => {
      setModelProgressPercent(percent);
      setModelProgressStatus(status);
    });

    // Auto-load model immediately in the background
    if (!localStt.isModelReady() && !localStt.isModelLoading()) {
      setIsModelLoading(true);
      localStt.triggerLoadModel();
    }

    // Auto-reload models on resume/visibilitychange if dropped
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (!localStt.isModelReady() && !localStt.isModelLoading()) {
          setIsModelLoading(true);
          localStt.triggerLoadModel();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, []);

  const handleTriggerLoadModel = () => {
    setIsModelLoading(true);
    localStt.triggerLoadModel();
  };

  // Refs for WebSocket
  const wsRef = useRef<WebSocket | null>(null);

  const favoriteVoices = ['Alba', 'Noa', 'Aldo', 'Teddy', 'Spencer', 'Alfie', 'Edwin', 'Hugh', 'Toby'];

  // Pre-instantiated audio pool to prevent first-play latency / clipping
  const audioPoolRef = useRef<Record<string, HTMLAudioElement>>({});

  useEffect(() => {
    const sounds = ['/sounds/agentPop.mp3', '/sounds/delivered.mp3', '/sounds/discard.mp3', '/sounds/tts_start.wav'];
    sounds.forEach((src) => {
      try {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audioPoolRef.current[src] = audio;
      } catch {}
    });
  }, []);

  const playSound = (src: string) => {
    try {
      const cached = audioPoolRef.current[src];
      if (cached) {
        cached.currentTime = 0;
        cached.volume = Math.max(0.1, Math.min(1.0, volume / 100));
        cached.play().catch(() => {});
      } else {
        const audio = new Audio(src);
        audio.volume = Math.max(0.1, Math.min(1.0, volume / 100));
        audio.play().catch(() => {});
      }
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
          ws.send(JSON.stringify({ type: 'SET_TTS_ROUTING', route_to_phone: phoneTtsEnabledRef.current }));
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
                    setTarget(data.target || 'none');
                  }
                  break;
                case 'TARGET_UPDATE':
                  if (data.target !== undefined) {
                    setTarget(data.target || 'none');
                  }
                  break;
                case 'TTS_PROMPT':
                  if (data.text) {
                    playSound('/sounds/tts_start.wav');
                    if (phoneTtsEnabledRef.current) {
                      setActiveState('response');
                      setIsTtsSpeaking(true);
                      setLastAction(`Phone TTS: "${data.text.slice(0, 20)}..."`);
                      localTts.speak(data.text, { voice: activeVoiceRef.current, volume: volumeRef.current }).finally(() => {
                        setIsTtsSpeaking(false);
                        setActiveState('idle');
                      });
                    }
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

  // Handle final transcribed text on device (Delivered to daemon; NO local echo speech)
  const handleFinalTranscript = (text: string) => {
    if (!text || !text.trim()) {
      setActiveState('idle');
      return;
    }
    const cleanText = text.trim();
    setLastAction(`Delivered: "${cleanText.slice(0, 24)}..."`);
    playSound('/sounds/delivered.mp3');
    setActiveState('idle');

    // Deliver on-device transcribed text to voicyd daemon for typing/injection
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'DELIVER_TEXT', text: cleanText, is_btw: isBtwMode }));
      wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'IDLE' }));
    }
  };

  const startRecording = () => {
    if (!isModelLoaded && !localStt.isModelReady()) {
      setLastAction('Model is loading...');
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

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'LISTENING' }));
    }

    localStt.start({
      onPartial: () => {},
      onFinal: (text) => {
        setIsRecording(false);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'TRANSMITTING' }));
        }
        handleFinalTranscript(text);
      },
      onError: (err) => {
        setLastAction(`STT notice: ${err}`);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'IDLE' }));
        }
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

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'TRANSMITTING' }));
    }

    localStt.stop();
  };

  const discardRecording = () => {
    setIsDiscarding(true);
    playSound('/sounds/discard.mp3');
    localStt.abort();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CLIENT_STATE', state: 'IDLE' }));
    }

    setTimeout(() => {
      setIsRecording(false);
      setIsDiscarding(false);
      setDragDownY(0);
      setActiveState('idle');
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

  // Stop current active TTS playback
  const handleStopTts = () => {
    localTts.stop();
    setIsTtsSpeaking(false);
    setActiveState('idle');
    setLastAction('TTS playback stopped');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'STOP_TTS' }));
    }
  };

  // Cancel & Clear the entire TTS speech queue
  const handleQueueFree = () => {
    localTts.stop();
    setIsTtsSpeaking(false);
    setActiveState('idle');
    setLastAction('TTS queue cleared');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'QUEUE_FREE' }));
    }
  };

  const testVoicePlayback = () => {
    setActiveState('response');
    setIsTtsSpeaking(true);
    setLastAction(`Testing voice: ${activeVoice}`);
    localTts
      .speak(`Voicy on-device speech engine active with ${activeVoice} voice.`, {
        voice: activeVoice,
        volume
      })
      .then(() => {
        setIsTtsSpeaking(false);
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
                {`Target: ${target && typeof target === 'string' && target.startsWith('%') ? target : (!target || target === 'none') ? 'clipboard' : 'window'}`}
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
        <main className="flex-1 flex flex-col justify-between px-6 pt-2 pb-4 relative overflow-hidden">
          {/* Repositioned Vector Orb - Brought down closer to the mic */}
          <div className="w-full flex-1 min-h-[220px] max-h-[320px] relative flex items-center justify-center overflow-visible mt-2">
            {/* TTS Synthesizing / Speaking Throbber Ring around VectorOrb */}
            {(isTtsSpeaking || activeState === 'response') && (
              <>
                <div className="absolute w-60 h-60 rounded-full border-4 border-red-500/20 border-t-red-500 border-r-red-500/70 animate-spin pointer-events-none" />
                <div className="absolute w-72 h-72 rounded-full border border-dashed border-red-500/40 animate-[spin_6s_linear_infinite] pointer-events-none" />
              </>
            )}
            <VectorOrb state={activeState} />
          </div>

          {/* Near-Center Section: Primary Mic Button & Trash Zone */}
          <div className="w-full flex flex-col items-center justify-center my-auto pt-0 pb-3 relative">
            {/* Primary Toggle Mic Button with Throbber Ring */}
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative flex items-center justify-center"
            >
              {isRecording && !isDiscarding && (
                <div className="absolute w-32 h-32 rounded-full bg-red-600/20 animate-ping pointer-events-none" />
              )}

              {/* Model Loading Throbber Ring around Mic */}
              {isModelLoading && (
                <div className="absolute w-32 h-32 rounded-full border-2 border-red-500/20 border-t-red-500 animate-spin pointer-events-none" />
              )}

              {/* TTS Processing Throbber Ring around Mic */}
              {(isTtsSpeaking || activeState === 'response') && (
                <>
                  <div className="absolute w-36 h-36 rounded-full border-4 border-dashed border-red-500 animate-[spin_2s_linear_infinite] pointer-events-none shadow-[0_0_20px_rgba(239,68,68,0.5)]" />
                  <div className="absolute w-44 h-44 rounded-full border border-red-500/30 animate-pulse pointer-events-none" />
                </>
              )}

              <button
                onClick={toggleRecording}
                disabled={!clientEnabled || isDiscarding || isModelLoading}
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
                  !clientEnabled || isModelLoading
                    ? 'bg-zinc-950 border-zinc-800 text-zinc-600 cursor-not-allowed'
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

          {/* Action Controls: Dual-Row Layout */}
          <div className="w-full flex flex-col gap-2 pt-1 pb-4 px-1">
            {/* Top / Secondary Layer: TTS & Playback Controls */}
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                onClick={handleStopTts}
                className={`py-2 px-3 rounded-xl border font-mono text-xs flex items-center justify-center gap-2 active:scale-95 transition ${
                  isTtsSpeaking || activeState === 'response'
                    ? 'bg-red-950/40 border-red-500/80 text-red-400 shadow-[0_0_12px_rgba(239,68,68,0.3)]'
                    : 'bg-zinc-950 border-zinc-900 hover:border-zinc-800 text-zinc-400'
                }`}
                title="Cancel currently active speech immediately"
              >
                <Square size={13} className={isTtsSpeaking || activeState === 'response' ? 'text-red-400 fill-red-400' : 'text-zinc-500'} />
                <span className="font-semibold tracking-wider text-[11px] uppercase">Stop Speech</span>
              </button>

              <button
                onClick={handleQueueFree}
                className={`py-2 px-3 rounded-xl border font-mono text-xs flex items-center justify-center gap-2 active:scale-95 transition ${
                  isTtsSpeaking || activeState === 'response'
                    ? 'bg-red-950/60 border-red-500 text-white shadow-[0_0_15px_rgba(239,68,68,0.4)]'
                    : 'bg-zinc-950 border-zinc-900 hover:border-zinc-800 text-zinc-400'
                }`}
                title="Stop current speech and clear upcoming queued jobs"
              >
                <VolumeX size={14} className={isTtsSpeaking || activeState === 'response' ? 'text-red-400' : 'text-zinc-500'} />
                <span className="font-semibold tracking-wider text-[11px] uppercase">Queue Free</span>
              </button>
            </div>

            {/* Bottom Primary Layer: Mode & Terminal Action Keys */}
            <div className="w-full grid grid-cols-5 gap-1.5">
              <button
                onClick={() => {
                  const nextBtw = !isBtwMode;
                  setIsBtwMode(nextBtw);
                  localStorage.setItem('voicy_is_btw', String(nextBtw));
                  setLastAction(`/btw Mode: ${nextBtw ? 'ON' : 'OFF'}`);
                }}
                className={`py-3 rounded-xl border font-mono text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition ${
                  isBtwMode
                    ? 'bg-red-600/25 border-red-500 text-red-400 shadow-[0_0_12px_rgba(239,68,68,0.4)]'
                    : 'bg-zinc-950 border-zinc-900 hover:border-zinc-800 text-zinc-500'
                }`}
              >
                <span className={`text-[11px] font-black ${isBtwMode ? 'text-red-400' : 'text-zinc-500'}`}>/btw</span>
                <span className="text-[9px] uppercase tracking-wider">{isBtwMode ? 'ON' : 'OFF'}</span>
              </button>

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

            {/* Headset and TTS Routing Modes */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <SlidersHorizontal size={15} /> Interaction & Audio Routing
              </h2>
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-4">
                {/* Phone TTS Output Toggle */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-zinc-300">Play Daemon TTS on Phone</div>
                    <div className="text-[10px] text-zinc-500 font-mono">Process prompts locally using on-device Phonon</div>
                  </div>
                  <button
                    onClick={() => {
                      const nextVal = !phoneTtsEnabled;
                      setPhoneTtsEnabled(nextVal);
                      localStorage.setItem('voicy_phone_tts', String(nextVal));
                      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                        wsRef.current.send(JSON.stringify({ type: 'SET_TTS_ROUTING', route_to_phone: nextVal }));
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-mono font-semibold transition ${
                      phoneTtsEnabled ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {phoneTtsEnabled ? 'ENABLED' : 'DISABLED'}
                  </button>
                </div>

                {/* Headset Button Mode Toggle */}
                <div className="flex items-center justify-between pt-2 border-t border-zinc-900">
                  <div>
                    <div className="text-xs font-medium text-zinc-300">Headset Button Behavior</div>
                    <div className="text-[10px] text-zinc-500 font-mono">Single click toggle vs Hold push-to-talk</div>
                  </div>
                  <button
                    onClick={() => {
                      const nextMode = headsetMode === 'toggle' ? 'ptt' : 'toggle';
                      setHeadsetMode(nextMode);
                      localStorage.setItem('voicy_headset_mode', nextMode);
                    }}
                    className="px-3 py-1 rounded-full text-xs font-mono font-semibold bg-zinc-900 border border-zinc-800 text-red-400"
                  >
                    {headsetMode === 'toggle' ? 'CLICK TOGGLE' : 'PUSH TO TALK'}
                  </button>
                </div>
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
    </div>
  );
}
