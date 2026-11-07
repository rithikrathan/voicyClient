export interface TtsOptions {
  voice?: string;
  volume?: number;
  rate?: number;
  pitch?: number;
}

export class LocalTtsService {
  private isSynthesizing: boolean = false;
  private voices: SpeechSynthesisVoice[] = [];
  private activeVoiceName: string = 'Alba';

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.loadVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        this.loadVoices();
      };
    }
  }

  private loadVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.voices = window.speechSynthesis.getVoices();
    }
  }

  public getAvailableVoices(): SpeechSynthesisVoice[] {
    if (this.voices.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.loadVoices();
    }
    return this.voices;
  }

  public isAvailable(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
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
      if (!this.isAvailable() || !text.trim()) {
        resolve();
        return;
      }

      this.stop();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.volume = options.volume !== undefined ? Math.max(0, Math.min(1, options.volume / 100)) : 1.0;
      utterance.rate = options.rate || 1.0;
      utterance.pitch = options.pitch || 1.0;

      const voiceNameToUse = options.voice || this.activeVoiceName;
      if (this.voices.length > 0 && voiceNameToUse) {
        // Try finding matching voice by name or language
        const matched = this.voices.find(
          (v) =>
            v.name.toLowerCase().includes(voiceNameToUse.toLowerCase()) ||
            v.lang.toLowerCase().includes(voiceNameToUse.toLowerCase())
        );
        if (matched) {
          utterance.voice = matched;
        } else {
          // Fallback to standard English voice if available
          const enVoice = this.voices.find((v) => v.lang.startsWith('en'));
          if (enVoice) {
            utterance.voice = enVoice;
          }
        }
      }

      utterance.onend = () => {
        this.isSynthesizing = false;
        resolve();
      };

      utterance.onerror = () => {
        this.isSynthesizing = false;
        resolve();
      };

      this.isSynthesizing = true;
      window.speechSynthesis.speak(utterance);
    });
  }

  public stop(): void {
    if (this.isAvailable()) {
      window.speechSynthesis.cancel();
      this.isSynthesizing = false;
    }
  }

  public isSpeaking(): boolean {
    return this.isSynthesizing;
  }
}

export const localTts = new LocalTtsService();
