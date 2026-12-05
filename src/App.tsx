import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cpu,
  Send,
  Server,
  Settings,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import { FAVORITE_VOICES, STORAGE_KEYS } from './types/voicy';
import type {
  DaemonStatusFull,
  DeliveryTargetSelection,
  ModelsSnapshot,
  OrbState,
  TmuxPaneInfo,
  VoiceCatalogEntry,
} from './types/voicy';
import { useDaemonSocket } from './services/DaemonClient';
import type { DaemonClientApi } from './services/DaemonClient';
import { VectorOrb } from './components/VectorOrb';
import { TargetDropdown } from './components/TargetDropdown';
import { TranscriptComposer } from './components/TranscriptComposer';
import { ActionDrawer } from './components/ActionDrawer';
import { DaemonSettingsSection } from './components/DaemonSettingsSection';
import { localTts } from './services/LocalTtsService';
import { localStt } from './services/LocalSttService';

const SWIPE_ACTIVATE_PX = 18;
const DISCARD_TRIGGER_PX = 85;
const SEND_TRIGGER_PX = 85;
const TAP_SLOP_PX = 12;
const MAX_DRAG_PX = 115;

const ORB_STATES = new Set<string>(['idle', 'listening', 'transcribing', 'response', 'compute']);

const normalizeOrbState = (raw: string): OrbState | null => {
  const value = raw.toLowerCase();
  if (value === 'speaking') return 'response';
  return ORB_STATES.has(value) ? (value as OrbState) : null;
};

const readStoredTargetSelection = (): DeliveryTargetSelection => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.targetMode);
    if (!raw) return { kind: 'primary' };
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'kind' in parsed) {
      const candidate = parsed as { kind?: unknown; slot?: unknown };
      if (candidate.kind === 'dictate') return { kind: 'dictate' };
      if (
        candidate.kind === 'slot' &&
        typeof candidate.slot === 'number' &&
        Number.isInteger(candidate.slot) &&
        candidate.slot >= 0 &&
        candidate.slot <= 255
      ) {
        return { kind: 'slot', slot: candidate.slot };
      }
      if (candidate.kind === 'primary') return { kind: 'primary' };
    }
  } catch {
    // Ignore malformed persisted selection.
  }
  return { kind: 'primary' };
};

const buildDeliveryOptions = (selection: DeliveryTargetSelection) => ({
  isDictate: selection.kind === 'dictate',
  slot: selection.kind === 'slot' ? selection.slot : undefined,
});

