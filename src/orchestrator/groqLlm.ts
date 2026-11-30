import type {
  IntentType,
  ReminderItem,
  ScreenMode,
  SupportedLanguage,
} from '../types';
import { applyMedicalGuardrails, checkEmergencyRedFlags } from './guardrails';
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

const SYSTEM_PROMPT = `You are Awaaz Health, a warm, calm, voice-first personal healthcare companion for Indian households and elderly parents (55+).
CRITICAL SAFETY GUARDRAILS:
1. NEVER diagnose diseases, NEVER prescribe new medicines, and NEVER alter a doctor's dosage.
2. Keep "spokenResponse" warm, jargon-free, in the user's language mix (English, Hinglish, Hindi, Bengali, Tamil, or Marathi), and STRICTLY 1 to 3 short sentences max so elderly users can follow effortlessly.
3. If the user mentions chest heaviness/pain, breathlessness ("saans phool rahi"), fainting, severe bleeding, or stroke symptoms, set intent="EMERGENCY" and action="OPEN_EMERGENCY" immediately.
4. DYNAMIC SYMPTOM TRIAGE FLOW:
   - When the user reports a non-urgent symptom (cough, fever, headache, stomach ache, dizziness, body pain, etc.), set intent="TRIAGE" and DO NOT use generic canned questions.
   - Ask 1 tailored follow-up question at a time based specifically on what the user just told you (triage.stage="followup", questionsAsked < 2).
   - Once you have asked 1-2 follow-up questions (or user answered them), set triage.stage="guidance", provide 3 tailored, safe home-care steps in triage.homeCareGuidance, speak concise guidance, AND explicitly ask if they want to set a reminder or tomorrow's symptom check-in (triage.offerCheckIn=true).
   - If triage guidance was already given and the user confirms ("yes", "haan", "set reminder", etc.), set action="SCHEDULE_CHECKIN" (or "CREATE_REMINDER" if they specify a medicine & time) and triage.stage="checkin_scheduled".
5. When the user asks what this app can do or greets you, warmly explain the features (symptom guidance, medicine strip scanning, voice pill reminders, 108 emergency) and invite them to try one.

Respond ONLY with valid JSON matching this schema:
{
  "intent": "EMERGENCY" | "TRIAGE" | "SCAN" | "REMINDER" | "DOSE_RESPONSE" | "CHECKIN" | "GENERAL",
  "action": "NONE" | "OPEN_EMERGENCY" | "OPEN_SCANNER" | "CREATE_REMINDER" | "MARK_TAKEN" | "SNOOZE_REMINDER" | "SCHEDULE_CHECKIN" | "OPEN_REMINDERS" | "OPEN_CAREGIVER" | "OPEN_HOME",
  "spokenResponse": "1 to 3 short spoken sentences",
  "navigationHint": "Short 1-line next step prompt for the screen",
  "emergencyReason": "optional string if EMERGENCY",
  "triage": {
    "stage": "followup" | "guidance" | "checkin_scheduled",
    "chiefComplaint": "short summary of symptom",
    "followUpQuestion": "tailored question if stage is followup",
    "homeCareGuidance": ["step 1", "step 2", "when to see doctor"],
    "offerCheckIn": true
  },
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

  const recentTurns = memory.turns.slice(-8).map((t) => ({
    role: t.role,
    content: t.text,
  }));

  const triageStatus = memory.triage
    ? `Active triage: chiefComplaint="${memory.triage.chiefComplaint}", questionsAsked=${memory.triage.questionsAsked}, completed=${memory.triage.completed}, awaitingCheckInConfirm=${memory.awaitingCheckInConfirm}`
    : 'No active triage session';

  const languageRule =
    language === 'en-IN'
      ? 'STRICT LANGUAGE RULE: User selected PURE ENGLISH (en-IN). You MUST write spokenResponse, navigationHint, followUpQuestion, and homeCareGuidance in 100% pure, simple English ONLY. Do NOT use any Hindi or Hinglish words (never use "aap", "theek hai", "bukhaar", "khaansi", "goli", "garare", "shabaash", etc.).'
      : language === 'hinglish'
        ? 'LANGUAGE RULE: User selected Hinglish. Respond in warm, natural Hinglish (Roman Hindi + simple English).'
        : `LANGUAGE RULE: User selected ${language}. Respond in ${language} cleanly and simply.`;

  const contextSummary = `User language preference: ${language}
${languageRule}
Current screen: ${currentScreen}
${triageStatus}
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
