import type { SupportedLanguage, VoiceCaptureResult, WisprConfig } from '../types';
import { downsampleBuffer, encodeWavBase64 } from './audioEncoder';
import { AdaptiveHouseholdVad } from './vad';
import { applyVoiceCorrection } from './voiceCorrection';
import { evaluateSpeechRecovery } from './speechRecovery';

const INDIAN_MEDICAL_DICTIONARY = [
  'Awaaz Health',
  'Paracetamol',
  'Dolo 650',
  'Metformin',
  'Amlodipine',
  'Telmisartan',
  'Atorvastatin',
  'BP ki goli',
  'sugar ki goli',
  'chakkar aana',
  'saans phool rahi hai',
  'gale mein kharaash',
  'halki khaansi',
  'bukhaar',
  'Le li',
  '10 minute baad',
];

function mapLanguageToIsoList(lang: SupportedLanguage): string[] {
  switch (lang) {
    case 'hi-IN':
      return ['hi', 'en'];
    case 'bn-IN':
      return ['bn', 'en'];
    case 'ta-IN':
      return ['ta', 'en'];
    case 'mr-IN':
      return ['mr', 'hi', 'en'];
    case 'en-IN':
      return ['en'];
    case 'hinglish':
    default:
      return ['hi', 'en'];
  }
}

export function getWebSpeechLang(lang: SupportedLanguage): string {
  switch (lang) {
    case 'hi-IN':
    case 'hinglish':
      return 'hi-IN';
    case 'bn-IN':
      return 'bn-IN';
    case 'ta-IN':
      return 'ta-IN';
    case 'mr-IN':
      return 'mr-IN';
    case 'en-IN':
    default:
      return 'en-IN';
  }
}

