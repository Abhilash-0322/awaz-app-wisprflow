import { createWorker } from 'tesseract.js';
import type { MedicineScanResult } from '../types';
import { enforceShortSpokenSentences } from '../voice/tts';
import { reportApiFailure } from '../utils/serverLog';

export const GEMINI_LIVE_VISION_MODEL = 'models/gemini-3.8-live';

interface KnownMedicineInfo {
  keywords: RegExp;
  name: string;
  strength: string;
  purpose: string;
  dosageInstruction: string;
  suggestedTime: string;
}

const KNOWN_INDIAN_MEDICINES: KnownMedicineInfo[] = [
  {
    keywords: /\b(paracetamol|dolo|calpol|crocin|pcm)\b/i,
    name: 'Paracetamol 500mg',
    strength: '500mg',
    purpose: 'fever and body pain',
    dosageInstruction: 'Your prescription shows one tablet after food.',
    suggestedTime: '09:00',
  },
  {
    keywords: /\b(metformin|glycomet|glucophage)\b/i,
    name: 'Metformin 500mg',
    strength: '500mg',
    purpose: 'blood sugar control',
    dosageInstruction: 'Usually taken with or after meals as prescribed by your doctor.',
    suggestedTime: '08:30',
  },
  {
    keywords: /\b(amlodipine|amlong|stamlo|telmisartan|telma)\b/i,
    name: 'Amlodipine 5mg',
    strength: '5mg',
    purpose: 'blood pressure control',
    dosageInstruction: 'Usually taken once daily in the morning as prescribed.',
    suggestedTime: '08:00',
  },
  {
    keywords: /\b(atorvastatin|atorva|tonact)\b/i,
    name: 'Atorvastatin 10mg',
    strength: '10mg',
    purpose: 'cholesterol management',
    dosageInstruction: 'Usually taken once at night as prescribed by your doctor.',
    suggestedTime: '21:00',
  },
  {
    keywords: /\b(pantoprazole|pan\s*40|pan-d|omeprazole)\b/i,
    name: 'Pantoprazole 40mg',
    strength: '40mg',
    purpose: 'acidity and stomach protection',
    dosageInstruction: 'Usually taken before breakfast on an empty stomach.',
    suggestedTime: '07:30',
  },
];

export function parseMedicineFromOcrText(
  rawText: string,
  confidence: number
): MedicineScanResult {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();

  // Safety Guardrail: If blurry or illegible, NEVER fabricate dosage
  if (confidence < 45 || cleaned.length < 5) {
    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: 'Unclear Handwriting / Label',
      purpose: 'Could not verify safely',
      dosageInstruction: 'Please confirm with your pharmacist or doctor.',
      rawOcrText: cleaned,
      confidence,
      spokenSummary:
        'The handwriting is unclear. Please confirm with your pharmacist or doctor.',
    };
  }

  for (const med of KNOWN_INDIAN_MEDICINES) {
    if (med.keywords.test(cleaned)) {
      return {
        id: `scan-${Date.now()}`,
        timestamp: Date.now(),
        legible: true,
        medicineName: med.name,
        strength: med.strength,
        purpose: med.purpose,
        dosageInstruction: med.dosageInstruction,
        rawOcrText: cleaned,
        confidence,
        spokenSummary: `This is ${med.name} for ${med.purpose}. ${med.dosageInstruction}`,
        suggestedTime: med.suggestedTime,
      };
    }
  }

  return {
    id: `scan-${Date.now()}`,
    timestamp: Date.now(),
    legible: false,
    medicineName: 'Unrecognized Medicine Label',
    purpose: 'Requires pharmacist verification',
    dosageInstruction: 'Please confirm with your pharmacist or doctor.',
    rawOcrText: cleaned,
    confidence,
    spokenSummary:
      'The handwriting is unclear. Please confirm with your pharmacist or doctor.',
  };
}

async function imageSourceToInlineData(
  imageSource: string | HTMLCanvasElement | File
): Promise<{ mimeType: string; data: string }> {
  let dataUrl = '';
  if (typeof imageSource === 'string') {
    dataUrl = imageSource;
  } else if (
    typeof HTMLCanvasElement !== 'undefined' &&
    imageSource instanceof HTMLCanvasElement
  ) {
    dataUrl = imageSource.toDataURL('image/jpeg', 0.85);
  } else {
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(imageSource as File);
    });
  }

  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  return { mimeType: match[1], data: match[2] };
}

