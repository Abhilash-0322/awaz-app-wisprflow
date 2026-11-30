import type { IntentType, SupportedLanguage } from '../types';
import { extractTimeFromSpeech } from '../voice/voiceCorrection';
import {
  applyMedicalGuardrails,
  checkEmergencyRedFlags,
  checkProfessionalBoundaries,
} from './guardrails';
import type { SessionMemory } from './sessionMemory';

export interface RouteDecision {
  intent: IntentType;
  spokenResponse: string;
  action:
    | 'NONE'
    | 'OPEN_EMERGENCY'
    | 'OPEN_SCANNER'
    | 'CREATE_REMINDER'
    | 'MARK_TAKEN'
    | 'SNOOZE_REMINDER'
    | 'SCHEDULE_CHECKIN'
    | 'OPEN_REMINDERS'
    | 'OPEN_CAREGIVER'
    | 'OPEN_HOME';
  emergencyReason?: string;
  reminderDraft?: {
    medicineName: string;
    time24: string;
    timeLabel: string;
    relationToMeal: string;
  };
  checkInTopic?: string;
}

function getTriageFollowUp(
  complaint: string,
  questionsAsked: number,
  lang: SupportedLanguage
): string {
  const isHindiMix = lang === 'hinglish' || lang === 'hi-IN';

  if (questionsAsked === 0) {
    if (/cough|khaansi|throat|kharaash/i.test(complaint)) {
      return isHindiMix
        ? 'Kya bukhaar bhi hai? Aur kya balgam aa raha hai?'
        : 'Do you also have a fever? Is it a dry cough or with phlegm?';
    }
    if (/fever|bukhaar/i.test(complaint)) {
      return isHindiMix
        ? 'Bukhaar kitne din se hai? Kya thand lag rahi hai?'
        : 'How many days have you had the fever? Do you also have chills?';
    }
    return isHindiMix
      ? 'Yeh takleef kitne din se hai? Kya saath mein bukhaar ya chakkar bhi hai?'
      : 'Since how many days have you felt this? Do you also have fever or dizziness?';
  }

  if (questionsAsked === 1) {
    return isHindiMix
      ? 'Kya saans lene mein koi dikkat ya bahut kamzori lag rahi hai?'
      : 'Are you feeling any breathlessness or severe weakness?';
  }

  return isHindiMix
    ? 'Aap paani aur khana theek se le paa rahe hain?'
    : 'Are you able to drink water and eat normally?';
}

function getHomeCareAdvice(complaint: string, lang: SupportedLanguage): string {
  const isHindiMix = lang === 'hinglish' || lang === 'hi-IN';
  if (/cough|khaansi|throat|kharaash/i.test(complaint)) {
    return isHindiMix
      ? 'Gungune paani se namak ke garare karein aur aaram karein. Agar 3 din mein aaram na ho toh doctor ko dikhayein. Kya main kal subah aapka haal poochne ke liye check-in laga doon?'
      : 'Try warm salt-water gargles, sip warm fluids, and take rest. Please see a doctor if it lasts over 3 days. Shall I set a check-in reminder for tomorrow?';
  }
  return isHindiMix
    ? 'Khoob paani piyein aur poora aaram karein. Agar takleef badhe toh doctor se zaroor milein. Kya main kal aapki tabiyat poochne ka reminder laga doon?'
    : 'Stay hydrated and take proper rest. Please consult a doctor if symptoms worsen. Shall I schedule a check-in notification for tomorrow?';
}

