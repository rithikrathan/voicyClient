// On-Device STT Service for Voicy Client
// Performs speech recognition completely locally on the device (Web Speech API / Native WebView engine)
// and handles audio analysis for visualizer feedback.

export interface SttCallbacks {
  onPartial?: (text: string) => void;
  onFinal?: (text: string) => void;
  onError?: (error: string) => void;
  onStateChange?: (isListening: boolean) => void;
}

export interface SttEngineInfo {
  name: string;
  isAvailable: boolean;
  permissionStatus: 'prompt' | 'granted' | 'denied' | 'unknown';
  language: string;
  isContinuous: boolean;
}

// Browser Web Speech API interfaces
interface ISpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    item(index: number): {
      isFinal: boolean;
      length: number;
      item(index: number): { transcript: string; confidence: number };
      [index: number]: { transcript: string; confidence: number };
    };
    [index: number]: {
      isFinal: boolean;
      length: number;
      item(index: number): { transcript: string; confidence: number };
      [index: number]: { transcript: string; confidence: number };
    };
  };
}

interface ISpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface ISpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: ISpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: ISpeechRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export class LocalSttService {
  private recognition: ISpeechRecognition | null = null;
  private isListeningActive: boolean = false;
  private isAborted: boolean = false;
  private accumulatedFinalText: string = '';
  private currentPartialText: string = '';
  private callbacks: SttCallbacks = {};
  private language: string = 'en-US';
  private permissionStatus: 'prompt' | 'granted' | 'denied' | 'unknown' = 'unknown';

  constructor() {
    this.initRecognition();
    this.checkPermission();
  }

  public isSupported(): boolean {
    const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : {};
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }

  private initRecognition() {
    if (typeof window === 'undefined') return;
    const win = window as unknown as Record<string, unknown>;
    const SpeechRecognitionClass = (win.SpeechRecognition || win.webkitSpeechRecognition) as
      | (new () => ISpeechRecognition)
      | undefined;

    if (!SpeechRecognitionClass) {
      return;
    }

    try {
      const recog = new SpeechRecognitionClass();
      recog.continuous = true;
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      recog.lang = this.language;

      recog.onstart = () => {
        this.isListeningActive = true;
        this.callbacks.onStateChange?.(true);
      };

      recog.onresult = (event: ISpeechRecognitionEvent) => {
        if (this.isAborted) return;

        let interim = '';
        let finalChunk = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const transcript = res[0]?.transcript || '';

          if (res.isFinal) {
            finalChunk += transcript;
          } else {
            interim += transcript;
          }
        }

        if (finalChunk) {
          this.accumulatedFinalText = (this.accumulatedFinalText ? this.accumulatedFinalText + ' ' : '') + finalChunk.trim();
        }

        this.currentPartialText = interim.trim();
        const fullLiveText = [this.accumulatedFinalText, this.currentPartialText].filter(Boolean).join(' ');

        if (fullLiveText) {
          this.callbacks.onPartial?.(fullLiveText);
        }
      };

      recog.onerror = (event: ISpeechRecognitionErrorEvent) => {
        if (this.isAborted && (event.error === 'aborted' || event.error === 'no-speech')) {
          return;
        }
        if (event.error === 'not-allowed') {
          this.permissionStatus = 'denied';
        }
        this.callbacks.onError?.(event.error);
      };

      recog.onend = () => {
        this.isListeningActive = false;
        this.callbacks.onStateChange?.(false);

        if (this.isAborted) {
          this.isAborted = false;
          this.accumulatedFinalText = '';
          this.currentPartialText = '';
          return;
        }

        const completeResult = [this.accumulatedFinalText, this.currentPartialText].filter(Boolean).join(' ').trim();
        if (completeResult) {
          this.callbacks.onFinal?.(completeResult);
        }

        this.accumulatedFinalText = '';
        this.currentPartialText = '';
      };

      this.recognition = recog;
    } catch {
      this.recognition = null;
    }
  }

  public async checkPermission(): Promise<'prompt' | 'granted' | 'denied' | 'unknown'> {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const res = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        this.permissionStatus = res.state as 'prompt' | 'granted' | 'denied';
        res.onchange = () => {
          this.permissionStatus = res.state as 'prompt' | 'granted' | 'denied';
        };
      } catch {
        this.permissionStatus = 'unknown';
      }
    }
    return this.permissionStatus;
  }

  public async requestPermission(): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        this.permissionStatus = 'granted';
        return true;
      }
    } catch {
      this.permissionStatus = 'denied';
    }
    return false;
  }

  public start(callbacks: SttCallbacks) {
    this.callbacks = callbacks;
    this.isAborted = false;
    this.accumulatedFinalText = '';
    this.currentPartialText = '';

    if (!this.recognition) {
      this.initRecognition();
    }

    if (!this.recognition) {
      callbacks.onError?.('Local Web Speech API not supported on this platform');
      return;
    }

    try {
      this.recognition.start();
    } catch (e: unknown) {
      const err = e as { name?: string };
      if (err.name === 'InvalidStateError') {
        // Recognition was already active, restart cleanly
        this.recognition.stop();
        setTimeout(() => {
          try {
            this.recognition?.start();
          } catch {}
        }, 50);
      } else {
        callbacks.onError?.(String(e));
      }
    }
  }

  public stop() {
    this.isAborted = false;
    if (this.recognition && this.isListeningActive) {
      try {
        this.recognition.stop();
      } catch {}
    }
  }

  public abort() {
    this.isAborted = true;
    this.accumulatedFinalText = '';
    this.currentPartialText = '';
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {}
    }
    this.isListeningActive = false;
  }

  public isListening(): boolean {
    return this.isListeningActive;
  }

  public setLanguage(lang: string) {
    this.language = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  public getEngineInfo(): SttEngineInfo {
    return {
      name: 'On-Device Speech Recognizer (Web Speech / WebView API)',
      isAvailable: this.isSupported(),
      permissionStatus: this.permissionStatus,
      language: this.language,
      isContinuous: true
    };
  }
}

export const localStt = new LocalSttService();