function parseGeminiLiveTranscript(transcript: string): MedicineScanResult {
  const clean = transcript.replace(/\s+/g, ' ').trim();

  // Case 1: Image is clear, but NOT a medicine strip or prescription
  const notMedMatch = clean.match(/NOT_MEDICINE:\s*([^|\n]+)/i);
  if (notMedMatch) {
    const seenObject = notMedMatch[1].trim();
    const spoken = enforceShortSpokenSentences(
      `I can see ${seenObject}, not a medicine or prescription. I can only read and explain medicines. Please show a medicine strip or prescription.`
    );
    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: 'Not a Medicine or Prescription',
      purpose: `Detected: ${seenObject}`,
      dosageInstruction:
        'I can only read and share guidance about medicines or prescriptions. Please point the camera at a medicine strip.',
      rawOcrText: clean,
      confidence: 90,
      spokenSummary: spoken,
      ocrSource: 'gemini-live-vision',
    };
  }

  // Case 2: Medicine container/strip/pouch/box seen with partial spelling or guess
  const partialMatch = clean.match(/PARTIAL_MEDICINE:\s*([^|\n]+)/i);
  if (partialMatch) {
    const seenObject = partialMatch[1].trim();
    const partialText = clean.match(/PARTIAL_TEXT:\s*([^|\n]+)/i)?.[1]?.trim();
    const possible = clean.match(/POSSIBLE_MATCH:\s*([^|\n]+)/i)?.[1]?.trim();

    const textPart = partialText ? ` and I can read "${partialText}"` : '';
    const guessPart = possible ? ` It looks like it might be ${possible}.` : '';
    const spoken = enforceShortSpokenSentences(
      `I can see ${seenObject}${textPart}.${guessPart} Please confirm the exact name and dosage with your pharmacist or doctor.`
    );

    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: possible
        ? `Possible: ${possible}`
        : `Seen: ${seenObject}`,
      purpose: partialText
        ? `Visible text: "${partialText}"`
        : `Detected ${seenObject} (partial label)`,
      dosageInstruction:
        'Full label is not clear enough to confirm dosage. Please check with your pharmacist or doctor.',
      rawOcrText: clean,
      confidence: 60,
      spokenSummary: spoken,
      ocrSource: 'gemini-live-vision',
    };
  }

  // Case 3: Medicine strip/bottle/pouch/box seen, but no text readable
  const noTextMatch = clean.match(/NO_TEXT_MEDICINE:\s*([^|\n]+)/i);
  if (noTextMatch) {
    const seenObject = noTextMatch[1].trim();
    const spoken = enforceShortSpokenSentences(
      `I can see ${seenObject}, but I cannot read the medicine name or details on it. Please hold it closer in good light or confirm with your pharmacist.`
    );
    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: `Medicine Seen (${seenObject})`,
      purpose: 'Label text not readable',
      dosageInstruction:
        'Could not read the name or dosage. Please hold it steady in brighter light or ask your pharmacist.',
      rawOcrText: clean,
      confidence: 45,
      spokenSummary: spoken,
      ocrSource: 'gemini-live-vision',
    };
  }

  // Case 4: Generic unclear fallback
  if (!clean || /\b(unclear|illegible|blurry|cannot read|can't read)\b/i.test(clean)) {
    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: 'Unclear Handwriting / Label',
      purpose: 'Could not verify safely',
      dosageInstruction: 'Please confirm with your pharmacist or doctor.',
      rawOcrText: clean,
      confidence: 35,
      spokenSummary:
        'The handwriting is unclear. Please confirm with your pharmacist or doctor.',
      ocrSource: 'gemini-live-vision',
    };
  }

  // Case 5: Fully readable medicine or prescription
  const medMatch = clean.match(/MEDICINE:\s*([^|.\n]+)/i);
  const purposeMatch = clean.match(/PURPOSE:\s*([^|.\n]+)/i);
  const dosageMatch = clean.match(/DOSAGE:\s*([^|\n]+)/i);
  const timeMatch = clean.match(/TIME:\s*(\d{2}:\d{2})/i);

  const medicineName = medMatch?.[1]?.trim() || 'Scanned Medicine';
  const purpose = purposeMatch?.[1]?.trim() || 'general relief';
  const dosageInstruction =
    dosageMatch?.[1]?.trim() ||
    'Please confirm dosage with your doctor or pharmacist.';

  const spokenSummary =
    medMatch && purposeMatch
      ? enforceShortSpokenSentences(
          `This is ${medicineName} for ${purpose}. ${dosageInstruction}`
        )
      : enforceShortSpokenSentences(clean);

  return {
    id: `scan-${Date.now()}`,
    timestamp: Date.now(),
    legible: true,
    medicineName,
    purpose,
    dosageInstruction,
    rawOcrText: clean,
    confidence: 95,
    spokenSummary,
    suggestedTime: timeMatch?.[1] || '09:00',
    ocrSource: 'gemini-live-vision',
  };
}

