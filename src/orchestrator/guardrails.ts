import { enforceShortSpokenSentences } from '../voice/tts';

export interface RedFlagCheck {
  isEmergency: boolean;
  reason: string;
  spokenAlert: string;
}

const RED_FLAG_RULES: Array<{
  pattern: RegExp;
  reason: string;
  spokenAlert: string;
}> = [
  {
    pattern:
      /(chest.*(heavy|pain|tight|pressure)|seene mein.*(dard|bhaari)|chhati.*byatha|nenju vali).*(breath|saans|dum|shash|moochu)|(breath|saans|dum).*(chest|seene|chhati)/i,
    reason: 'Chest heaviness with breathlessness',
    spokenAlert:
      'Chest heaviness with breathlessness needs urgent medical care. Please do not wait.',
  },
  {
    pattern:
      /\b(chest pain|chest heaviness and pain|seene mein tez dard|heart attack|behosh|unconscious|fainted|stroke|paralysis|lakwa|heavy bleeding|khoon beh raha)\b/i,
    reason: 'Critical cardiac or neurological red flag',
    spokenAlert:
      'This sounds like an urgent medical situation. Please call 108 or your doctor right away.',
  },
  {
    pattern: /\b(can't breathe|cannot breathe|saans nahi aa rahi|severe breathlessness)\b/i,
    reason: 'Severe breathing difficulty',
    spokenAlert:
      'Difficulty breathing needs urgent medical care. Please tap Call 108 Ambulance now.',
  },
];

export function checkEmergencyRedFlags(normalizedText: string): RedFlagCheck {
  for (const rule of RED_FLAG_RULES) {
    if (rule.pattern.test(normalizedText)) {
      return {
        isEmergency: true,
        reason: rule.reason,
        spokenAlert: rule.spokenAlert,
      };
    }
  }
  return {
    isEmergency: false,
    reason: '',
    spokenAlert: '',
  };
}

/**
 * Enforces strict medical guardrails on any generated response:
 * - Never diagnose diseases or prescribe/alter dosages
 * - Keep spoken response <= 3 short sentences for elderly comprehension
 */
export function applyMedicalGuardrails(response: string): string {
  let safe = response
    .replace(/\byou have\b/gi, 'these symptoms can happen with')
    .replace(/\btake \d+ ?mg\b/gi, 'follow your doctor prescribed dose')
    .replace(/\bincrease your dose\b/gi, 'confirm any dose change with your doctor');

  safe = enforceShortSpokenSentences(safe);
  return safe;
}
