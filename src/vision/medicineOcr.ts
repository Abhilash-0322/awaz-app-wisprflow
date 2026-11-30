import { createWorker } from 'tesseract.js';
import type { MedicineScanResult } from '../types';
import { enforceShortSpokenSentences } from '../voice/tts';
import { reportApiFailure } from '../utils/serverLog';

export const GROQ_OCR_REASONING_MODEL = 'openai/gpt-oss-120b';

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

async function interpretOcrWithGroqLlm(
  rawText: string,
  confidence: number,
  groqApiKey: string
): Promise<MedicineScanResult | null> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${groqApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: GROQ_OCR_REASONING_MODEL,
      temperature: 0.1,
      max_tokens: 700,
      messages: [
        {
          role: 'user',
          content: `You are a medical label & prescription assistant for elderly Indian patients.
Raw OCR text extracted from a medicine strip or prescription (OCR confidence: ${Math.round(confidence)}%):
"""
${rawText}
"""
SAFETY RULES:
- Fix obvious OCR character typos (like "5OOmg" -> "500mg"), ONLY if the medicine name is genuinely recognizable.
- If the OCR text is garbled, unreadable, or lacks a clear medicine name, set "legible": false and NEVER invent dosage.
- Explain purpose in simple layman terms.

Respond ONLY with JSON:
{
  "legible": boolean,
  "medicineName": "string",
  "purpose": "simple purpose",
  "dosageInstruction": "printed/prescribed instruction or 'Please confirm dosage with your doctor or pharmacist.'",
  "suggestedTime": "HH:mm"
}`,
        },
      ],
    }),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  const jsonMatch = content?.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  const parsed = JSON.parse(jsonMatch[0]) as {
    legible?: boolean;
    medicineName?: string;
    purpose?: string;
    dosageInstruction?: string;
    suggestedTime?: string;
  };

  if (!parsed.legible || !parsed.medicineName) {
    return {
      id: `scan-${Date.now()}`,
      timestamp: Date.now(),
      legible: false,
      medicineName: 'Unclear Handwriting / Label',
      purpose: 'Could not verify safely',
      dosageInstruction: 'Please confirm with your pharmacist or doctor.',
      rawOcrText: rawText,
      confidence,
      spokenSummary:
        'The handwriting is unclear. Please confirm with your pharmacist or doctor.',
      ocrSource: 'tesseract+gpt-oss-120b',
    };
  }

  const name = parsed.medicineName.trim();
  const purpose = (parsed.purpose || 'general relief').trim();
  const dosage = (
    parsed.dosageInstruction || 'Please confirm dosage with your doctor or pharmacist.'
  ).trim();

  return {
    id: `scan-${Date.now()}`,
    timestamp: Date.now(),
    legible: true,
    medicineName: name,
    purpose,
    dosageInstruction: dosage,
    rawOcrText: rawText,
    confidence,
    spokenSummary: enforceShortSpokenSentences(
      `This is ${name} for ${purpose}. ${dosage}`
    ),
    suggestedTime: parsed.suggestedTime || '09:00',
    ocrSource: 'tesseract+gpt-oss-120b',
  };
}

/**
 * 2-Tier Medicine Recognition Pipeline:
 * 1. Tesseract.js extracts text locally + Groq openai/gpt-oss-120b interprets Indian medicines & OCR typos
 * 2. Local regex parser fallback when offline or no Groq key is set
 */
export async function runMedicineOcr(
  imageSource: string | HTMLCanvasElement | File,
  groqApiKey?: string
): Promise<MedicineScanResult> {
  const worker = await createWorker('eng');
  let rawText = '';
  let confidence = 0;

  try {
    const result = await worker.recognize(imageSource);
    rawText = (result.data.text || '').replace(/\s+/g, ' ').trim();
    confidence = result.data.confidence || 0;
  } finally {
    await worker.terminate();
  }

  const effectiveKey =
    (groqApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();

  if (effectiveKey && confidence >= 40 && rawText.length >= 4) {
    try {
      const llmParsed = await interpretOcrWithGroqLlm(
        rawText,
        confidence,
        effectiveKey
      );
      if (llmParsed) {
        return llmParsed;
      }
    } catch (err) {
      reportApiFailure('Groq OCR Reasoning', err);
    }
  }

  const fallback = parseMedicineFromOcrText(rawText, confidence);
  return {
    ...fallback,
    ocrSource: 'tesseract-fallback',
  };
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
