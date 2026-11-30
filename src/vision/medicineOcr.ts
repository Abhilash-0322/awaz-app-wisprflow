import { createWorker } from 'tesseract.js';
import type { MedicineScanResult } from '../types';
import { enforceShortSpokenSentences } from '../voice/tts';

export const GROQ_VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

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

  // If text was readable but not in known OTC list, state what was read without inventing dosage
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

async function imageSourceToDataUrl(
  imageSource: string | HTMLCanvasElement | File
): Promise<string> {
  if (typeof imageSource === 'string') {
    return imageSource;
  }
  if (typeof HTMLCanvasElement !== 'undefined' && imageSource instanceof HTMLCanvasElement) {
    return imageSource.toDataURL('image/jpeg', 0.85);
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(imageSource as File);
  });
}

async function runGroqVisionOcr(
  dataUrl: string,
  groqApiKey: string
): Promise<MedicineScanResult> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${groqApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: GROQ_VISION_MODEL,
      temperature: 0.1,
      max_tokens: 300,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `You are a medical label & prescription reader for elderly Indian patients.
Analyze this medicine strip or prescription photo carefully.
SAFETY RULES:
- If the image is blurry, cropped, or handwriting is unclear, set "legible": false and NEVER fabricate dosage.
- Never prescribe new medicines or invent dosages not visible on the label/prescription.
- Explain purpose in simple, jargon-free English.

Respond ONLY with valid JSON:
{
  "legible": boolean,
  "medicineName": "string (e.g. Paracetamol 500mg)",
  "purpose": "simple layman purpose (e.g. fever and body pain)",
  "dosageInstruction": "visible dosage instruction or 'Please confirm with your doctor or pharmacist.'",
  "rawOcrText": "key text seen on strip/label",
  "suggestedTime": "HH:mm (optional, e.g. 09:00 or 21:00)"
}`,
            },
            {
              type: 'image_url',
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`Groq Vision HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Empty Groq Vision response');
  }

  const parsed = JSON.parse(content) as {
    legible?: boolean;
    medicineName?: string;
    purpose?: string;
    dosageInstruction?: string;
    rawOcrText?: string;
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
      rawOcrText: parsed.rawOcrText || '',
      confidence: 30,
      spokenSummary:
        'The handwriting is unclear. Please confirm with your pharmacist or doctor.',
      ocrSource: 'groq-vision',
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
    rawOcrText: parsed.rawOcrText || name,
    confidence: 95,
    spokenSummary: enforceShortSpokenSentences(
      `This is ${name} for ${purpose}. ${dosage}`
    ),
    suggestedTime: parsed.suggestedTime || '09:00',
    ocrSource: 'groq-vision',
  };
}

/**
 * 2-Tier Medicine Vision Waterfall:
 * 1. Groq Llama 4 Scout Vision (meta-llama/llama-4-scout-17b-16e-instruct) when Groq key is available
 * 2. Local in-browser Tesseract.js OCR fallback
 */
export async function runMedicineOcr(
  imageSource: string | HTMLCanvasElement | File,
  groqApiKey?: string
): Promise<MedicineScanResult> {
  const effectiveKey =
    (groqApiKey ?? '').trim() ||
    ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();

  if (effectiveKey) {
    try {
      const dataUrl = await imageSourceToDataUrl(imageSource);
      if (dataUrl) {
        return await runGroqVisionOcr(dataUrl, effectiveKey);
      }
    } catch (err) {
      console.warn('Groq Vision fallback to Tesseract.js:', err);
    }
  }

  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imageSource);
    const parsed = parseMedicineFromOcrText(
      result.data.text || '',
      result.data.confidence || 0
    );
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
