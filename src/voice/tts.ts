import type { SupportedLanguage } from '../types';

export const GEMINI_LIVE_MODEL = 'models/gemini-3.8-live';
export const GEMINI_LIVE_VOICE = 'Zephyr';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const GEMINI_TTS_VOICE = 'Kira';
export const GROQ_TTS_MODEL = 'canopylabs/orpheus-v1-english';
export const GROQ_TTS_VOICE = 'autumn';

export type TtsEngineType =
  | 'gemini-live-tts'
  | 'gemini-tts'
  | 'groq-orpheus'
  | 'web-speech';

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAbort: AbortController | null = null;
let activeSocket: WebSocket | null = null;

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
    'en-IN': ['en-IN', 'en-GB', 'en-US'],
    hinglish: ['hi-IN', 'en-IN', 'en-GB', 'en-US'],
    'hi-IN': ['hi-IN', 'en-IN'],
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
  if (activeSocket) {
    try {
      activeSocket.close();
    } catch {
      // ignore
    }
    activeSocket = null;
  }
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

  const approxMs = Math.min(12000, Math.max(2200, safeText.length * 75));
  window.setTimeout(finishOnce, approxMs);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToUint8Array(base64);
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType || 'audio/wav' });
}

function pcmChunksToWavBlob(
  chunks: Uint8Array[],
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Blob {
  const dataLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLength, true);

  const wavBytes = new Uint8Array(44 + dataLength);
  wavBytes.set(new Uint8Array(header), 0);
  let offset = 44;
  for (const chunk of chunks) {
    wavBytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
}

export function synthesizeWithGeminiLiveTts(
  text: string,
  geminiApiKey: string,
  signal?: AbortSignal
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof WebSocket === 'undefined') {
      reject(new Error('WebSocket unavailable'));
      return;
    }

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
      geminiApiKey.trim()
    )}`;

    const ws = new WebSocket(wsUrl);
    activeSocket = ws;
    const pcmChunks: Uint8Array[] = [];
    let sampleRate = 24000;
    let settled = false;

    const cleanup = () => {
      if (activeSocket === ws) activeSocket = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    };

    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Gemini Live TTS timeout'));
      }
    }, 14000);

    signal?.addEventListener('abort', () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      }
    });

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: GEMINI_LIVE_MODEL,
            systemInstruction: {
              parts: [
                {
                  text: 'You are a calm, warm healthcare text-to-speech reader. Speak ONLY the exact text provided by the user verbatim. Do not add greetings, extra words, or commentary.',
                },
              ],
            },
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: GEMINI_LIVE_VOICE,
                  },
                },
              },
            },
          },
        })
      );
    };

    ws.onmessage = async (event) => {
      try {
        const raw =
          typeof event.data === 'string'
            ? event.data
            : event.data instanceof Blob
              ? await event.data.text()
              : '';
        if (!raw) return;
        const msg = JSON.parse(raw) as {
          setupComplete?: Record<string, unknown>;
          serverContent?: {
            turnComplete?: boolean;
            modelTurn?: {
              parts?: Array<{
                inlineData?: { data?: string; mimeType?: string };
              }>;
            };
          };
        };

        if (msg.setupComplete) {
          ws.send(
            JSON.stringify({
              clientContent: {
                turns: [{ role: 'user', parts: [{ text }] }],
                turnComplete: true,
              },
            })
          );
          return;
        }

        const parts = msg.serverContent?.modelTurn?.parts || [];
        for (const p of parts) {
          if (p.inlineData?.data) {
            const rateMatch = p.inlineData.mimeType?.match(/rate=(\d+)/);
            if (rateMatch) {
              sampleRate = parseInt(rateMatch[1], 10);
            }
            pcmChunks.push(base64ToUint8Array(p.inlineData.data));
          }
        }

        if (msg.serverContent?.turnComplete && !settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          cleanup();
          if (pcmChunks.length === 0) {
            reject(new Error('Gemini Live TTS returned no audio'));
          } else {
            resolve(pcmChunksToWavBlob(pcmChunks, sampleRate));
          }
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          cleanup();
          reject(err);
        }
      }
    };

    ws.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        cleanup();
        reject(new Error('Gemini Live WebSocket error'));
      }
    };

    ws.onclose = (ev) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        if (pcmChunks.length > 0) {
          resolve(pcmChunksToWavBlob(pcmChunks, sampleRate));
        } else {
          reject(new Error(ev.reason || `Gemini Live closed (${ev.code})`));
        }
      }
    };
  });
}

export async function synthesizeWithGeminiTts(
  text: string,
  geminiApiKey: string,
  signal?: AbortSignal
): Promise<Blob> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent?key=${encodeURIComponent(
    geminiApiKey.trim()
  )}`;

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style:
                  'Warm, calm, reassuring healthcare companion voice with clear, gentle pacing.',
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.9,
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: GEMINI_TTS_VOICE,
            },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini TTS HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  };

  const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error('Gemini TTS returned no audio data');
  }

  return base64ToBlob(inline.data, inline.mimeType || 'audio/wav');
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