export default function App() {
  // Connection and settings
  const [daemonHost, setDaemonHost] = useState(
    () => localStorage.getItem(STORAGE_KEYS.host) || '192.168.1.100',
  );
  const [daemonPort, setDaemonPort] = useState(
    () => localStorage.getItem(STORAGE_KEYS.port) || '9099',
  );
  const [showSettings, setShowSettings] = useState(false);
  const [connected, setConnected] = useState(false);
  const [isModelLoaded, setIsModelLoaded] = useState(() => localStt.isModelReady());
  const [isModelLoading, setIsModelLoading] = useState(() => localStt.isModelLoading());
  const [modelProgressPercent, setModelProgressPercent] = useState(0);
  const [modelProgressStatus, setModelProgressStatus] = useState('');

  // Client / delivery state
  const [clientEnabled, setClientEnabled] = useState(true);
  const [isBtwMode, setIsBtwMode] = useState(
    () => localStorage.getItem(STORAGE_KEYS.isBtw) === 'true',
  );
  const [targetSelection, setTargetSelection] =
    useState<DeliveryTargetSelection>(readStoredTargetSelection);
  const [primaryTarget, setPrimaryTarget] = useState<string | null>(null);
  const [slots, setSlots] = useState<Record<string, string>>({});

  // UI / orb state
  const [activeState, setActiveState] = useState<OrbState>('idle');
  const [lastAction, setLastAction] = useState('Voicy Ready');
  const [activeVoice, setActiveVoice] = useState(
    () => localStorage.getItem(STORAGE_KEYS.activeVoice) || 'Alba',
  );
  const [volume, setVolume] = useState(() => {
    const raw = localStorage.getItem(STORAGE_KEYS.volume);
    if (raw === null) return 100;
    const stored = Number(raw);
    if (!Number.isFinite(stored)) return 100;
    return Math.min(100, Math.max(0, stored));
  });
  const [phoneTtsEnabled, setPhoneTtsEnabled] = useState(
    () => localStorage.getItem(STORAGE_KEYS.phoneTts) === 'true',
  );
  const [headsetMode, setHeadsetMode] = useState<'toggle' | 'ptt'>(
    () => (localStorage.getItem(STORAGE_KEYS.headsetMode) as 'toggle' | 'ptt') || 'toggle',
  );
  const [sttAvailable, setSttAvailable] = useState(true);
  const [isTtsSpeaking, setIsTtsSpeaking] = useState(false);

  // Daemon telemetry / catalog
  const [daemonStatusFull, setDaemonStatusFull] = useState<DaemonStatusFull | null>(null);
  const [modelsSnapshot, setModelsSnapshot] = useState<ModelsSnapshot | null>(null);
  const [voicesCatalog, setVoicesCatalog] = useState<VoiceCatalogEntry[]>(() =>
    FAVORITE_VOICES.map((name) => ({ name, description: 'Bundled default voice' })),
  );
  const [tmuxPanes, setTmuxPanes] = useState<TmuxPaneInfo[]>([]);
  const [isSwitchingModel, setIsSwitchingModel] = useState(false);

  // Recording / gesture state
  const [isRecording, setIsRecording] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isSendingAnim, setIsSendingAnim] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isTargetMenuOpen, setIsTargetMenuOpen] = useState(false);
  const [draftText, setDraftText] = useState(
    () => localStorage.getItem(STORAGE_KEYS.draftText) || '',
  );

  // Refs
  const phoneTtsEnabledRef = useRef(phoneTtsEnabled);
  const activeVoiceRef = useRef(activeVoice);
  const volumeRef = useRef(volume);
  const isBtwRef = useRef(isBtwMode);
  const isRecordingRef = useRef(false);
  const targetSelectionRef = useRef(targetSelection);
  const draftTextRef = useRef(draftText);
  const audioLevelRef = useRef(0);
  const dragOffsetYRef = useRef(0);
  const isDraggingRef = useRef(false);
  const autoSendAfterStopRef = useRef(false);
  const wasSwipeGestureRef = useRef(false);
  const pointerStartYRef = useRef<number | null>(null);
  const daemonRef = useRef<DaemonClientApi | null>(null);
  const startRecordingRef = useRef<() => void>(() => {});
  const stopRecordingRef = useRef<() => void>(() => {});
  const toggleRecordingRef = useRef<() => void>(() => {});
  const audioPoolRef = useRef<Record<string, HTMLAudioElement>>({});

  useEffect(() => {
    phoneTtsEnabledRef.current = phoneTtsEnabled;
    localStorage.setItem(STORAGE_KEYS.phoneTts, String(phoneTtsEnabled));
  }, [phoneTtsEnabled]);

  useEffect(() => {
    activeVoiceRef.current = activeVoice;
    localStorage.setItem(STORAGE_KEYS.activeVoice, activeVoice);
    localTts.setActiveVoiceName(activeVoice);
  }, [activeVoice]);

  useEffect(() => {
    volumeRef.current = volume;
    localStorage.setItem(STORAGE_KEYS.volume, String(volume));
  }, [volume]);

  useEffect(() => {
    isBtwRef.current = isBtwMode;
    localStorage.setItem(STORAGE_KEYS.isBtw, String(isBtwMode));
  }, [isBtwMode]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    targetSelectionRef.current = targetSelection;
    localStorage.setItem(STORAGE_KEYS.targetMode, JSON.stringify(targetSelection));
  }, [targetSelection]);

  useEffect(() => {
    draftTextRef.current = draftText;
    localStorage.setItem(STORAGE_KEYS.draftText, draftText);
  }, [draftText]);

  // Pre-instantiated audio pool to prevent first-play latency / clipping.
  useEffect(() => {
    const sounds = [
      '/sounds/agentPop.mp3',
      '/sounds/delivered.mp3',
      '/sounds/discard.mp3',
      '/sounds/tts_start.wav',
    ];
    sounds.forEach((src) => {
      try {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audioPoolRef.current[src] = audio;
      } catch {
        // Audio is best-effort only.
      }
    });
  }, []);

  const playSound = (src: string) => {
    try {
      const level = Math.max(0.1, Math.min(1.0, volumeRef.current / 100));
      const cached = audioPoolRef.current[src];
      if (cached) {
        cached.currentTime = 0;
        cached.volume = level;
        cached.play().catch(() => {});
      } else {
        const audio = new Audio(src);
        audio.volume = level;
        audio.play().catch(() => {});
      }
    } catch {
      // Ignore playback failures.
    }
  };

  // Auto-load the on-device Whisper model on launch and on resume.
  useEffect(() => {
    localStt.onModelStatusChange((loaded) => {
      setIsModelLoaded(loaded);
      setIsModelLoading(localStt.isModelLoading());
    });
    localStt.onModelProgress((percent, status) => {
      setModelProgressPercent(percent);
      setModelProgressStatus(status);
    });

    if (!localStt.isModelReady() && !localStt.isModelLoading()) {
      setIsModelLoading(true);
      localStt.triggerLoadModel();
    }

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

  useEffect(() => {
    setSttAvailable(localStt.isSupported());
  }, []);

  // Android hardware back button: close overlays in priority order.
  useEffect(() => {
    (window as any).handleHardwareBack = () => {
      if (isTargetMenuOpen) {
        setIsTargetMenuOpen(false);
        return 'true';
      }
      if (isDrawerOpen) {
        setIsDrawerOpen(false);
        return 'true';
      }
      if (showSettings) {
        setShowSettings(false);
        return 'true';
      }
      return 'false';
    };

    return () => {
      delete (window as any).handleHardwareBack;
    };
  }, [isTargetMenuOpen, isDrawerOpen, showSettings]);

  // Headset button routing.
  useEffect(() => {
    (window as any).onHeadsetEvent = (evt: 'down' | 'up' | 'toggle') => {
      if (!clientEnabled) return;
      if (evt === 'toggle') {
        toggleRecordingRef.current();
      } else if (headsetMode === 'ptt') {
        if (evt === 'down') {
          if (!isRecordingRef.current) startRecordingRef.current();
        } else if (evt === 'up') {
          if (isRecordingRef.current) stopRecordingRef.current();
        }
      } else if (evt === 'down') {
        toggleRecordingRef.current();
      }
    };

    return () => {
      delete (window as any).onHeadsetEvent;
    };
  }, [clientEnabled, headsetMode]);

  const daemon = useDaemonSocket({
    host: daemonHost,
    port: daemonPort,
    phoneTtsEnabled,
    onClientStatus: (enabled) => {
      setClientEnabled(enabled);
      if (!enabled) setLastAction('Client disabled by daemon');
    },
    onStatusUpdate: (target, isBtw) => {
      setPrimaryTarget(target);
      isBtwRef.current = isBtw;
      setIsBtwMode(isBtw);
      // TARGETS_UPDATE only follows ws target actions / connect, so refresh.
      void daemonRef.current?.fetchTargets();
    },
    onStateUpdate: (state) => {
      const mapped = normalizeOrbState(state);
      if (mapped && !isRecordingRef.current) setActiveState(mapped);
    },
    onTargetsUpdate: (snapshot) => {
      setPrimaryTarget(snapshot.primary);
      setSlots(snapshot.slots);
    },
    onTtsPrompt: (text) => {
      playSound('/sounds/tts_start.wav');
      if (!phoneTtsEnabledRef.current) return;
      setActiveState('response');
      setIsTtsSpeaking(true);
      setLastAction(`Phone TTS: "${text.slice(0, 20)}..."`);
      localTts
        .speak(text, { voice: activeVoiceRef.current, volume: volumeRef.current })
        .finally(() => {
          setIsTtsSpeaking(false);
          setActiveState('idle');
        });
    },
    onActionError: (message) => {
      setLastAction(`Error: ${message}`);
    },
    onStatusFull: (status) => {
      setDaemonStatusFull(status);
      setPrimaryTarget(status.target);
      setSlots(status.slots);
    },
    onVoicesLoaded: (voices) => {
      if (voices.length > 0) setVoicesCatalog(voices);
    },
    onModelsLoaded: (models) => {
      setModelsSnapshot(models);
    },
    onTmuxPanesLoaded: (panes) => {
      setTmuxPanes(panes);
    },
    onConnectionChange: (isConnected, notice) => {
      setConnected(isConnected);
      setLastAction(notice);
    },
  });

  daemonRef.current = daemon;

  const saveHostSettings = (host: string, port: string) => {
    setDaemonHost(host);
    setDaemonPort(port);
    localStorage.setItem(STORAGE_KEYS.host, host);
    localStorage.setItem(STORAGE_KEYS.port, port);
  };

  const handleTriggerLoadModel = () => {
    setIsModelLoading(true);
    localStt.triggerLoadModel();
  };

  const deliverCurrentText = (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean) {
      setActiveState('idle');
      daemonRef.current?.sendClientState('IDLE');
      return;
    }

    const options = buildDeliveryOptions(targetSelectionRef.current);
    const delivered = daemonRef.current?.deliverText({
      text: clean,
      isBtw: isBtwRef.current,
      isDictate: options.isDictate,
      slot: options.slot,
      pressEnter: true,
    });

    if (!delivered) {
      setLastAction('Daemon offline — draft kept');
      setActiveState('idle');
      return;
    }

    setDraftText('');
    draftTextRef.current = '';
    setActiveState('idle');
    daemonRef.current?.sendClientState('IDLE');
    setLastAction(`Delivered: "${clean.slice(0, 24)}..."`);
    playSound('/sounds/delivered.mp3');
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
    isRecordingRef.current = true;
    setActiveState('listening');
    setLastAction('Listening (on-device)');
    daemonRef.current?.sendClientState('LISTENING');

    void localStt.start({
      onPartial: () => {},
      onFinal: (text) => {
        const incoming = text.trim();
        const base = draftTextRef.current;
        const nextText = !incoming
          ? base
          : !base.trim()
            ? incoming
            : `${base}${/\s$/.test(base) ? '' : ' '}${incoming}`;

        setDraftText(nextText);
        draftTextRef.current = nextText;
        setIsRecording(false);
        isRecordingRef.current = false;

        if (autoSendAfterStopRef.current) {
          autoSendAfterStopRef.current = false;
          if (nextText.trim()) {
            deliverCurrentText(nextText);
          } else {
            setActiveState('idle');
            daemonRef.current?.sendClientState('IDLE');
            setLastAction('Nothing captured');
          }
        } else {
          setActiveState('idle');
          daemonRef.current?.sendClientState('IDLE');
          setLastAction(
            incoming ? 'Transcript added — edit or swipe up to send' : 'No speech detected',
          );
        }
      },
      onError: (err) => {
        autoSendAfterStopRef.current = false;
        setIsRecording(false);
        isRecordingRef.current = false;
        setActiveState('idle');
        daemonRef.current?.sendClientState('IDLE');
        setLastAction(`STT notice: ${err}`);
      },
      onStateChange: (listening) => {
        if (!listening) {
          isRecordingRef.current = false;
          setIsRecording(false);
        }
      },
      onAudioLevel: (level) => {
        audioLevelRef.current = level;
      },
    });
  };

  const stopRecording = () => {
    setIsRecording(false);
    isRecordingRef.current = false;
    setDragY(0);
    dragOffsetYRef.current = 0;
    setActiveState('transcribing');
    setLastAction('Transcribing...');
    daemonRef.current?.sendClientState('TRANSMITTING');
    localStt.stop();
  };

  const discardRecording = () => {
    autoSendAfterStopRef.current = false;
    setIsDiscarding(true);
    playSound('/sounds/discard.mp3');
    localStt.abort();
    daemonRef.current?.sendClientState('IDLE');
    dragOffsetYRef.current = 0;
    setDragY(0);

    setTimeout(() => {
      setIsRecording(false);
      isRecordingRef.current = false;
      setIsDiscarding(false);
      setActiveState('idle');
      setLastAction('Discarded');
    }, 280);
  };

  const toggleRecording = () => {
    if (isRecordingRef.current) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  // Keep effect-driven headset handlers pointing at the latest closures.
  startRecordingRef.current = startRecording;
  stopRecordingRef.current = stopRecording;
  toggleRecordingRef.current = toggleRecording;

  // Unified pointer gestures: swipe up sends, swipe down discards.
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartYRef.current = e.clientY;
    wasSwipeGestureRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is best-effort.
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartYRef.current === null) return;

    const deltaY = e.clientY - pointerStartYRef.current;
    if (Math.abs(deltaY) > TAP_SLOP_PX) wasSwipeGestureRef.current = true;

    let clamped = deltaY;
    if (deltaY > 0 && !isRecordingRef.current) clamped = 0;
    if (deltaY < 0 && !(isRecordingRef.current || Boolean(draftTextRef.current.trim()))) {
      clamped = 0;
    }

    if (Math.abs(clamped) > 2) isDraggingRef.current = true;
    clamped = Math.max(-MAX_DRAG_PX, Math.min(MAX_DRAG_PX, clamped));
    dragOffsetYRef.current = clamped;
    setDragY(clamped);
  };

  const releasePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Already released.
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartYRef.current = null;
    isDraggingRef.current = false;
    releasePointer(e);

    const deltaY = dragOffsetYRef.current;
    if (deltaY >= DISCARD_TRIGGER_PX && isRecordingRef.current) {
      discardRecording();
      return;
    }

    if (deltaY <= -SEND_TRIGGER_PX) {
      if (isRecordingRef.current) {
        autoSendAfterStopRef.current = true;
        dragOffsetYRef.current = 0;
        setDragY(0);
        stopRecording();
        return;
      }
      if (draftTextRef.current.trim()) {
        setIsSendingAnim(true);
        dragOffsetYRef.current = 0;
        setDragY(0);
        deliverCurrentText(draftTextRef.current);
        setTimeout(() => setIsSendingAnim(false), 240);
        return;
      }
    }

    dragOffsetYRef.current = 0;
    setDragY(0);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartYRef.current = null;
    isDraggingRef.current = false;
    dragOffsetYRef.current = 0;
    setDragY(0);
    releasePointer(e);
  };

  const handleRecordClick = () => {
    if (wasSwipeGestureRef.current) {
      wasSwipeGestureRef.current = false;
      return;
    }
    if (!clientEnabled || isDiscarding || isModelLoading) return;
    toggleRecording();
  };

  const handleStopTts = () => {
    localTts.stop();
    setIsTtsSpeaking(false);
    setActiveState('idle');
    setLastAction('TTS playback stopped');
    void daemonRef.current?.stopDaemonTts();
  };

  const handleQueueFree = () => {
    localTts.stop();
    setIsTtsSpeaking(false);
    setActiveState('idle');
    setLastAction('TTS queue cleared');
    void daemonRef.current?.queueFreeDaemonTts();
  };

  const handleResend = () => {
    const sent = daemonRef.current?.resend() ?? false;
    setLastAction(sent ? 'Resent last delivery' : 'Resend unavailable');
  };

  const sendRemoteKey = (key: string, label: string) => {
    if (!clientEnabled) return;
    const options = buildDeliveryOptions(targetSelectionRef.current);
    const sent =
      daemonRef.current?.sendKey({
        key,
        isDictate: options.isDictate,
        slot: options.slot,
      }) ?? false;
    setLastAction(sent ? `Key: ${label}` : 'Daemon offline — key not sent');
  };

  const handleSpeakDesktop = (text: string) => {
    const target = daemonRef.current;
    if (!target) return;
    setLastAction(`Desktop SPEAK: "${text.slice(0, 20)}..."`);
    void target.speakDesktop(text, activeVoiceRef.current, volumeRef.current).then((result) => {
      if (!result.success) setLastAction(`Speak failed: ${result.message}`);
    });
  };

  const handleToggleBtw = () => {
    const next = !isBtwRef.current;
    isBtwRef.current = next;
    setIsBtwMode(next);
    setLastAction(`/btw Mode: ${next ? 'ON' : 'OFF'}`);
  };

  const handleToggleDictate = () => {
    const next: DeliveryTargetSelection =
      targetSelectionRef.current.kind === 'dictate' ? { kind: 'primary' } : { kind: 'dictate' };
    targetSelectionRef.current = next;
    setTargetSelection(next);
    setLastAction(next.kind === 'dictate' ? 'Delivery: --dictate' : 'Delivery: primary target');
  };

  const handleSelectVoice = (voice: string) => {
    setActiveVoice(voice);
    setLastAction(`Voice: ${voice}`);
  };

  const testVoicePlayback = () => {
    setActiveState('response');
    setIsTtsSpeaking(true);
    setLastAction(`Testing voice: ${activeVoice}`);
    localTts
      .speak(`Voicy on-device speech engine active with ${activeVoice} voice.`, {
        voice: activeVoice,
        volume,
      })
      .finally(() => {
        setIsTtsSpeaking(false);
        setActiveState('idle');
      });
  };

  const handleSelectModel = (name: string) => {
    const target = daemonRef.current;
    if (!target) return;
    setIsSwitchingModel(true);
    setLastAction(`Switching model to ${name}...`);
    void target
      .setModel(name)
      .then((result) => {
        setLastAction(result.success ? `Model: ${name}` : `Model switch failed: ${result.message}`);
        if (result.success) void target.fetchStatusFull();
      })
      .finally(() => setIsSwitchingModel(false));
  };

  const handleToggleDatasetAudio = (enabled: boolean) => {
    const target = daemonRef.current;
    if (!target) return;
    setLastAction(`Dataset audio: ${enabled ? 'ON' : 'OFF'}`);
    void target.setDatasetAudio(enabled).then((result) => {
      if (!result.success) setLastAction(`Dataset audio failed: ${result.message}`);
    });
  };

  const handleToggleDatasetText = (enabled: boolean) => {
    const target = daemonRef.current;
    if (!target) return;
    setLastAction(`Dataset text: ${enabled ? 'ON' : 'OFF'}`);
    void target.setDatasetText(enabled).then((result) => {
      if (!result.success) setLastAction(`Dataset text failed: ${result.message}`);
    });
  };

  const handleRefreshStatus = () => {
    const target = daemonRef.current;
    if (!target) return;
    void target.fetchStatusFull();
    void target.fetchTargets();
  };

  const requireDaemon = (): DaemonClientApi => {
    const target = daemonRef.current;
    if (!target) throw new Error('Daemon not ready');
    return target;
  };

  const handleSetPrimary = async (dest: string) => {
    const result = await requireDaemon().setPrimaryTarget(dest);
    if (!result.success) throw new Error(result.message || 'Failed to set primary target');
    setLastAction(dest === 'none' ? 'Primary target cleared' : `Primary target: ${dest}`);
  };

  const handleSetSlot = async (slot: number, dest: string) => {
    const result = await requireDaemon().setTargetSlot(slot, dest);
    if (!result.success) throw new Error(result.message || `Failed to set slot ${slot}`);
    setLastAction(`Slot ${slot}: ${dest}`);
  };

  const handleClearSlot = async (slot: number) => {
    const result = await requireDaemon().clearTargetSlot(slot);
    if (!result.success) throw new Error(result.message || `Failed to clear slot ${slot}`);
    setLastAction(`Slot ${slot} cleared`);
  };

  const handleClearAll = async () => {
    const result = await requireDaemon().clearAllTargets();
    if (!result.success) throw new Error(result.message || 'Failed to clear targets');
    setLastAction('All targets cleared');
  };

  const handleTargetToggle = () => {
    const next = !isTargetMenuOpen;
    setIsTargetMenuOpen(next);
    if (next) {
      void daemonRef.current?.fetchTargets();
      void daemonRef.current?.fetchTmuxPanes();
    }
  };

  const handleSelectDeliveryMode = (mode: DeliveryTargetSelection) => {
    targetSelectionRef.current = mode;
    setTargetSelection(mode);
    setLastAction(
      mode.kind === 'dictate'
        ? 'Delivery: --dictate'
        : mode.kind === 'slot'
          ? `Delivery slot: ${mode.slot}`
          : 'Delivery: primary target',
    );
  };

  const handleTargetRefresh = () => {
    void daemonRef.current?.fetchTargets();
    void daemonRef.current?.fetchTmuxPanes();
  };

  const targetLabel =
    targetSelection.kind === 'dictate'
      ? '--dictate'
      : targetSelection.kind === 'slot'
        ? `S${targetSelection.slot}${slots[String(targetSelection.slot)] ? ` · ${slots[String(targetSelection.slot)]}` : ''}`
        : primaryTarget && primaryTarget !== 'none'
          ? primaryTarget
          : 'primary';

  const isSendPopupArmed = dragY <= -65 || isSendingAnim;
  const isDiscardPopupArmed = dragY >= 65 || isDiscarding;
  const showSendPopup = dragY < -SWIPE_ACTIVATE_PX || isSendingAnim;
  const showDiscardPopup = dragY > SWIPE_ACTIVATE_PX || isDiscarding;
  const ttsEngineLabel = localTts.getEngineInfo().label;

  return (
    <div className="flex flex-col h-[100dvh] w-screen bg-black text-white select-none overflow-hidden justify-between pt-[max(env(safe-area-inset-top,0px),12px)] pb-[max(env(safe-area-inset-bottom,0px),28px)]">
      {/* Top Header */}
      <header className="pt-3 pb-3 px-5 border-b border-zinc-900 bg-black/95 backdrop-blur z-30 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={`w-2.5 h-2.5 shrink-0 rounded-full transition-colors ${
                connected
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]'
                  : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]'
              }`}
            />
            <span className="font-black tracking-wider text-xs uppercase text-red-500">
              VOICY <span className="text-zinc-600 font-normal">CLIENT</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <TargetDropdown
              connected={connected}
              isOpen={isTargetMenuOpen}
              onToggleOpen={handleTargetToggle}
              onClose={() => setIsTargetMenuOpen(false)}
              selection={targetSelection}
              onSelectDeliveryMode={handleSelectDeliveryMode}
              primaryTarget={primaryTarget}
              slots={slots}
              tmuxPanes={tmuxPanes}
              onRefreshTargets={handleTargetRefresh}
              onSetPrimary={handleSetPrimary}
              onSetSlot={handleSetSlot}
              onClearSlot={handleClearSlot}
              onClearAll={handleClearAll}
            />

            <button
              onClick={() => {
                setShowSettings(!showSettings);
                setIsTargetMenuOpen(false);
                setIsDrawerOpen(false);
              }}
              className="p-1.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-red-900/50 text-zinc-400 hover:text-red-400 transition active:scale-95"
              aria-label="Settings"
            >
              {showSettings ? <ArrowLeft size={16} /> : <Settings size={16} />}
            </button>
          </div>
        </div>
      </header>

      {!showSettings ? (
        <>
          <main className="flex-1 min-h-0 flex flex-col">
            <TranscriptComposer
              text={draftText}
              onChange={(value) => {
                setDraftText(value);
                draftTextRef.current = value;
              }}
              onClear={() => {
                setDraftText('');
                draftTextRef.current = '';
              }}
              isRecording={isRecording}
              isBtwMode={isBtwMode}
              targetLabel={targetLabel}
            />

            {/* Record button zone */}
            <div className="shrink-0 flex flex-col items-center justify-center pt-1 pb-1">
              {/* Send paper rocket popup (directly above button) */}
              <div
                className={`pointer-events-none mb-3 flex flex-col items-center transition-all duration-200 ${
                  showSendPopup
                    ? 'opacity-100 scale-100 translate-y-0'
                    : 'opacity-0 scale-75 translate-y-2'
                }`}
              >
                <div
                  className={`p-3 rounded-full border transition-colors ${
                    isSendPopupArmed
                      ? 'bg-black border-red-500 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.45)] animate-bounce'
                      : 'bg-black border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Send size={22} />
                </div>
              </div>

              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onClick={handleRecordClick}
                className="relative flex touch-none items-center justify-center"
              >
                {isRecording && !isDiscarding && (
                  <div className="pointer-events-none absolute h-32 w-32 rounded-full bg-red-600/20 animate-ping" />
                )}

                {isModelLoading && (
                  <div className="pointer-events-none absolute h-32 w-32 rounded-full border-2 border-red-500/20 border-t-red-500 animate-spin" />
                )}

                {(isTtsSpeaking || activeState === 'response') && (
                  <>
                    <div className="pointer-events-none absolute h-36 w-36 rounded-full border-4 border-dashed border-red-500 animate-[spin_2s_linear_infinite] shadow-[0_0_20px_rgba(239,68,68,0.5)]" />
                    <div className="pointer-events-none absolute h-44 w-44 rounded-full border border-red-500/30 animate-pulse" />
                  </>
                )}

                <button
                  type="button"
                  aria-disabled={!clientEnabled || isDiscarding || isModelLoading}
                  style={{
                    transform: isDiscarding
                      ? 'translateY(120px) scale(0.15)'
                      : isSendingAnim
                        ? 'translateY(-95px) scale(0.75)'
                        : dragY !== 0
                          ? `translateY(${dragY}px) scale(${Math.max(0.72, 1 - Math.abs(dragY) / 220)})`
                          : 'translateY(0) scale(1)',
                    opacity: isDiscarding ? 0 : isSendingAnim ? 0.2 : 1,
                    transition:
                      isDiscarding || isSendingAnim
                        ? 'transform 240ms cubic-bezier(0.4, 0, 0.2, 1), opacity 220ms ease-out'
                        : 'none',
                  }}
                  className={`relative flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 shadow-2xl ${
                    !clientEnabled || isModelLoading
                      ? 'bg-black border-zinc-800 opacity-50 cursor-not-allowed'
                      : isRecording
                        ? 'bg-black border-red-500 shadow-[0_0_35px_rgba(239,68,68,0.55)] ring-4 ring-red-950/80'
                        : 'bg-black border-zinc-800 hover:border-red-900/60'
                  }`}
                  aria-label="Record voice"
                >
                  <VectorOrb
                    state={activeState}
                    audioLevelRef={audioLevelRef}
                    dragOffsetYRef={dragOffsetYRef}
                    isDraggingRef={isDraggingRef}
                    scaleMode="button"
                    className="pointer-events-none"
                  />
                </button>
              </div>

              {/* Trash can drop popup (directly below button) */}
              <div
                className={`pointer-events-none mt-3 flex flex-col items-center transition-all duration-200 ${
                  showDiscardPopup
                    ? 'opacity-100 scale-100 translate-y-0'
                    : 'opacity-0 scale-75 -translate-y-2'
                }`}
              >
                <div
                  className={`p-3 rounded-full border transition-colors ${
                    isDiscardPopupArmed
                      ? 'bg-black border-red-500 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.45)] animate-bounce'
                      : 'bg-black border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Trash2 size={22} />
                </div>
              </div>
            </div>
          </main>

          <ActionDrawer
            isOpen={isDrawerOpen}
            onOpen={() => setIsDrawerOpen(true)}
            onClose={() => setIsDrawerOpen(false)}
            lastAction={lastAction}
            connected={connected}
            clientEnabled={clientEnabled}
            isTtsSpeaking={isTtsSpeaking}
            activeState={activeState}
            isBtwMode={isBtwMode}
            onToggleBtw={handleToggleBtw}
            isDictateMode={targetSelection.kind === 'dictate'}
            onToggleDictate={handleToggleDictate}
            onStopTts={handleStopTts}
            onQueueFree={handleQueueFree}
            onResend={handleResend}
            onSendKey={sendRemoteKey}
            onSpeakDesktop={handleSpeakDesktop}
            daemonStatus={daemonStatusFull}
            onRefreshStatus={handleRefreshStatus}
            onOpenSettings={() => {
              setIsDrawerOpen(false);
              setShowSettings(true);
            }}
          />
        </>
      ) : (
        /* Settings screen with safe areas */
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
                  <span
                    className={
                      'font-mono text-[11px] ' +
                      (isModelLoaded
                        ? 'text-emerald-400 font-semibold'
                        : isModelLoading
                          ? 'text-amber-400'
                          : 'text-zinc-500')
                    }
                  >
                    {isModelLoaded
                      ? 'Loaded & Active'
                      : isModelLoading
                        ? (modelProgressStatus || 'Loading...') +
                          ' (' +
                          modelProgressPercent +
                          '%)'
                        : 'Not Loaded'}
                  </span>
                </div>
                <button
                  onClick={handleTriggerLoadModel}
                  disabled={isModelLoaded || isModelLoading}
                  className={
                    'w-full py-2.5 px-4 rounded-lg text-xs font-semibold flex items-center justify-center space-x-2 transition-colors ' +
                    (isModelLoaded
                      ? 'bg-zinc-900 text-zinc-500 cursor-default'
                      : isModelLoading
                        ? 'bg-amber-600/30 text-amber-300 border border-amber-600/50'
                        : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-950/50')
                  }
                >
                  <Cpu size={14} />
                  <span>
                    {isModelLoaded
                      ? 'Model Loaded'
                      : isModelLoading
                        ? 'Loading Model...'
                        : 'Load Model'}
                  </span>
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
                  <span
                    className={`font-mono text-[11px] ${
                      sttAvailable ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {sttAvailable
                      ? 'On-Device Sherpa-ONNX Whisper'
                      : 'Native Bridge Unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">TTS Engine</span>
                  <span className="font-mono text-[11px] text-emerald-400">{ttsEngineLabel}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Data Boundary</span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    Audio stays on device; text only
                  </span>
                </div>
              </div>
            </div>

            {/* Daemon telemetry, voices, models, datasets */}
            <DaemonSettingsSection
              connected={connected}
              statusFull={daemonStatusFull}
              modelsSnapshot={modelsSnapshot}
              isSwitchingModel={isSwitchingModel}
              voices={voicesCatalog}
              activeVoice={activeVoice}
              onSelectVoice={handleSelectVoice}
              onTestVoice={testVoicePlayback}
              onRefreshStatus={handleRefreshStatus}
              onSelectModel={handleSelectModel}
              onToggleDatasetAudio={handleToggleDatasetAudio}
              onToggleDatasetText={handleToggleDatasetText}
            />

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

            {/* Headset and TTS Routing Modes */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-red-500 uppercase flex items-center gap-2">
                <SlidersHorizontal size={15} /> Interaction & Audio Routing
              </h2>
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-900 space-y-4">
                {/* Phone TTS Output Toggle */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-zinc-300">
                      Play Daemon TTS on Phone
                    </div>
                    <div className="text-[10px] text-zinc-500 font-mono">
                      Process prompts locally using on-device Phonon
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const nextVal = !phoneTtsEnabled;
                      setPhoneTtsEnabled(nextVal);
                      localStorage.setItem(STORAGE_KEYS.phoneTts, String(nextVal));
                      daemonRef.current?.setTtsRouting(nextVal);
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
                    <div className="text-xs font-medium text-zinc-300">
                      Headset Button Behavior
                    </div>
                    <div className="text-[10px] text-zinc-500 font-mono">
                      Single click toggle vs Hold push-to-talk
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const nextMode = headsetMode === 'toggle' ? 'ptt' : 'toggle';
                      setHeadsetMode(nextMode);
                      localStorage.setItem(STORAGE_KEYS.headsetMode, nextMode);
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
