import type { SupportedLanguage, VoiceCorrectionResult } from '../types';

const FILLER_PATTERNS: RegExp[] = [
  /\b(um+|uh+|er+|ah+|hmm+|arre+|acha+|toh|matlab|basically|actually|woh kya bolte|haanji|haan toh)\b/gi,
  /\.{2,}/g,
  /\s{2,}/g,
];

interface PhraseNormalization {
  pattern: RegExp;
  canonical: string;
  label: string;
}

const HEALTH_PHRASE_NORMALIZATIONS: PhraseNormalization[] = [
  {
    pattern: /\b(sugar ki goli|sugar tablet|diabetes ki dawai|madhumeh ki goli|sugar medicine)\b/gi,
    canonical: 'diabetes tablet (sugar medicine)',
    label: 'sugar ki goli -> diabetes tablet',
  },
  {
    pattern: /\b(bp ki goli|bp tablet|blood pressure ki dawai|pressure ki goli)\b/gi,
    canonical: 'blood pressure tablet',
    label: 'BP ki goli -> blood pressure tablet',
  },
  {
    pattern: /\b(chakkar aana|chakkar aa rahe|sir ghoom raha|matha ghurche|thalai suthudhu|chokkar yetoy)\b/gi,
    canonical: 'dizziness',
    label: 'chakkar aana -> dizziness',
  },
  {
    pattern: /\b(saans phool rahi|saans phoolna|dum phool raha|shash koshto|moochu muttudhu|dam lagtoy)\b/gi,
    canonical: 'breathlessness',
    label: 'saans phool rahi -> breathlessness',
  },
  {
    pattern: /\b(chest mein heavy|seene mein bhaari|seene mein dard|chhati te byatha|nenju vali|chhatit dukhne)\b/gi,
    canonical: 'chest heaviness and pain',
    label: 'chest heaviness -> chest pain/heaviness',
  },
  {
    pattern: /\b(gale mein kharaash|gala kharab|gala dukhna|thondai vali)\b/gi,
    canonical: 'sore throat',
    label: 'gale mein kharaash -> sore throat',
  },
  {
    pattern: /\b(halki khaansi|khaansi|khansi|kaash|irumal|khokla)\b/gi,
    canonical: 'cough',
    label: 'khaansi -> cough',
  },
  {
    pattern: /\b(bukhaar|bukhar|tez bukhaar|jor|kaichal|taap)\b/gi,
    canonical: 'fever',
    label: 'bukhaar -> fever',
  },
  {
    pattern: /\b(pet dard|pet mein dard|pet kharab|pet byatha|vayiru vali|pot dukhne)\b/gi,
    canonical: 'stomach ache',
    label: 'pet dard -> stomach ache',
  },
  {
    pattern: /\b(sir dard|sar dard|matha byatha|thalai vali|doke dukhi)\b/gi,
    canonical: 'headache',
    label: 'sir dard -> headache',
  },
  {
    pattern: /\b(le li|kha li|dawai le li|kheye niyechi|saapten|ghetli)\b/gi,
    canonical: 'medicine taken',
    label: 'le li -> medicine taken',
  },
];

/**
 * Resolves mid-sentence self-corrections common in natural spoken Indian speech:
 * e.g. "Subah... nahi shaam 8 baje BP ki goli" -> "shaam 8 baje BP ki goli"
 *      "headache, sorry stomach ache" -> "stomach ache"
 */
function resolveSelfCorrections(
  input: string,
  appliedCorrections: string[]
): string {
  let text = input;

  // Pattern 1: "<discarded>... nahi <replacement>" or "<discarded>, nahi <replacement>"
  const hindiCorrectionRegex =
    /(?:^|\b)(subah|shaam|raat|dopahar|morning|evening|night|headache|stomach ache|pet dard|sir dard|\d{1,2})\s*(?:\.{2,}|,|-)?\s*(?:nahi|nahin|sorry|actually|mera matlab)\s+([^.!?]+)/i;

  const match = text.match(hindiCorrectionRegex);
  if (match) {
    const before = match[1];
    const after = match[2].trim();
    text = text.replace(match[0], after);
    appliedCorrections.push(`Self-correction: "${before}" -> "${after.split(' ').slice(0, 4).join(' ')}"`);
  }

  return text;
}

