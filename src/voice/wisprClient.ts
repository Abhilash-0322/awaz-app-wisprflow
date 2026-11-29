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

const GROQ_MEDICAL_PROMPT =
  'Namaste, Awaaz Health. Hinglish and Indian medical terms: BP ki goli, sugar ki goli, Paracetamol 500mg, Dolo 650, Metformin, halki khaansi, gale mein kharaash, saans phool rahi hai, chest mein heavy lag raha hai, chakkar aana, bukhaar, le li, 10 minute baad.';

const MEDICAL_RERANK_TERMS = [
  'bp',
  'sugar',
  'goli',
  'dawai',
  'khaansi',
  'khansi',
  'kharaash',
  'bukhaar',
  'saans',
  'chest',
  'chakkar',
  'paracetamol',
  'le li',
  'minute',
  'remind',
  'scan',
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

function mapLanguageToGroqIso(lang: SupportedLanguage): string | undefined {
  switch (lang) {
    case 'hi-IN':
      return 'hi';
    case 'bn-IN':
      return 'bn';
    case 'ta-IN':
      return 'ta';
    case 'mr-IN':
      return 'mr';
    case 'en-IN':
      return 'en';
    case 'hinglish':
    default:
      // Omit language so Groq Whisper auto-detects natural Hinglish code-switching
      return undefined;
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

export function pickBestWebSpeechAlternative(
  alternatives: Array<{ transcript: string; confidence: number }>
): { transcript: string; confidence: number } {
  if (alternatives.length === 0) {
    return { transcript: '', confidence: 0 };
  }
  let best = alternatives[0];
  let bestScore = -1;

  for (const alt of alternatives) {
    const lower = alt.transcript.toLowerCase();
    let domainBonus = 0;
    for (const term of MEDICAL_RERANK_TERMS) {
      if (lower.includes(term)) domainBonus += 0.12;
    }
    const baseConf = alt.confidence > 0 ? alt.confidence : 0.85;
    const score = baseConf + domainBonus;
    if (score > bestScore) {
      bestScore = score;
      best = alt;
    }
  }

  return {
    transcript: best.transcript,
    confidence: best.confidence > 0 ? best.confidence : 0.88,
  };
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

export async function transcribeWithGroqWhisper(
  audioBlob: Blob,
  language: SupportedLanguage,
  groqApiKey: string
): Promise<{ text: string; confidence: number }> {
  const form = new FormData();
  const ext = audioBlob.type.includes('wav') ? 'wav' : 'webm';
  form.append('file', audioBlob, `speech.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  form.append('prompt', GROQ_MEDICAL_PROMPT);

  const iso = mapLanguageToGroqIso(language);
  if (iso) {
    form.append('language', iso);
  }

  const response = await fetch(
    'https://api.groq.com/openai/v1/audio/transcriptions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: form,
    }
  );

  if (!response.ok) {
    throw new Error(`Groq Whisper API error (${response.status})`);
  }

  const data = (await response.json()) as {
    text?: string;
    segments?: Array<{ no_speech_prob?: number; avg_logprob?: number }>;
  };

  const text = (data.text || '').trim();
  let confidence = 0.92;
  if (data.segments && data.segments.length > 0) {
    const seg = data.segments[0];
    const noSpeech = seg.no_speech_prob ?? 0.05;
    const logProb = seg.avg_logprob ?? -0.2;
    confidence = Math.max(
      0.35,
      Math.min(0.99, (1 - noSpeech) * Math.exp(Math.max(-1.2, logProb * 0.35)))
    );
  }

  return { text, confidence };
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

function startWebSpeechOnly(
  language: SupportedLanguage,
  callbacks: {
    onInterimText?: (text: string) => void;
    onComplete: (result: VoiceCaptureResult) => void;
    onError: (message: string) => void;
  }
): LiveCaptureController {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

  if (!SpeechRec) {
    callbacks.onError(
      'Speech recognition unavailable in this browser. Please configure Wispr/Groq or use Quick Voice Demos.'
    );
    return { stop: () => {} };
  }

  const recognition = new SpeechRec();
  recognition.lang = getWebSpeechLang(language);
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;
  recognition.continuous = false;

  let stopped = false;
  let bestText = '';
  let bestConfidence = 0.88;

  const finish = () => {
    if (stopped) return;
    stopped = true;
    try {
      recognition.stop();
    } catch {
      // ignore
    }

    const correction = applyVoiceCorrection(bestText);
    const recovery = evaluateSpeechRecovery({
      transcript: correction.cleanedText,
      confidence: bestConfidence,
      noiseLevelDb: 44,
    });

    callbacks.onComplete({
      rawTranscript: bestText,
      cleanedTranscript: correction.cleanedText,
      normalizedTranscript: correction.normalizedText,
      confidence: bestConfidence,
      source: 'web-speech',
      language: correction.detectedLanguage,
      noiseLevelDb: 44,
      appliedCorrections: correction.appliedCorrections,
      recovery,
    });
  };

  recognition.onresult = (event) => {
    const lastIdx = event.results.length - 1;
    if (lastIdx >= 0) {
      const alts: Array<{ transcript: string; confidence: number }> = [];
      const resList = event.results[lastIdx];
      for (let i = 0; i < resList.length; i++) {
        alts.push(resList[i]);
      }
      const best = pickBestWebSpeechAlternative(alts);
      bestText = best.transcript;
      bestConfidence = best.confidence;
      callbacks.onInterimText?.(bestText);
    }
  };

  recognition.onerror = (ev) => {
    if (!stopped) {
      stopped = true;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        callbacks.onError('Microphone permission denied. Please allow mic access.');
      } else {
        callbacks.onError(`Speech recognition error (${ev.error}). Please tap Retry.`);
      }
    }
  };

  recognition.onend = () => {
    finish();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('Could not start browser speech recognition.');
  }

  return {
    stop: finish,
  };
}

/**
 * v2 3-Tier Voice Detection Waterfall:
 * 1. Wispr Flow REST API (when wisprApiKey is configured)
 * 2. Groq Whisper (whisper-large-v3-turbo) via MediaRecorder + 100Hz high-pass filter + VAD silence auto-stop
 * 3. Browser Web Speech API (zero-contention fallback if neither cloud STT is available or quota is reached)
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
  const hasWispr = Boolean(config.apiKey.trim());
  const effectiveGroqKey =
    config.groqApiKey.trim() ||
    ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();
  const hasGroq = Boolean(effectiveGroqKey);

  // If neither Wispr nor Groq is configured, use Web Speech API exclusively (no mic contention!)
  if (!hasWispr && !hasGroq) {
    return startWebSpeechOnly(language, callbacks);
  }

  let stopped = false;
  let audioCtx: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let processor: ScriptProcessorNode | null = null;
  let mediaRecorder: MediaRecorder | null = null;
  const mediaChunks: BlobPart[] = [];
  const pcmChunks: Float32Array[] = [];

  const vad = new AdaptiveHouseholdVad();
  let maxNoiseDb = 42;
  let hasSpoken = false;
  let lastSpeechAt = Date.now();
  let maxTimeoutId: number | null = null;
  let silenceTimerId: number | null = null;

  const cleanup = () => {
    if (maxTimeoutId !== null) window.clearTimeout(maxTimeoutId);
    if (silenceTimerId !== null) window.clearInterval(silenceTimerId);
    try {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      }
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

  const finalizeCloudRecording = async () => {
    if (stopped) return;
    stopped = true;

    // Wait briefly for MediaRecorder's final ondataavailable flush
    const blobPromise = new Promise<Blob>((resolve) => {
      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        resolve(new Blob(mediaChunks, { type: 'audio/webm' }));
        return;
      }
      mediaRecorder.onstop = () => {
        resolve(new Blob(mediaChunks, { type: mediaRecorder?.mimeType || 'audio/webm' }));
      };
      try {
        mediaRecorder.stop();
      } catch {
        resolve(new Blob(mediaChunks, { type: 'audio/webm' }));
      }
    });

    const recordedBlob = await blobPromise;
    cleanup();

    let rawTranscript = '';
    let confidence = 0.9;
    let source: VoiceCaptureResult['source'] = 'groq-whisper';
    let cloudSucceeded = false;

    // Tier 1: Wispr Flow REST
    if (hasWispr && pcmChunks.length > 0) {
      try {
        const totalLength = pcmChunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLength);
        let offset = 0;
        for (const chunk of pcmChunks) {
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
          cloudSucceeded = true;
        }
      } catch (err) {
        console.warn('Wispr Flow failed, falling back to Groq Whisper:', err);
      }
    }

    // Tier 2: Groq Whisper (whisper-large-v3-turbo)
    if (!cloudSucceeded && hasGroq && recordedBlob.size > 0) {
      try {
        callbacks.onInterimText?.('Transcribing via Groq Whisper...');
        const groqRes = await transcribeWithGroqWhisper(
          recordedBlob,
          language,
          effectiveGroqKey
        );
        if (groqRes.text) {
          rawTranscript = groqRes.text;
          confidence = groqRes.confidence;
          source = 'groq-whisper';
          cloudSucceeded = true;
        }
      } catch (err) {
        console.warn('Groq Whisper failed or quota reached, falling back to Web Speech:', err);
      }
    }

    // Tier 3: Automatic fallback to Browser Web Speech API if both cloud STT failed
    if (!cloudSucceeded) {
      callbacks.onInterimText?.('Cloud STT unavailable — switching to browser speech...');
      startWebSpeechOnly(language, callbacks);
      return;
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

  if (!navigator.mediaDevices?.getUserMedia) {
    return startWebSpeechOnly(language, callbacks);
  }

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

      // MediaRecorder captures Opus/WebM for Groq Whisper
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) mediaChunks.push(ev.data);
      };
      mediaRecorder.start(250);

      // Web Audio API with 100Hz high-pass filter (removes ceiling fan / cooker rumble)
      audioCtx = new AudioContext();
      const sourceNode = audioCtx.createMediaStreamSource(stream);
      const highPass = audioCtx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 100;

      processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (e) => {
        if (stopped) return;
        const input = e.inputBuffer.getChannelData(0);
        const metrics = vad.analyzeFrame(input);
        maxNoiseDb = Math.max(maxNoiseDb, metrics.estimatedNoiseDb);
        callbacks.onAudioLevel?.(metrics.rms, metrics.estimatedNoiseDb, metrics.isSpeech);

        if (metrics.isSpeech) {
          hasSpoken = true;
          lastSpeechAt = Date.now();
        }
        if (hasWispr && (metrics.isSpeech || pcmChunks.length > 0)) {
          pcmChunks.push(new Float32Array(input));
        }
      };

      sourceNode.connect(highPass);
      highPass.connect(processor);
      processor.connect(audioCtx.destination);

      // Auto-stop after 1.5s of silence once speech has occurred (ChatGPT-style turn detection)
      silenceTimerId = window.setInterval(() => {
        if (!stopped && hasSpoken && Date.now() - lastSpeechAt > 1500) {
          void finalizeCloudRecording();
        }
      }, 200);
    })
    .catch(() => {
      if (!stopped) {
        stopped = true;
        cleanup();
        // Fallback to Web Speech if getUserMedia fails
        startWebSpeechOnly(language, callbacks);
      }
    });

  // Safety max duration: 12 seconds
  maxTimeoutId = window.setTimeout(() => {
    void finalizeCloudRecording();
  }, 12000);

  return {
    stop: () => {
      void finalizeCloudRecording();
    },
  };
}