function playAudioBlob(
  blob: Blob,
  safeText: string,
  language: SupportedLanguage,
  onEnd?: () => void
): void {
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
}

/**
 * 4-Tier TTS Waterfall:
 * 1. Gemini Live TTS (models/gemini-3.8-live, voice Zephyr) — high-quota streaming WebSocket
 * 2. Gemini Flash Lite TTS (gemini-3.8-flash-lite-tts, voice Kira) — REST fallback
 * 3. Groq Neural TTS (canopylabs/orpheus-v1-english, voice autumn) — Latin text fallback
 * 4. Browser Web Speech Synthesis — guaranteed offline fallback
 */
export function speakText(
  text: string,
  language: SupportedLanguage = 'en-IN',
  onEnd?: () => void,
  groqApiKey?: string,
  onEngineSelected?: (engine: TtsEngineType, note?: string) => void,
  geminiApiKey?: string
): void {
  const safeText = enforceShortSpokenSentences(text);
  stopSpeaking();

  const effectiveGeminiKey =
    (geminiApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '').trim();
  const effectiveGroqKey =
    (groqApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();

  if (typeof Audio === 'undefined') {
    onEngineSelected?.('web-speech', 'Audio API unavailable');
    speakWithWebSpeech(safeText, language, onEnd);
    return;
  }

  const controller = new AbortController();
  activeAbort = controller;

  const tryTier3Or4 = (prevReason?: string) => {
    if (controller.signal.aborted) return;

    if (effectiveGroqKey && !hasNonLatinScript(safeText)) {
      void synthesizeWithGroqTts(safeText, effectiveGroqKey, controller.signal)
        .then((blob) => {
          if (controller.signal.aborted) return;
          onEngineSelected?.('groq-orpheus', prevReason);
          playAudioBlob(blob, safeText, language, onEnd);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          const msg = err instanceof Error ? err.message : 'Groq TTS error';
          console.warn('Groq TTS fallback to Web Speech:', msg);
          onEngineSelected?.('web-speech', msg);
          speakWithWebSpeech(safeText, language, onEnd);
        });
      return;
    }

    onEngineSelected?.('web-speech', prevReason || 'No cloud TTS key');
    speakWithWebSpeech(safeText, language, onEnd);
  };

  if (effectiveGeminiKey) {
    void synthesizeWithGeminiLiveTts(safeText, effectiveGeminiKey, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        onEngineSelected?.('gemini-live-tts');
        playAudioBlob(blob, safeText, language, onEnd);
      })
      .catch((liveErr: unknown) => {
        if (controller.signal.aborted) return;
        const liveMsg =
          liveErr instanceof Error ? liveErr.message : 'Gemini Live error';
        console.warn('Gemini Live TTS fallback to Flash Lite TTS:', liveMsg);

        void synthesizeWithGeminiTts(safeText, effectiveGeminiKey, controller.signal)
          .then((blob) => {
            if (controller.signal.aborted) return;
            onEngineSelected?.('gemini-tts', liveMsg);
            playAudioBlob(blob, safeText, language, onEnd);
          })
          .catch((restErr: unknown) => {
            if (controller.signal.aborted) return;
            const restMsg =
              restErr instanceof Error ? restErr.message : 'Gemini TTS error';
            console.warn('Gemini REST TTS fallback to Groq/Web Speech:', restMsg);
            tryTier3Or4(restMsg);
          });
      });
    return;
  }

  tryTier3Or4('No Gemini key');
}
