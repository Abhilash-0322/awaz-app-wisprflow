import type {
  IntentType,
  ReminderItem,
  ScreenMode,
  SupportedLanguage,
} from '../types';
import { applyMedicalGuardrails, checkEmergencyRedFlags } from './guardrails';
import type { RouteDecision } from './intentRouter';
import type { SessionMemory } from './sessionMemory';

export const DEFAULT_GROQ_LLM_MODEL = 'openai/gpt-oss-120b';

export interface LlmConversationResult {
  decision: RouteDecision;
  navigationHint?: string;
  usedLlm: boolean;
}

const SYSTEM_PROMPT = `You are Awaaz Health, a warm, calm, voice-first personal healthcare companion for Indian households and elderly parents (55+).
CRITICAL SAFETY GUARDRAILS:
1. NEVER diagnose diseases, NEVER prescribe new medicines, and NEVER alter a doctor's dosage.
2. Keep "spokenResponse" warm, jargon-free, in the user's language mix (Hinglish, Hindi, Indian English, Bengali, Tamil, or Marathi), and STRICTLY 1 to 3 short sentences max so elderly users can follow effortlessly.
3. If the user mentions chest heaviness/pain, breathlessness ("saans phool rahi"), fainting, severe bleeding, or stroke symptoms, set intent="EMERGENCY" and action="OPEN_EMERGENCY" immediately.
4. When the user asks what this app can do or greets you, warmly explain the features: symptom guidance, scanning medicine strips/prescriptions, setting voice medicine reminders, and 108 emergency help, and invite them to try one.
5. Always provide a short "navigationHint" telling the user what happened on screen or what they can say/tap next.

Respond ONLY with valid JSON matching this schema:
{
  "intent": "EMERGENCY" | "TRIAGE" | "SCAN" | "REMINDER" | "DOSE_RESPONSE" | "CHECKIN" | "GENERAL",
  "action": "NONE" | "OPEN_EMERGENCY" | "OPEN_SCANNER" | "CREATE_REMINDER" | "MARK_TAKEN" | "SNOOZE_REMINDER" | "SCHEDULE_CHECKIN" | "OPEN_REMINDERS" | "OPEN_CAREGIVER" | "OPEN_HOME",
  "spokenResponse": "1 to 3 short spoken sentences",
  "navigationHint": "Short 1-line next step prompt for the screen",
  "emergencyReason": "optional string if EMERGENCY",
  "reminderDraft": {
    "medicineName": "string",
    "time24": "HH:mm",
    "timeLabel": "h:mm AM/PM",
    "relationToMeal": "after breakfast | after food | before food | as prescribed"
  },
  "checkInTopic": "optional symptom topic if SCHEDULE_CHECKIN"
}`;

export async function runGroqLlmConversation(params: {
  rawText: string;
  normalizedText: string;
  language: SupportedLanguage;
  currentScreen: ScreenMode;
  reminders: ReminderItem[];
  memory: SessionMemory;
  apiKey: string;
  model?: string;
}): Promise<LlmConversationResult | null> {
  const {
    rawText,
    normalizedText,
    language,
    currentScreen,
    reminders,
    memory,
    apiKey,
    model,
  } = params;

  if (!apiKey.trim()) return null;

  // Instant safety check before network call
  const emergency = checkEmergencyRedFlags(normalizedText);
  if (emergency.isEmergency) {
    return {
      usedLlm: false,
      navigationHint: 'Tap Call 108 Ambulance or your saved doctor immediately.',
      decision: {
        intent: 'EMERGENCY',
        spokenResponse: applyMedicalGuardrails(emergency.spokenAlert),
        action: 'OPEN_EMERGENCY',
        emergencyReason: emergency.reason,
      },
    };
  }

  const recentTurns = memory.turns.slice(-6).map((t) => ({
    role: t.role,
    content: t.text,
  }));

  const contextSummary = `User language preference: ${language}
Current screen: ${currentScreen}
Active dose alert: ${memory.activeDoseAlert ? memory.activeDoseAlert.medicineName : 'none'}
Saved reminders count: ${reminders.length} (${reminders.map((r) => `${r.medicineName} at ${r.timeLabel}`).join(', ')})
Normalized user speech: "${normalizedText}"`;

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: model?.trim() || DEFAULT_GROQ_LLM_MODEL,
        temperature: 0.3,
        max_tokens: 1024,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'system', content: contextSummary },
          ...recentTurns,
          { role: 'user', content: rawText },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Groq LLM HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return null;

    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as {
      intent?: IntentType;
      action?: string;
      spokenResponse?: string;
      navigationHint?: string;
      emergencyReason?: string;
      reminderDraft?: {
        medicineName: string;
        time24: string;
        timeLabel: string;
        relationToMeal: string;
      };
      checkInTopic?: string;
    };

    if (!parsed.spokenResponse) return null;

    const safeSpoken = applyMedicalGuardrails(parsed.spokenResponse);
    const validActions = new Set([
      'NONE',
      'OPEN_EMERGENCY',
      'OPEN_SCANNER',
      'CREATE_REMINDER',
      'MARK_TAKEN',
      'SNOOZE_REMINDER',
      'SCHEDULE_CHECKIN',
      'OPEN_REMINDERS',
      'OPEN_CAREGIVER',
      'OPEN_HOME',
    ]);

    const action = (
      parsed.action && validActions.has(parsed.action) ? parsed.action : 'NONE'
    ) as RouteDecision['action'];

    return {
      usedLlm: true,
      navigationHint: parsed.navigationHint,
      decision: {
        intent: parsed.intent || 'GENERAL',
        spokenResponse: safeSpoken,
        action,
        emergencyReason: parsed.emergencyReason,
        reminderDraft: parsed.reminderDraft,
        checkInTopic: parsed.checkInTopic,
      },
    };
  } catch (err) {
    console.warn('Groq LLM fallback to local intent router:', err);
    return null;
  }
}
