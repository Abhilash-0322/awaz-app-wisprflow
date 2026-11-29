import type { SupportedLanguage } from '../types';

export const GROQ_TTS_MODEL = 'canopylabs/orpheus-v1-english';
export const GROQ_TTS_VOICE = 'autumn';

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAbort: AbortController | null = null;

/**
 * Guardrail: Keep every spoken response under 3 short sentences
 * so elderly users (55+) can follow effortlessly.
 */
export function enforceShortSpokenSentences(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const sentences = cleaned.split(/(?<=[.!?।])\s+/).filter(Boolean);
  if (sentences.length <= 3) {
    return cleaned;
  }
  return sentences.slice(0, 3).join(' ');
}

function hasNonLatinScript(text: string): boolean {
  return /[\u0900-\u097F\u0980-\u09FF\u0B80-\u0BFF]/.test(text);
}

function pickVoiceForLanguage(
  voices: SpeechSynthesisVoice[],
  lang: SupportedLanguage
): SpeechSynthesisVoice | undefined {
  const targetLangs: Record<SupportedLanguage, string[]> = {
    hinglish: ['hi-IN', 'en-IN', 'en-GB', 'en-US'],
    'hi-IN': ['hi-IN', 'en-IN'],
    'en-IN': ['en-IN', 'en-GB', 'en-US'],
    'bn-IN': ['bn-IN', 'bn-BD', 'hi-IN', 'en-IN'],
    'ta-IN': ['ta-IN', 'en-IN'],
    'mr-IN': ['mr-IN', 'hi-IN', 'en-IN'],
  };

  const candidates = targetLangs[lang] || ['en-IN', 'hi-IN'];
  for (const code of candidates) {
    const found = voices.find((v) =>
      v.lang.toLowerCase().startsWith(code.toLowerCase())
    );
    if (found) return found;
  }
  return voices[0];
}

export function stopSpeaking(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function speakWithWebSpeech(
  safeText: string,
  language: SupportedLanguage,
  onEnd?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(safeText);
  const voices = window.speechSynthesis.getVoices();
  const voice = pickVoiceForLanguage(voices, language);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = language === 'hinglish' ? 'en-IN' : language;
  }

  // Slightly slower, clear pacing for elderly users (55+)
  utterance.rate = 0.92;
  utterance.pitch = 1.0;

  let finished = false;
  const finishOnce = () => {
    if (!finished) {
      finished = true;
      onEnd?.();
    }
  };

  utterance.onend = finishOnce;
  utterance.onerror = finishOnce;

  window.speechSynthesis.speak(utterance);

  // Fallback timer in case browser speechSynthesis stalls without firing onend
  const approxMs = Math.min(12000, Math.max(2200, safeText.length * 75));
  window.setTimeout(finishOnce, approxMs);
}

export async function synthesizeWithGroqTts(
  text: string,
  groqApiKey: string,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await fetch('https://api.groq.com/openai/v1/audio/speech', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${groqApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: GROQ_TTS_MODEL,
      input: text,
      voice: GROQ_TTS_VOICE,
      response_format: 'wav',
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (errText.includes('model_terms_required')) {
      throw new Error('Groq Orpheus terms not accepted in Groq Console');
    }
    throw new Error(`Groq TTS HTTP ${response.status}`);
  }

  return await response.blob();
}

/**
 * 2-Tier TTS Waterfall:
 * 1. Groq Neural TTS (canopylabs/orpheus-v1-english) when groqApiKey is available & text is Latin/Hinglish
 * 2. Browser Web Speech Synthesis fallback (zero failure, supports all regional scripts)
 */
export function speakText(
  text: string,
  language: SupportedLanguage = 'hinglish',
  onEnd?: () => void,
  groqApiKey?: string,
  onEngineSelected?: (engine: 'groq-orpheus' | 'web-speech', note?: string) => void
): void {
  const safeText = enforceShortSpokenSentences(text);
  stopSpeaking();

  const effectiveKey =
    (groqApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();

  if (!effectiveKey || hasNonLatinScript(safeText) || typeof Audio === 'undefined') {
    onEngineSelected?.(
      'web-speech',
      !effectiveKey ? 'No Groq key' : 'Non-Latin regional script'
    );
    speakWithWebSpeech(safeText, language, onEnd);
    return;
  }

  const controller = new AbortController();
  activeAbort = controller;

  void synthesizeWithGroqTts(safeText, effectiveKey, controller.signal)
    .then((blob) => {
      if (controller.signal.aborted) return;
      onEngineSelected?.('groq-orpheus');
      const url = URL.createObjectURL(blob);
      activeAudioUrl = url;
      const audio = new Audio(url);
      activeAudio = audio;
      audio.playbackRate = 0.96;

      let finished = false;
      const finishOnce = () => {
        if (!finished) {
          finished = true;
          if (activeAudioUrl === url) {
            URL.revokeObjectURL(url);
            activeAudioUrl = null;
          }
          if (activeAudio === audio) {
            activeAudio = null;
          }
          onEnd?.();
        }
      };

      audio.onended = finishOnce;
      audio.onerror = () => {
        if (!finished) {
          finished = true;
          speakWithWebSpeech(safeText, language, onEnd);
        }
      };

      audio.play().catch(() => {
        if (!finished) {
          finished = true;
          speakWithWebSpeech(safeText, language, onEnd);
        }
      });
    })
    .catch((err: unknown) => {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Groq TTS error';
      console.warn('Groq TTS fallback to Web Speech:', msg);
      onEngineSelected?.('web-speech', msg);
      speakWithWebSpeech(safeText, language, onEnd);
    });
}