export async function transcribeWithWisprRest(
  samples16k: Float32Array,
  language: SupportedLanguage,
  config: WisprConfig
): Promise<{ text: string; confidence: number }> {
  const audioBase64 = encodeWavBase64(samples16k, 16000);
  const endpoint = config.endpoint || 'https://platform-api.wisprflow.ai/api/v1/dash/api';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      audio: audioBase64,
      language: mapLanguageToIsoList(language),
      context: {
        app: {
          name: 'Awaaz Health',
          type: 'healthcare',
        },
        dictionary_context: INDIAN_MEDICAL_DICTIONARY,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Wispr Flow API error (${response.status})`);
  }

  const data = (await response.json()) as {
    text?: string;
    transcript?: string;
    confidence?: number;
  };
  const text = (data.text || data.transcript || '').trim();
  return {
    text,
    confidence: typeof data.confidence === 'number' ? data.confidence : 0.92,
  };
}

export interface LiveCaptureController {
  stop: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>>;
}

/**
 * Captures microphone audio with adaptive household VAD.
 * Uses Wispr Flow REST API when an API key is configured,
 * and seamlessly falls back to browser Web Speech API + local Voice Correction.
 */
export function startVoiceCapture(
  language: SupportedLanguage,
  config: WisprConfig,
  callbacks: {
    onAudioLevel?: (level: number, noiseDb: number, isSpeech: boolean) => void;
    onInterimText?: (text: string) => void;
    onComplete: (result: VoiceCaptureResult) => void;
    onError: (message: string) => void;
  }
): LiveCaptureController {
  let stopped = false;
  let audioCtx: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let processor: ScriptProcessorNode | null = null;
  let recognition: SpeechRecognitionInstance | null = null;
  const vad = new AdaptiveHouseholdVad();
  const speechChunks: Float32Array[] = [];
  let maxNoiseDb = 42;
  let webSpeechText = '';
  let webSpeechConfidence = 0.88;
  let timeoutId: number | null = null;

  const cleanup = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    try {
      processor?.disconnect();
      audioCtx?.close();
      mediaStream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
  };

  const finalize = async () => {
    if (stopped) return;
    stopped = true;
    cleanup();

    let rawTranscript = webSpeechText;
    let confidence = webSpeechConfidence;
    let source: VoiceCaptureResult['source'] = 'web-speech';

    // If Wispr Flow API key is provided and we captured audio, call Wispr Flow
    if (config.apiKey.trim() && speechChunks.length > 0) {
      try {
        const totalLength = speechChunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLength);
        let offset = 0;
        for (const chunk of speechChunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        const sampleRate = audioCtx?.sampleRate || 48000;
        const samples16k = downsampleBuffer(merged, sampleRate, 16000);
        const wisprRes = await transcribeWithWisprRest(samples16k, language, config);
        if (wisprRes.text) {
          rawTranscript = wisprRes.text;
          confidence = wisprRes.confidence;
          source = 'wispr-rest';
        }
      } catch (err) {
        // Fall back gracefully to Web Speech transcript if Wispr network call fails
        console.warn('Wispr Flow fallback to local transcript:', err);
      }
    }

    const correction = applyVoiceCorrection(rawTranscript);
    const recovery = evaluateSpeechRecovery({
      transcript: correction.cleanedText,
      confidence,
      noiseLevelDb: maxNoiseDb,
    });

    callbacks.onComplete({
      rawTranscript,
      cleanedTranscript: correction.cleanedText,
      normalizedTranscript: correction.normalizedText,
      confidence,
      source,
      language: correction.detectedLanguage,
      noiseLevelDb: maxNoiseDb,
      appliedCorrections: correction.appliedCorrections,
      recovery,
    });
  };

  // Start Web Speech API in parallel for instant interim captions + fallback
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

  if (SpeechRec) {
    recognition = new SpeechRec();
    recognition.lang = getWebSpeechLang(language);
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const lastIdx = event.results.length - 1;
      if (lastIdx >= 0) {
        const alt = event.results[lastIdx][0];
        webSpeechText = alt.transcript;
        if (typeof alt.confidence === 'number' && alt.confidence > 0) {
          webSpeechConfidence = alt.confidence;
        }
        callbacks.onInterimText?.(webSpeechText);
      }
    };

    recognition.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        if (!stopped) {
          stopped = true;
          cleanup();
          callbacks.onError('Microphone permission denied. Please allow mic access or use a quick voice scenario.');
        }
      }
    };

    recognition.onend = () => {
      if (!stopped && !config.apiKey.trim()) {
        void finalize();
      }
    };

    try {
      recognition.start();
    } catch {
      // ignore if already started
    }
  }

  // Start Web Audio API stream for VAD noise filtering + Wispr 16kHz WAV recording
  if (navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((stream) => {
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStream = stream;
        audioCtx = new AudioContext();
        const sourceNode = audioCtx.createMediaStreamSource(stream);
        processor = audioCtx.createScriptProcessor(4096, 1, 1);

        processor.onaudioprocess = (e) => {
          if (stopped) return;
          const input = e.inputBuffer.getChannelData(0);
          const metrics = vad.analyzeFrame(input);
          maxNoiseDb = Math.max(maxNoiseDb, metrics.estimatedNoiseDb);
          callbacks.onAudioLevel?.(metrics.rms, metrics.estimatedNoiseDb, metrics.isSpeech);

          if (metrics.isSpeech || speechChunks.length > 0) {
            speechChunks.push(new Float32Array(input));
          }
        };

        sourceNode.connect(processor);
        processor.connect(audioCtx.destination);
      })
      .catch(() => {
        if (!SpeechRec && !stopped) {
          stopped = true;
          cleanup();
          callbacks.onError('Microphone unavailable in this browser. Try the quick voice scenarios below.');
        }
      });
  } else if (!SpeechRec) {
    stopped = true;
    callbacks.onError('Speech recognition not supported in this browser. Use the quick voice scenarios below.');
  }

  // Safety auto-stop after 8 seconds
  timeoutId = window.setTimeout(() => {
    void finalize();
  }, 8000);

  return {
    stop: () => {
      void finalize();
    },
  };
}