export function routeIntent(
  rawText: string,
  normalizedText: string,
  language: SupportedLanguage,
  memory: SessionMemory
): RouteDecision {
  const lower = normalizedText.toLowerCase();
  const isEn = language === 'en-IN';

  // 0. Professional medical & anti-profanity guardrail
  const boundary = checkProfessionalBoundaries(rawText, language);
  if (boundary.blocked) {
    return {
      intent: 'GENERAL',
      spokenResponse: boundary.spokenResponse,
      action: 'NONE',
    };
  }

  // 1. Always check emergency red flags FIRST (safety priority)
  const emergency = checkEmergencyRedFlags(normalizedText);
  if (emergency.isEmergency) {
    memory.clearTriage();
    return {
      intent: 'EMERGENCY',
      spokenResponse: applyMedicalGuardrails(emergency.spokenAlert),
      action: 'OPEN_EMERGENCY',
      emergencyReason: emergency.reason,
    };
  }

  // 2. Dose alert voice responses ("Le li", "Taken", "10 minute baad")
  if (
    memory.activeDoseAlert &&
    /\b(medicine taken|taken|le li|kha li|done|yes|haan)\b/i.test(lower)
  ) {
    const med = memory.activeDoseAlert.medicineName;
    return {
      intent: 'DOSE_RESPONSE',
      spokenResponse: applyMedicalGuardrails(
        isEn
          ? `Great! I have marked ${med} as taken. Take care.`
          : `Shabaash! ${med} taken mark kar diya hai. Apna khayal rakhein.`
      ),
      action: 'MARK_TAKEN',
    };
  }

  if (
    memory.activeDoseAlert &&
    /\b(10 minute|snooze|baad|later|abhi nahi|thodi der)\b/i.test(lower)
  ) {
    return {
      intent: 'DOSE_RESPONSE',
      spokenResponse: applyMedicalGuardrails(
        isEn
          ? 'Okay, I will remind you again in 10 minutes.'
          : 'Theek hai, main 10 minute baad phir yaad dilaunga.'
      ),
      action: 'SNOOZE_REMINDER',
    };
  }

  // 3. Confirmation to schedule next-day check-in after triage
  if (memory.awaitingCheckInConfirm) {
    memory.awaitingCheckInConfirm = false;
    if (/\b(yes|haan|ha|ji|ok|okay|theek|sure|laga do|set)\b/i.test(lower)) {
      const topic = memory.triage?.chiefComplaint || 'cough';
      return {
        intent: 'CHECKIN',
        spokenResponse: applyMedicalGuardrails(
          isEn
            ? 'I have scheduled a check-in notification for tomorrow at 9 AM to ask how you are feeling.'
            : 'Kal subah 9 baje main notification bhej kar poochunga ki aapki tabiyat ab kaisi hai.'
        ),
        action: 'SCHEDULE_CHECKIN',
        checkInTopic: topic,
      };
    }
    return {
      intent: 'GENERAL',
      spokenResponse: applyMedicalGuardrails(
        isEn
          ? 'Okay. Tap the microphone whenever you need help.'
          : 'Theek hai. Jab bhi zaroorat ho, mic dabakar baat karein.'
      ),
      action: 'NONE',
    };
  }

  // 4. Confirmation to set reminder after scanning medicine
  if (memory.awaitingScanReminderConfirm && memory.lastScan) {
    memory.awaitingScanReminderConfirm = false;
    if (/\b(yes|haan|ha|ji|ok|set|reminder)\b/i.test(lower)) {
      const { time24, timeLabel } = extractTimeFromSpeech(rawText);
      return {
        intent: 'REMINDER',
        spokenResponse: applyMedicalGuardrails(
          isEn
            ? `Done! I have set a daily reminder for ${memory.lastScan.medicineName} at ${timeLabel || '9:00 AM'}.`
            : `Done! ${memory.lastScan.medicineName} ka daily reminder ${timeLabel || '9:00 AM'} ke liye save kar diya hai.`
        ),
        action: 'CREATE_REMINDER',
        reminderDraft: {
          medicineName: memory.lastScan.medicineName,
          time24: time24 || '09:00',
          timeLabel: timeLabel || '9:00 AM',
          relationToMeal: 'after food',
        },
      };
    }
  }

  // 5. Medicine Scan intent
  if (
    /\b(scan|camera|medicine strip|yeh dawai|ye dawai|kis kaam ki|read prescription|parcha|strip)\b/i.test(
      lower
    )
  ) {
    memory.clearTriage();
    return {
      intent: 'SCAN',
      spokenResponse: applyMedicalGuardrails(
        'Hold the medicine strip steady in good light.'
      ),
      action: 'OPEN_SCANNER',
    };
  }

  // 6. Reminder creation intent
  if (
    /\b(remind|reminder|yaad dila|baje|tablet|goli|dawai)\b/i.test(lower) &&
    (/\b(\d{1,2})\s*(am|pm|baje)\b/i.test(rawText) ||
      /\b(remind|yaad)\b/i.test(lower))
  ) {
    const { time24, timeLabel } = extractTimeFromSpeech(rawText);
    let medicineName = 'Daily Medicine';
    if (/blood pressure|bp/i.test(lower)) medicineName = 'BP Tablet';
    else if (/diabetes|sugar/i.test(lower)) medicineName = 'Sugar Tablet';
    else if (/paracetamol|dolo/i.test(lower)) medicineName = 'Paracetamol';

    const relation = /after breakfast|nashte ke baad/i.test(lower)
      ? 'after breakfast'
      : /after food|khane ke baad/i.test(lower)
        ? 'after food'
        : /before food|khali pet/i.test(lower)
          ? 'before food'
          : 'as prescribed';

    const finalTimeLabel = timeLabel || '8:00 AM';
    const finalTime24 = time24 || '08:00';

    return {
      intent: 'REMINDER',
      spokenResponse: applyMedicalGuardrails(
        `Saved! I will remind you for ${medicineName} every day at ${finalTimeLabel} ${relation}.`
      ),
      action: 'CREATE_REMINDER',
      reminderDraft: {
        medicineName,
        time24: finalTime24,
        timeLabel: finalTimeLabel,
        relationToMeal: relation,
      },
    };
  }

  // 7. Show reminders list
  if (/\b(show reminders|my medicines|schedule|list)\b/i.test(lower)) {
    return {
      intent: 'REMINDER',
      spokenResponse: applyMedicalGuardrails(
        isEn
          ? 'Here are your medicine reminders for today.'
          : 'Aapke aaj ke medicine reminders screen par hain.'
      ),
      action: 'OPEN_REMINDERS',
    };
  }

  // 8. Ongoing non-urgent symptom triage follow-up
  if (memory.triage && memory.triage.active && !memory.triage.completed) {
    const currentQ = memory.triage.currentQuestion || '';
    memory.triage.answers.push({ question: currentQ, answer: rawText });
    memory.triage.questionsAsked += 1;

    // Check if follow-up answer revealed a red flag (e.g., "haan saans phool rahi hai")
    if (/\b(breathlessness|saans|chest)\b/i.test(lower) && /\b(haan|yes|ha)\b/i.test(lower)) {
      memory.clearTriage();
      return {
        intent: 'EMERGENCY',
        spokenResponse: applyMedicalGuardrails(
          'Breathlessness needs urgent medical care. Please do not wait.'
        ),
        action: 'OPEN_EMERGENCY',
        emergencyReason: 'Breathlessness reported during triage',
      };
    }

    if (memory.triage.questionsAsked >= memory.triage.maxQuestions) {
      memory.triage.completed = true;
      memory.triage.active = false;
      memory.triage.offerCheckIn = true;
      memory.triage.guidance = [
        'Warm salt-water gargles 2-3 times a day',
        'Drink warm water and take proper rest',
        'Consult a doctor if fever rises or symptoms last >3 days',
      ];
      memory.awaitingCheckInConfirm = true;
      return {
        intent: 'TRIAGE',
        spokenResponse: applyMedicalGuardrails(
          getHomeCareAdvice(memory.triage.chiefComplaint, language)
        ),
        action: 'NONE',
      };
    }

    const nextQ = getTriageFollowUp(
      memory.triage.chiefComplaint,
      memory.triage.questionsAsked,
      language
    );
    memory.triage.currentQuestion = nextQ;
    return {
      intent: 'TRIAGE',
      spokenResponse: applyMedicalGuardrails(nextQ),
      action: 'NONE',
    };
  }

  // 9. New non-urgent symptom triage
  if (
    /\b(cough|khaansi|sore throat|fever|bukhaar|headache|stomach ache|dizziness|cold|pain|dard|takleef)\b/i.test(
      lower
    )
  ) {
    const firstQ = getTriageFollowUp(lower, 0, language);
    memory.triage = {
      active: true,
      chiefComplaint: rawText,
      symptomCategory: lower.includes('cough') ? 'Respiratory' : 'General',
      questionsAsked: 0,
      maxQuestions: 2,
      answers: [],
      currentQuestion: firstQ,
      completed: false,
    };
    return {
      intent: 'TRIAGE',
      spokenResponse: applyMedicalGuardrails(firstQ),
      action: 'NONE',
    };
  }

  // 10. App intro / features help or General greeting
  if (
    /\b(what can you do|features|help|intro|kya kar sakte|kaise use|guide)\b/i.test(
      lower
    )
  ) {
    return {
      intent: 'GENERAL',
      spokenResponse: applyMedicalGuardrails(
        'Welcome to Awaaz Health! You can tell me your symptoms, scan any medicine strip, or set daily pill reminders by voice. Say "Scan my medicine" or "Remind me at 8 AM" to try.'
      ),
      action: 'NONE',
    };
  }

  return {
    intent: 'GENERAL',
    spokenResponse: applyMedicalGuardrails(
      isEn
        ? 'Hello! You can ask me about your symptoms, scan a medicine strip, or set a daily pill reminder.'
        : 'Namaste! Aap apni tabiyat ke baare mein pooch sakte hain, dawai scan kar sakte hain, ya reminder set kar sakte hain.'
    ),
    action: 'NONE',
  };
}
