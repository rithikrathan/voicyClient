export interface TtsOptions {
  voice?: string;
  volume?: number;
  rate?: number;
  pitch?: number;
}

export class LocalTtsService {
  private isSynthesizing: boolean = false;

  constructor() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {};
    }
  }

  public isAvailable(): boolean {
    return 'speechSynthesis' in window;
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
