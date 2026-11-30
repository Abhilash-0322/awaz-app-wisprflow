export type SupportedLanguage =
  | 'hinglish'
  | 'hi-IN'
  | 'en-IN'
  | 'bn-IN'
  | 'ta-IN'
  | 'mr-IN';

export type OrchestratorState =
  | 'Idle'
  | 'Listening'
  | 'Processing'
  | 'Speaking'
  | 'Action';

export type IntentType =
  | 'EMERGENCY'
  | 'TRIAGE'
  | 'SCAN'
  | 'REMINDER'
  | 'DOSE_RESPONSE'
  | 'CHECKIN'
  | 'RECOVERY'
  | 'GENERAL';

export type ScreenMode =
  | 'home'
  | 'recovery'
  | 'triage'
  | 'emergency'
  | 'scanner'
  | 'medicine_result'
  | 'reminders'
  | 'dose_alert'
  | 'caregiver';

export interface VoiceCorrectionResult {
  rawText: string;
  cleanedText: string;
  normalizedText: string;
  detectedLanguage: SupportedLanguage;
  appliedCorrections: string[];
  extractedTime?: string; // e.g. "08:00", "20:00"
  extractedTimeLabel?: string; // e.g. "8:00 PM"
}

export interface SpeechRecoveryPrompt {
  needed: boolean;
  reason?: 'low_confidence' | 'background_noise' | 'ambiguous_symptom';
  readbackPrompt: string;
  options: Array<{ label: string; value: string }>;
  partialTranscript: string;
}

export interface VoiceCaptureResult {
  rawTranscript: string;
  cleanedTranscript: string;
  normalizedTranscript: string;
  confidence: number;
  source: 'wispr-rest' | 'wispr-ws' | 'groq-whisper' | 'web-speech' | 'manual-demo';
  language: SupportedLanguage;
  noiseLevelDb: number;
  appliedCorrections: string[];
  recovery?: SpeechRecoveryPrompt;
}

export interface TriageSession {
  active: boolean;
  chiefComplaint: string;
  symptomCategory: string;
  questionsAsked: number;
  maxQuestions: number;
  answers: Array<{ question: string; answer: string }>;
  currentQuestion?: string;
  guidance?: string[];
  completed: boolean;
  offerCheckIn?: boolean;
}

export interface MedicineScanResult {
  id: string;
  timestamp: number;
  legible: boolean;
  medicineName: string;
  strength?: string;
  purpose: string;
  dosageInstruction: string;
  rawOcrText: string;
  confidence: number;
  spokenSummary: string;
  suggestedTime?: string;
  ocrSource?: 'gemini-live-vision' | 'tesseract-fallback' | 'preset-demo';
}

export interface ReminderItem {
  id: string;
  title: string;
  medicineName: string;
  dosageNote: string;
  time24: string; // HH:mm
  timeLabel: string; // e.g. "8:00 AM"
  relationToMeal?: string; // e.g. "after breakfast"
  type: 'medication' | 'checkin' | 'refill';
  active: boolean;
  lastTakenAt?: number;
  snoozedUntil?: number;
  unconfirmedSince?: number;
  nudgeSent?: boolean;
  daysRemaining?: number;
}

export interface CaregiverLog {
  id: string;
  timestamp: number;
  reminderId: string;
  medicineName: string;
  scheduledTime: string;
  status: 'taken' | 'snoozed' | 'missed';
  note: string;
}

export interface UserProfile {
  name: string;
  ageGroup: '55+' | 'adult';
  preferredLanguage: SupportedLanguage;
  doctorName: string;
  doctorPhone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  firstLaunchDone: boolean;
}

export type TtsMode = 'auto_3tier' | 'browser_only';

export interface WisprConfig {
  apiKey: string;
  endpoint: string;
  useWebSocket: boolean;
  groqApiKey: string;
  geminiApiKey: string;
  ttsMode?: TtsMode;
  llmApiKey: string;
  llmEndpoint: string;
  llmModel: string;
}

export interface OrchestratorSnapshot {
  state: OrchestratorState;
  screen: ScreenMode;
  language: SupportedLanguage;
  lastUserTranscript: string;
  lastCleanedTranscript: string;
  lastSpokenResponse: string;
  lastIntent: IntentType;
  lastSource: string;
  confidence: number;
  noiseFloorDb: number;
  appliedCorrections: string[];
  recoveryPrompt: SpeechRecoveryPrompt | null;
  triageSession: TriageSession | null;
  lastMedicineScan: MedicineScanResult | null;
  activeDoseAlert: ReminderItem | null;
  emergencyReason: string | null;
  navigationHint?: string;
  llmActive?: boolean;
  ttsEngine?: 'gemini-live-tts' | 'groq-orpheus' | 'web-speech';
  ttsNote?: string;
}
