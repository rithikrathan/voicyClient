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
  Trash2
} from 'lucide-react';
import { OrbState } from './components/WebpOrb';
import { VectorOrb } from './components/VectorOrb';
import { localTts } from './services/LocalTtsService';

export default function App() {
  // Connection and Settings
  const [daemonHost, setDaemonHost] = useState(() => localStorage.getItem('voicy_host') || '192.168.1.100');
  const [daemonPort, setDaemonPort] = useState(() => localStorage.getItem('voicy_port') || '9099');
  const [showSettings, setShowSettings] = useState(false);
  const [connected, setConnected] = useState(false);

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

  // Transcript Display
  const [liveText, setLiveText] = useState('');
  const [transcriptHistory, setTranscriptHistory] = useState<string[]>([]);
  const [lastAction, setLastAction] = useState('Voicy Ready');
  const [activeVoice, setActiveVoice] = useState('Alba');
  const [volume, setVolume] = useState(100);

  // Refs for Web Audio & WebSocket
  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);

  const favoriteVoices = ['Alba', 'Noa', 'Aldo', 'Teddy', 'Spencer', 'Alfie', 'Edwin', 'Hugh', 'Toby'];

  // Sound effects
  const playSound = (src: string) => {
    try {
      const audio = new Audio(src);
      audio.volume = Math.max(0.1, Math.min(1.0, volume / 100));
      audio.play().catch(() => {});
    } catch {}
  };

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
          setLastAction('WebSocket active');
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
                  if (data.state) {
                    const st = (data.state as string).toLowerCase();
                    if (st === 'recording') setActiveState('listening');
                    else if (st === 'transcribing' || st === 'typing') setActiveState('transcribing');
                    else if (st === 'speaking') setActiveState('response');
                    else setActiveState('idle');
                  }
                  if (data.target !== undefined) {
                    setTarget(data.target);
                  }
                  break;
                case 'TARGET_UPDATE':
                  if (data.target !== undefined) {
                    setTarget(data.target);
                  }
                  break;
                case 'PARTIAL_TEXT':
                  if (data.text) {
                    setLiveText(data.text);
                  }
                  break;
                case 'COMMITTED_TEXT':
                  if (data.text) {
                    setLiveText('');
                    setTranscriptHistory((prev) => [data.text, ...prev.slice(0, 19)]);
                    setLastAction(`Committed: "${data.text.slice(0, 25)}..."`);
                    playSound('/sounds/delivered.mp3');
                  }
                  break;
                case 'TTS_PROMPT':
                  if (data.text) {
                    setActiveState('response');
                    localTts.speak(data.text, { volume }).then(() => {
                      setActiveState('idle');
                    });
                    setLastAction(`TTS: "${data.text.slice(0, 20)}..."`);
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
  }, [daemonHost, daemonPort, volume]);

  // Audio capture
  const startAudioCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      audioStreamRef.current = stream;

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextClass({ sampleRate: 16000 });
      audioContextRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorNodeRef.current = processor;

      const FRAME_SIZE = 480;
      let frameAcc: number[] = [];

      processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);

        for (let i = 0; i < inputData.length; i++) {
          frameAcc.push(inputData[i]);

          if (frameAcc.length === FRAME_SIZE) {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              const pcm16 = new Int16Array(FRAME_SIZE);
              for (let j = 0; j < FRAME_SIZE; j++) {
                pcm16[j] = Math.max(-32768, Math.min(32767, Math.floor(frameAcc[j] * 32767)));
              }
              const packet = new Uint8Array(1 + pcm16.byteLength);
              packet[0] = 0x02;
              new Uint8Array(packet.buffer, 1).set(new Uint8Array(pcm16.buffer));
              wsRef.current.send(packet);
            }
            frameAcc = [];
          }
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch (err) {
      setLastAction(`Mic access error: ${err}`);
    }
  };

  const stopAudioCapture = () => {
    if (processorNodeRef.current) {
      processorNodeRef.current.disconnect();
      processorNodeRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop());
      audioStreamRef.current = null;
    }
  };

  const startRecording = () => {
    if (!clientEnabled) {
      setLastAction('Client disabled by daemon');
      return;
    }
    playSound('/sounds/agentPop.mp3');
    setIsRecording(true);
    setActiveState('listening');
    setLastAction('Listening');

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'RECORD_START' }));
    }
    startAudioCapture();
  };

  const stopRecording = () => {
    setIsRecording(false);
    setDragDownY(0);
    setActiveState('transcribing');
    setLastAction('Transcribing');
    playSound('/sounds/delivered.mp3');

    stopAudioCapture();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'RECORD_STOP' }));
    }
  };

  const discardRecording = () => {
    setIsDiscarding(true);
    playSound('/sounds/discard.mp3');
    setTimeout(() => {
      setIsRecording(false);
      setIsDiscarding(false);
      setDragDownY(0);
      setActiveState('idle');
      setLiveText('');
      setLastAction('Discarded');

      stopAudioCapture();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'RECORD_CANCEL' }));
      }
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
            <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
              <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <Server size={15} /> Daemon Connection Settings
              </h2>
            </div>

            <div className="space-y-4">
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

            {/* Daemon Host Settings */}

            {/* Voice & TTS Settings */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <Volume2 size={15} /> TTS Voice Selection
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {favoriteVoices.map((voice) => (
                  <button
                    key={voice}
                    onClick={() => setActiveVoice(voice)}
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
    </div>
  );
}