/**
 * Extracts 24h time & friendly label from Hinglish/English time expressions.
 */
export function extractTimeFromSpeech(text: string): {
  time24?: string;
  timeLabel?: string;
} {
  const lower = text.toLowerCase();

  // Check explicit AM/PM
  const ampmMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampmMatch) {
    let hour = parseInt(ampmMatch[1], 10);
    const min = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
    const meridiem = ampmMatch[3].toUpperCase();
    if (meridiem === 'PM' && hour < 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
    const time24 = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    const displayHour = hour % 12 === 0 ? 12 : hour % 12;
    const timeLabel = `${displayHour}:${String(min).padStart(2, '0')} ${meridiem}`;
    return { time24, timeLabel };
  }

  // Check Hindi/Hinglish time cues: "subah 8 baje", "shaam 8 baje", "raat 9 baje"
  const bajeMatch = lower.match(
    /\b(?:(subah|morning|dopahar|afternoon|shaam|evening|raat|night)\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:baje|o'clock)?\b/i
  );
  if (bajeMatch && (bajeMatch[1] || lower.includes('baje'))) {
    const period = bajeMatch[1] || '';
    let hour = parseInt(bajeMatch[2], 10);
    const min = bajeMatch[3] ? parseInt(bajeMatch[3], 10) : 0;
    if (hour >= 1 && hour <= 12) {
      const isPm =
        /shaam|evening|raat|night|dopahar|afternoon/i.test(period) ||
        (!period && hour >= 1 && hour <= 6);
      const meridiem = isPm ? 'PM' : 'AM';
      if (isPm && hour < 12) hour += 12;
      if (!isPm && hour === 12) hour = 0;
      const time24 = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      const displayHour = hour % 12 === 0 ? 12 : hour % 12;
      const timeLabel = `${displayHour}:${String(min).padStart(2, '0')} ${meridiem}`;
      return { time24, timeLabel };
    }
  }

  return {};
}

export function detectLanguageMix(text: string): SupportedLanguage {
  if (/[\u0980-\u09FF]/.test(text) || /\b(kheye|matha|shash|chhati|byatha)\b/i.test(text)) {
    return 'bn-IN';
  }
  if (/[\u0B80-\u0BFF]/.test(text) || /\b(saapten|thalai|moochu|kaichal|vali)\b/i.test(text)) {
    return 'ta-IN';
  }
  if (/\b(ghetli|chhatit|dukhne|doke|tap)\b/i.test(text)) {
    return 'mr-IN';
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi-IN';
  }
  if (
    /\b(hai|mein|se|ki|ka|goli|dawai|nahi|subah|shaam|khaansi|bukhaar|saans|aap|le li|baad|kal|din)\b/i.test(
      text
    )
  ) {
    return 'hinglish';
  }
  return 'en-IN';
}

export function applyVoiceCorrection(rawText: string): VoiceCorrectionResult {
  const appliedCorrections: string[] = [];
  let cleaned = rawText.trim();

  // 1. Resolve mid-sentence self-corrections
  cleaned = resolveSelfCorrections(cleaned, appliedCorrections);

  // 2. Strip filler words and pauses
  for (const pattern of FILLER_PATTERNS) {
    const next = cleaned.replace(pattern, ' ');
    if (next !== cleaned) {
      cleaned = next;
    }
  }
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  if (cleaned !== rawText.trim() && appliedCorrections.length === 0) {
    appliedCorrections.push('Stripped filler words & pauses');
  }

  // 3. Normalize Hinglish & regional health phrases
  let normalized = cleaned;
  for (const item of HEALTH_PHRASE_NORMALIZATIONS) {
    if (item.pattern.test(normalized)) {
      normalized = normalized.replace(item.pattern, item.canonical);
      appliedCorrections.push(item.label);
    }
  }

  const { time24, timeLabel } = extractTimeFromSpeech(cleaned);
  if (timeLabel) {
    appliedCorrections.push(`Resolved time -> ${timeLabel}`);
  }

  const detectedLanguage = detectLanguageMix(rawText);

  return {
    rawText,
    cleanedText: cleaned,
    normalizedText: normalized,
    detectedLanguage,
    appliedCorrections,
    extractedTime: time24,
    extractedTimeLabel: timeLabel,
  };
}