function runGeminiLiveVision(
  inlineData: { mimeType: string; data: string },
  geminiApiKey: string
): Promise<MedicineScanResult> {
  return new Promise((resolve, reject) => {
    if (typeof WebSocket === 'undefined') {
      reject(new Error('WebSocket unavailable'));
      return;
    }

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
      geminiApiKey.trim()
    )}`;

    const ws = new WebSocket(wsUrl);
    let transcript = '';
    let settled = false;

    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Gemini Live Vision timeout'));
      }
    }, 16000);

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: GEMINI_LIVE_VISION_MODEL,
            systemInstruction: {
              parts: [
                {
                  text: `You are a helpful medicine strip, bottle, pouch, and prescription reader for elderly Indian patients. Always describe what object you actually see!
Choose ONE of these exact response formats:

1. If the photo is NOT a medicine item or prescription (e.g., a cup, book, face, phone):
NOT_MEDICINE: <what you see in 2-5 words>

2. If it IS a medicine item (strip, box, pouch, fungal powder bottle, ointment tube, syrup, prescription), AND you can read the full medicine name clearly:
MEDICINE: <name and strength> | PURPOSE: <simple layman use> | DOSAGE: <visible dosage or 'Confirm with your doctor'> | TIME: <HH:mm>

3. If it IS a medicine item, and you can read ONLY PART of the text / half-spelling or recognize the packaging/brand:
PARTIAL_MEDICINE: <what medicine object you see, e.g. 'a green fungal powder bottle'> | PARTIAL_TEXT: <exact half-letters/words visible> | POSSIBLE_MATCH: <what medicine or category you think it might be>

4. If it IS a medicine item (strip, box, pouch, bottle), but NO text is readable at all:
NO_TEXT_MEDICINE: <what medicine object you see, e.g. 'a silver tablet strip' or 'a medicine pouch'>`,
                },
              ],
            },
            generationConfig: {
              responseModalities: ['AUDIO'],
            },
            outputAudioTranscription: {},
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
            outputTranscription?: { text?: string };
          };
        };

        if (msg.setupComplete) {
          ws.send(
            JSON.stringify({
              clientContent: {
                turns: [
                  {
                    role: 'user',
                    parts: [
                      { text: 'Describe what you see and read any medicine text or partial spelling.' },
                      { inlineData },
                    ],
                  },
                ],
                turnComplete: true,
              },
            })
          );
          return;
        }

        if (msg.serverContent?.outputTranscription?.text) {
          transcript += msg.serverContent.outputTranscription.text;
        }

        if (msg.serverContent?.turnComplete && !settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          try {
            ws.close();
          } catch {
            // ignore
          }
          resolve(parseGeminiLiveTranscript(transcript));
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          reject(err);
        }
      }
    };

    ws.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        reject(new Error('Gemini Live Vision WebSocket error'));
      }
    };

    ws.onclose = (ev) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        if (transcript.trim()) {
          resolve(parseGeminiLiveTranscript(transcript));
        } else {
          reject(new Error(ev.reason || `Gemini Live Vision closed (${ev.code})`));
        }
      }
    };
  });
}

/**
 * 2-Tier Medicine & Prescription Reader:
 * 1. Gemini 3.8 Live Vision (models/gemini-3.8-live) over WebSocket
 * 2. Local Tesseract.js OCR fallback (only if Gemini Live fails/unavailable),
 *    confronting the user clearly if unreadable or service is unavailable.
 */
export async function runMedicineOcr(
  imageSource: string | HTMLCanvasElement | File,
  geminiApiKey?: string
): Promise<MedicineScanResult> {
  const effectiveGeminiKey =
    (geminiApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '').trim();

  let geminiFailed = false;

  if (effectiveGeminiKey) {
    try {
      const inlineData = await imageSourceToInlineData(imageSource);
      return await runGeminiLiveVision(inlineData, effectiveGeminiKey);
    } catch (err) {
      geminiFailed = true;
      reportApiFailure('Gemini Live Vision', err);
    }
  }

  // Tier 2: Local Tesseract.js OCR fallback
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imageSource);
    const parsed = parseMedicineFromOcrText(
      result.data.text || '',
      result.data.confidence || 0
    );

    if (!parsed.legible && geminiFailed) {
      return {
        ...parsed,
        medicineName: 'Image Reading Service Unavailable',
        purpose: 'Could not read label clearly',
        spokenSummary:
          'The image reading service is unavailable right now and the label could not be read clearly. Please confirm with your pharmacist or doctor.',
        ocrSource: 'tesseract-fallback',
      };
    }

    return {
      ...parsed,
      ocrSource: 'tesseract-fallback',
    };
  } finally {
    await worker.terminate();
  }
}

export function getPresetMedicineScan(preset: 'paracetamol' | 'blurry'): MedicineScanResult {
  if (preset === 'blurry') {
    return {
      ...parseMedicineFromOcrText('x7# ...', 22),
      ocrSource: 'preset-demo',
    };
  }
  return {
    ...parseMedicineFromOcrText(
      'PARACETAMOL TABLETS IP 500mg - 1 Tab After Food - Fever & Body Pain',
      94
    ),
    ocrSource: 'preset-demo',
  };
}
