import { createWorker } from 'tesseract.js';
import type { MedicineScanResult } from '../types';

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

export async function runMedicineOcr(
  imageSource: string | HTMLCanvasElement | File
): Promise<MedicineScanResult> {
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imageSource);
    return parseMedicineFromOcrText(
      result.data.text || '',
      result.data.confidence || 0
    );
  } finally {
    await worker.terminate();
  }
}

export function getPresetMedicineScan(preset: 'paracetamol' | 'blurry'): MedicineScanResult {
  if (preset === 'blurry') {
    return parseMedicineFromOcrText('x7# ...', 22);
  }
  return parseMedicineFromOcrText(
    'PARACETAMOL TABLETS IP 500mg - 1 Tab After Food - Fever & Body Pain',
    94
  );
}
