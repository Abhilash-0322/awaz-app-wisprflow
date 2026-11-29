import type { SupportedLanguage } from '../types';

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
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakText(
  text: string,
  language: SupportedLanguage = 'hinglish',
  onEnd?: () => void
): void {
  const safeText = enforceShortSpokenSentences(text);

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
