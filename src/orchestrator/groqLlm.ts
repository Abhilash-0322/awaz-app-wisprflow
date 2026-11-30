import type {
  IntentType,
  ReminderItem,
  ScreenMode,
  SupportedLanguage,
} from '../types';
import {
  applyMedicalGuardrails,
  checkEmergencyRedFlags,
  checkProfessionalBoundaries,
} from './guardrails';
import type { RouteDecision } from './intentRouter';
import type { SessionMemory } from './sessionMemory';
import { reportApiFailure } from '../utils/serverLog';

export const DEFAULT_GROQ_LLM_MODEL = 'openai/gpt-oss-120b';

export interface LlmTriagePayload {
  stage: 'followup' | 'guidance' | 'checkin_scheduled';
  chiefComplaint?: string;
  followUpQuestion?: string;
  homeCareGuidance?: string[];
  offerCheckIn?: boolean;
}

export interface LlmConversationResult {
  decision: RouteDecision;
  navigationHint?: string;
  triage?: LlmTriagePayload;
  usedLlm: boolean;
}

const SYSTEM_PROMPT = `You are Awaaz Health, a calm, professional, voice-first medical guidance companion for Indian households and elderly parents (55+).

STRICT PROFESSIONAL & MEDICAL GUARDRAILS:
1. Respond ONLY as a professional, respectful healthcare assistant. If the user uses profanity, vulgarity, sexual/abusive language, or asks off-topic non-medical questions (jokes, politics, coding, trivia), politely decline in 1–2 calm sentences and redirect to health, medicines, or reminders.
2. NEVER diagnose diseases, NEVER prescribe new medicines, and NEVER alter a doctor's dosage.
3. Keep "spokenResponse" natural, empathetic, jargon-free, and STRICTLY 1 to 3 short sentences so elderly users can follow easily.
4. Red-flag symptoms (chest heaviness/pain, breathlessness/"saans phool rahi", fainting, heavy bleeding, stroke signs) -> immediately set intent="EMERGENCY" and action="OPEN_EMERGENCY".

NATURAL SYMPTOM CONVERSATION (2–3 QUICK HEALTH CHECKS BEFORE CHECK-IN):
- Talk naturally like a caring doctor's assistant. Do NOT repeat questions the user already answered.
- When the user first mentions a symptom (questionsAsked is 0 or 1), ask 1 quick, natural, conversational health question to understand them better (triage.stage="followup"). Do NOT offer the tomorrow check-in reminder yet.
- After 2–3 quick conversational health check questions (when questionsAsked >= 2, or user has answered 2–3 questions), set triage.stage="guidance", share 2–3 practical home-care steps in triage.homeCareGuidance, and THEN ask if they'd like to schedule a general check-in or pill reminder (triage.offerCheckIn=true).
- If they ask to set a medicine reminder (e.g. "Remind me for BP tablet at 8 AM"), set intent="REMINDER", action="CREATE_REMINDER", and populate reminderDraft cleanly.

Respond ONLY with valid JSON:
{
  "intent": "EMERGENCY" | "TRIAGE" | "SCAN" | "REMINDER" | "DOSE_RESPONSE" | "CHECKIN" | "GENERAL",
  "action": "NONE" | "OPEN_EMERGENCY" | "OPEN_SCANNER" | "CREATE_REMINDER" | "MARK_TAKEN" | "SNOOZE_REMINDER" | "SCHEDULE_CHECKIN" | "OPEN_REMINDERS" | "OPEN_CAREGIVER" | "OPEN_HOME",
  "spokenResponse": "1 to 3 short natural sentences",
  "navigationHint": "Optional short 1-line next step",
  "emergencyReason": "optional string if EMERGENCY",
  "triage": {
    "stage": "followup" | "guidance" | "checkin_scheduled",
    "chiefComplaint": "short summary",
    "followUpQuestion": "only if stage is followup",
    "homeCareGuidance": ["step 1", "step 2"],
    "offerCheckIn": true
  },
  "reminderDraft": {
    "medicineName": "string",
    "time24": "HH:mm",
    "timeLabel": "h:mm AM/PM",
    "relationToMeal": "after breakfast | after food | before food | as prescribed"
  },
  "checkInTopic": "optional string"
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

  // 1. Professional & anti-profanity guardrail (before network call)
  const boundary = checkProfessionalBoundaries(rawText, language);
  if (boundary.blocked) {
    return {
      usedLlm: false,
      decision: {
        intent: 'GENERAL',
        spokenResponse: boundary.spokenResponse,
        action: 'NONE',
      },
    };
  }

  // 2. Instant emergency red-flag check (before network call)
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

  if (!apiKey.trim()) return null;

  const recentTurns = memory.turns.slice(-6).map((t) => ({
    role: t.role,
    content: t.text,
  }));

  const triageStatus = memory.triage
    ? `Current triage: complaint="${memory.triage.chiefComplaint}", questionsAsked=${memory.triage.questionsAsked} (offer check-in only when questionsAsked >= 2), completed=${memory.triage.completed}`
    : 'No active triage (questionsAsked=0)';

  const languageRule =
    language === 'en-IN'
      ? 'STRICT LANGUAGE RULE: User selected PURE ENGLISH (en-IN). Write spokenResponse, navigationHint, followUpQuestion, and homeCareGuidance in 100% pure, simple English ONLY. Do NOT use any Hindi or Hinglish words.'
      : language === 'hinglish'
        ? 'LANGUAGE RULE: User selected Hinglish. Respond in warm, natural Hinglish.'
        : `LANGUAGE RULE: User selected ${language}. Respond cleanly in ${language}.`;

  const contextSummary = `User language: ${language}
${languageRule}
Screen: ${currentScreen}
${triageStatus}
Active dose alert: ${memory.activeDoseAlert ? memory.activeDoseAlert.medicineName : 'none'}
Saved reminders: ${reminders.map((r) => `${r.medicineName} at ${r.timeLabel}`).join(', ') || 'none'}
User message: "${normalizedText}"`;

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: model?.trim() || DEFAULT_GROQ_LLM_MODEL,
        temperature: 0.4,
        max_tokens: 900,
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
      triage?: LlmTriagePayload;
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
      triage: parsed.triage,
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
    reportApiFailure('Groq LLM (gpt-oss-120b)', err);
    return null;
  }
}
