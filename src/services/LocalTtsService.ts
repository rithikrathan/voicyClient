export interface TtsOptions {
  voice?: string;
  volume?: number;
  rate?: number;
  pitch?: number;
}

declare global {
  interface Window {
    onVoicyTtsStart?: () => void;
    onVoicyTtsEnd?: () => void;
  }
}

export class LocalTtsService {
  private isSynthesizing: boolean = false;
  private activeVoiceName: string = 'Alba';

  constructor() {
    this.activeVoiceName = localStorage.getItem('voicy_active_voice') || 'Alba';
    if (typeof window !== 'undefined') {
      const originalEnd = window.onVoicyTtsEnd;
      window.onVoicyTtsEnd = () => {
        this.isSynthesizing = false;
        if (originalEnd) originalEnd();
      };
    }
  }

  public isAvailable(): boolean {
    return true;
  }

  public setActiveVoiceName(voiceName: string) {
    this.activeVoiceName = voiceName;
    localStorage.setItem('voicy_active_voice', voiceName);
  }

  public getActiveVoiceName(): string {
    return this.activeVoiceName || localStorage.getItem('voicy_active_voice') || 'Alba';
  }

  public speak(text: string, options: TtsOptions = {}): Promise<void> {
    return new Promise((resolve) => {
      if (!text.trim()) {
        resolve();
        return;
      }

      this.stop();
      this.isSynthesizing = true;

      const voiceNameToUse = options.voice || this.activeVoiceName;
      const rate = options.rate || 1.0;
      const pitch = options.pitch || 1.0;

      // 1. AndroidVoicy native TTS bridge
      if (typeof window !== 'undefined' && window.AndroidVoicy?.speak) {
        let isDone = false;
        const finish = () => {
          if (!isDone) {
            isDone = true;
            this.isSynthesizing = false;
            resolve();
          }
        };

        window.onVoicyTtsEnd = finish;
        window.AndroidVoicy.speak(text, voiceNameToUse, rate, pitch);

        // Fallback safety timeout in case native TTS fails to call callback
        const approxDurationMs = Math.max(3000, (text.split(/\s+/).length / 2) * 1000 + 2000);
        setTimeout(finish, approxDurationMs);
        return;
      }

      // 2. Web Speech API fallback
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = rate;
        utterance.pitch = pitch;
        utterance.onend = () => {
          this.isSynthesizing = false;
          resolve();
        };
        utterance.onerror = () => {
          this.isSynthesizing = false;
          resolve();
        };
        window.speechSynthesis.speak(utterance);
        return;
      }

      this.isSynthesizing = false;
      resolve();
    });
  }

  public stop(): void {
    if (typeof window !== 'undefined' && window.AndroidVoicy?.stopSpeak) {
      window.AndroidVoicy.stopSpeak();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isSynthesizing = false;
  }

  public isSpeaking(): boolean {
    return this.isSynthesizing;
  }
}

export const localTts = new LocalTtsService();
