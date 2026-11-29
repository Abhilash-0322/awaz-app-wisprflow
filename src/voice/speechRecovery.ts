import type { SpeechRecoveryPrompt } from '../types';

export interface RecoveryCheckInput {
  transcript: string;
  confidence: number;
  noiseLevelDb: number;
}

/**
 * Evaluates transcription confidence and household noise level.
 * Never guesses medical details when speech is unclear or partially missed.
 */
export function evaluateSpeechRecovery({
  transcript,
  confidence,
  noiseLevelDb,
}: RecoveryCheckInput): SpeechRecoveryPrompt | undefined {
  const trimmed = transcript.trim();
  const lower = trimmed.toLowerCase();

  // Empty or near-empty capture
  if (!trimmed || trimmed.length < 3) {
    return {
      needed: true,
      reason: 'background_noise',
      readbackPrompt:
        'Aapki awaaz saaf nahi aayi. Background noise zyada tha—please tap Retry and speak again.',
      options: [
        { label: 'Retry', value: '__RETRY__' },
        { label: 'Scan Medicine', value: 'Scan my medicine' },
      ],
      partialTranscript: trimmed,
    };
  }

  // Ambiguous symptom pairs (e.g., partial audio like "ache" or "dard")
  if (
    confidence < 0.72 &&
    (/\b(ache|dard|pain|goli)\b/i.test(lower) &&
      !/\b(headache|stomach|chest|pet|sir|seene|bp|sugar)\b/i.test(lower))
  ) {
    return {
      needed: true,
      reason: 'ambiguous_symptom',
      readbackPrompt:
        'Aapki awaaz saaf nahi aayi—did you say headache or stomach ache?',
      options: [
        { label: 'Headache (Sir dard)', value: 'Mujhe sir dard hai' },
        { label: 'Stomach Ache (Pet dard)', value: 'Mujhe pet dard hai' },
        { label: 'Retry', value: '__RETRY__' },
      ],
      partialTranscript: trimmed,
    };
  }

  // Low confidence or very noisy household background (>72 dB)
  if (confidence < 0.65 || noiseLevelDb > 74) {
    return {
      needed: true,
      reason: confidence < 0.65 ? 'low_confidence' : 'background_noise',
      readbackPrompt: `Aapki awaaz thodi kat rahi thi. Kya aapne kaha: "${trimmed}"?`,
      options: [
        { label: 'Yes (Haan)', value: `__CONFIRM__:${trimmed}` },
        { label: 'No (Nahi)', value: '__RETRY__' },
        { label: 'Retry', value: '__RETRY__' },
      ],
      partialTranscript: trimmed,
    };
  }

  return undefined;
}
