import type {
  MedicineScanResult,
  OrchestratorSnapshot,
  ReminderItem,
  ScreenMode,
  SupportedLanguage,
  WisprConfig,
} from '../types';
import {
  addCaregiverLog,
  DEFAULT_WISPR_CONFIG,
  getReminders,
  saveReminder,
} from '../reminders/db';
import { triggerReminderNotification } from '../reminders/pushManager';
import { speakText, stopSpeaking } from '../voice/tts';
import { applyVoiceCorrection } from '../voice/voiceCorrection';
import { startVoiceCapture, type LiveCaptureController } from '../voice/wisprClient';
import { runGroqLlmConversation } from './groqLlm';
import { routeIntent } from './intentRouter';
import { SessionMemory } from './sessionMemory';

export const FIRST_LAUNCH_GREETING =
  "Namaste! I am Awaaz Health. I share basic health guidance, not a doctor's diagnosis.";

export const INTRO_FEATURE_GUIDE =
  "Namaste! I am Awaaz Health. I share basic health guidance, not a doctor's diagnosis. You can tell me your symptoms, scan any medicine strip, or set daily pill reminders by voice.";

type Listener = (snapshot: OrchestratorSnapshot) => void;

export class VoiceOrchestrator {
  private snapshot: OrchestratorSnapshot = {
    state: 'Idle',
    screen: 'home',
    language: 'en-IN',
    lastUserTranscript: '',
    lastCleanedTranscript: '',
    lastSpokenResponse: FIRST_LAUNCH_GREETING,
    lastIntent: 'GENERAL',
    lastSource: 'ready',
    confidence: 1,
    noiseFloorDb: 40,
    appliedCorrections: [],
    recoveryPrompt: null,
    triageSession: null,
    lastMedicineScan: null,
    activeDoseAlert: null,
    emergencyReason: null,
  };

  private memory = new SessionMemory();
  private listeners = new Set<Listener>();
  private captureCtrl: LiveCaptureController | null = null;
  private wisprConfig: WisprConfig = DEFAULT_WISPR_CONFIG;
  private onRemindersUpdated?: () => void;

  setWisprConfig(config: WisprConfig): void {
    this.wisprConfig = config;
  }

  setOnRemindersUpdated(cb: () => void): void {
    this.onRemindersUpdated = cb;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): OrchestratorSnapshot {
    return this.snapshot;
  }

  private emit(patch: Partial<OrchestratorSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  setLanguage(language: SupportedLanguage): void {
    this.emit({ language });
  }

  navigateScreen(screen: ScreenMode): void {
    this.emit({ screen });
  }

  speakGreeting(): void {
    this.emit({
      navigationHint:
        'Try saying: "Remind me for BP tablet at 8 AM", "Scan my medicine", or "Do din se khaansi hai".',
    });
    this.transitionToSpeaking(INTRO_FEATURE_GUIDE, 'Idle');
  }

  replayLastAudio(): void {
    if (this.snapshot.lastSpokenResponse) {
      this.transitionToSpeaking(this.snapshot.lastSpokenResponse, 'Idle');
    }
  }

  toggleMic(
    onAudioLevel?: (level: number, noiseDb: number, isSpeech: boolean) => void
  ): void {
    if (this.snapshot.state === 'Listening') {
      this.captureCtrl?.stop();
      this.captureCtrl = null;
      return;
    }

    stopSpeaking();
    this.emit({
      state: 'Listening',
      recoveryPrompt: null,
    });

    this.captureCtrl = startVoiceCapture(
      this.snapshot.language,
      this.wisprConfig,
      {
        onAudioLevel: (lvl, db, speech) => {
          onAudioLevel?.(lvl, db, speech);
          if (Math.abs(db - this.snapshot.noiseFloorDb) >= 3) {
            this.emit({ noiseFloorDb: db });
          }
        },
        onInterimText: (text) => {
          this.emit({ lastUserTranscript: text });
        },
        onComplete: (result) => {
          this.captureCtrl = null;
          this.emit({
            state: 'Processing',
            lastUserTranscript: result.rawTranscript,
            lastCleanedTranscript: result.cleanedTranscript,
            lastSource: result.source,
            confidence: result.confidence,
            noiseFloorDb: result.noiseLevelDb,
            appliedCorrections: result.appliedCorrections,
          });

          if (result.recovery?.needed) {
            this.emit({
              screen: 'recovery',
              recoveryPrompt: result.recovery,
              lastSpokenResponse: result.recovery.readbackPrompt,
            });
            this.transitionToSpeaking(result.recovery.readbackPrompt, 'Action');
            return;
          }

          void this.handleCleanedIntent(
            result.cleanedTranscript,
            result.normalizedTranscript,
            result.language
          );
        },
        onError: (errMsg) => {
          this.captureCtrl = null;
          this.emit({
            state: 'Idle',
            lastSpokenResponse: errMsg,
          });
        },
      }
    );
  }

  /**
   * Processes a direct transcript (used by Quick Voice Scenarios,
   * Recovery Confirmation Chips, or typed fallback).
   */
  async processSimulatedSpeech(
    rawText: string,
    opts?: { confidence?: number; noiseDb?: number; skipRecovery?: boolean }
  ): Promise<void> {
    stopSpeaking();
    this.emit({
      state: 'Processing',
      lastUserTranscript: rawText,
      recoveryPrompt: null,
    });

    const correction = applyVoiceCorrection(rawText);
    const confidence = opts?.confidence ?? 0.94;
    const noiseDb = opts?.noiseDb ?? 42;

    this.emit({
      lastCleanedTranscript: correction.cleanedText,
      lastSource: this.wisprConfig.apiKey ? 'wispr-rest' : 'wispr-demo',
      confidence,
      noiseFloorDb: noiseDb,
      appliedCorrections: correction.appliedCorrections,
    });

    if (!opts?.skipRecovery && (confidence < 0.65 || noiseDb > 74)) {
      const prompt = {
        needed: true,
        reason: 'low_confidence' as const,
        readbackPrompt: `Aapki awaaz saaf nahi aayi—did you say headache or stomach ache?`,
        options: [
          { label: 'Headache (Sir dard)', value: 'Mujhe sir dard hai' },
          { label: 'Stomach Ache (Pet dard)', value: 'Mujhe pet dard hai' },
          { label: 'Retry', value: '__RETRY__' },
        ],
        partialTranscript: correction.cleanedText,
      };
      this.emit({
        screen: 'recovery',
        recoveryPrompt: prompt,
        lastSpokenResponse: prompt.readbackPrompt,
      });
      this.transitionToSpeaking(prompt.readbackPrompt, 'Action');
      return;
    }

    await this.handleCleanedIntent(
      correction.cleanedText,
      correction.normalizedText,
      correction.detectedLanguage
    );
  }

  async handleRecoveryOption(value: string): Promise<void> {
    if (value === '__RETRY__') {
      this.emit({ screen: 'home', recoveryPrompt: null });
      this.toggleMic();
      return;
    }
    const cleanVal = value.startsWith('__CONFIRM__:')
      ? value.replace('__CONFIRM__:', '')
      : value;
    await this.processSimulatedSpeech(cleanVal, { skipRecovery: true });
  }

  private async handleCleanedIntent(
    cleanedText: string,
    normalizedText: string,
    detectedLang: SupportedLanguage
  ): Promise<void> {
    void detectedLang;
    this.memory.addTurn('user', cleanedText);

    // Always honor the user's selected UI language preset
    const activeLang = this.snapshot.language;
    const effectiveLlmKey =
      this.wisprConfig.llmApiKey.trim() ||
      this.wisprConfig.groqApiKey.trim() ||
      ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();

    let decision: ReturnType<typeof routeIntent> | null = null;
    let navigationHint: string | undefined;
    let llmActive = false;

    // Try Groq LLM (openai/gpt-oss-120b) first for dynamic triage, conversation & navigation
    if (effectiveLlmKey && !this.memory.awaitingScanReminderConfirm) {
      const reminders = await getReminders();
      const llmRes = await runGroqLlmConversation({
        rawText: cleanedText,
        normalizedText,
        language: activeLang,
        currentScreen: this.snapshot.screen,
        reminders,
        memory: this.memory,
        apiKey: effectiveLlmKey,
        model: this.wisprConfig.llmModel,
      });

      if (llmRes) {
        decision = llmRes.decision;
        navigationHint = llmRes.navigationHint;
        llmActive = llmRes.usedLlm;

        if (llmRes.triage) {
          if (llmRes.triage.stage === 'followup') {
            const prevCount = this.memory.triage?.questionsAsked ?? 0;
            this.memory.triage = {
              active: true,
              chiefComplaint: llmRes.triage.chiefComplaint || cleanedText,
              symptomCategory: 'Guided',
              questionsAsked: prevCount + 1,
              maxQuestions: 2,
              answers: this.memory.triage?.answers || [],
              currentQuestion:
                llmRes.triage.followUpQuestion || decision.spokenResponse,
              completed: false,
            };
          } else if (llmRes.triage.stage === 'guidance') {
            this.memory.triage = {
              active: false,
              chiefComplaint:
                llmRes.triage.chiefComplaint ||
                this.memory.triage?.chiefComplaint ||
                cleanedText,
              symptomCategory: 'Guided',
              questionsAsked: this.memory.triage?.questionsAsked ?? 2,
              maxQuestions: 2,
              answers: this.memory.triage?.answers || [],
              guidance: llmRes.triage.homeCareGuidance || [],
              completed: true,
              offerCheckIn: llmRes.triage.offerCheckIn ?? true,
            };
            this.memory.awaitingCheckInConfirm =
              llmRes.triage.offerCheckIn ?? true;
          } else if (llmRes.triage.stage === 'checkin_scheduled') {
            this.memory.clearTriage();
          }
        }
      }
    }

    if (!decision) {
      decision = routeIntent(
        cleanedText,
        normalizedText,
        activeLang,
        this.memory
      );
    }

    this.memory.addTurn('assistant', decision.spokenResponse);

    let nextScreen: ScreenMode = this.snapshot.screen;

    switch (decision.action) {
      case 'OPEN_EMERGENCY':
        nextScreen = 'emergency';
        navigationHint =
          navigationHint || 'Tap Call 108 Ambulance or your saved doctor.';
        break;
      case 'OPEN_SCANNER':
        nextScreen = 'scanner';
        navigationHint =
          navigationHint || 'Hold the medicine strip steady and tap Capture Strip.';
        break;
      case 'OPEN_REMINDERS':
        nextScreen = 'reminders';
        navigationHint =
          navigationHint ||
          (activeLang === 'en-IN'
            ? 'Tap Taken or Test Push Alert on any reminder.'
            : 'Tap Le li (Taken) or Test Push Alert on any reminder.');
        break;
      case 'OPEN_CAREGIVER':
        nextScreen = 'caregiver';
        navigationHint =
          navigationHint || 'View caregiver adherence logs or update contacts.';
        break;
      case 'OPEN_HOME':
        nextScreen = 'home';
        break;
      case 'CREATE_REMINDER':
        if (decision.reminderDraft) {
          const item: ReminderItem = {
            id: `rem-${Date.now()}`,
            title: decision.reminderDraft.medicineName,
            medicineName: decision.reminderDraft.medicineName,
            dosageNote: `1 dose ${decision.reminderDraft.relationToMeal}`,
            time24: decision.reminderDraft.time24,
            timeLabel: decision.reminderDraft.timeLabel,
            relationToMeal: decision.reminderDraft.relationToMeal,
            type: 'medication',
            active: true,
            daysRemaining: 14,
          };
          await saveReminder(item);
          this.onRemindersUpdated?.();
          nextScreen = 'reminders';
        }
        break;
      case 'SCHEDULE_CHECKIN': {
        const isEn = activeLang === 'en-IN';
        const checkIn: ReminderItem = {
          id: `checkin-${Date.now()}`,
          title: 'Next-Day Symptom Check-in',
          medicineName: isEn
            ? 'How are your symptoms feeling today?'
            : 'Aapki khaansi ab kaisi hai?',
          dosageNote: `Follow-up for ${decision.checkInTopic || 'symptoms'}`,
          time24: '09:00',
          timeLabel: 'Tomorrow 9:00 AM',
          type: 'checkin',
          active: true,
        };
        await saveReminder(checkIn);
        this.onRemindersUpdated?.();
        nextScreen = 'reminders';
        break;
      }
      case 'MARK_TAKEN':
        if (this.memory.activeDoseAlert) {
          await this.markDoseTaken(this.memory.activeDoseAlert, true);
        }
        nextScreen = 'reminders';
        break;
      case 'SNOOZE_REMINDER':
        if (this.memory.activeDoseAlert) {
          await this.snoozeDose(this.memory.activeDoseAlert, true);
        }
        nextScreen = 'reminders';
        break;
      default:
        if (decision.intent === 'TRIAGE') {
          nextScreen = 'triage';
        }
        break;
    }

    this.emit({
      lastIntent: decision.intent,
      screen: nextScreen,
      triageSession: this.memory.triage ? { ...this.memory.triage } : null,
      emergencyReason: decision.emergencyReason || null,
      lastSpokenResponse: decision.spokenResponse,
      navigationHint,
      llmActive,
    });

    this.transitionToSpeaking(
      decision.spokenResponse,
      decision.action === 'NONE' ? 'Idle' : 'Action'
    );
  }

  handleMedicineScanResult(scan: MedicineScanResult): void {
    this.memory.lastScan = scan;
    this.memory.awaitingScanReminderConfirm = scan.legible;
    const spoken = scan.legible
      ? `${scan.spokenSummary} Set reminder?`
      : scan.spokenSummary;

    this.emit({
      screen: 'medicine_result',
      lastMedicineScan: scan,
      lastSpokenResponse: spoken,
      lastIntent: 'SCAN',
    });
    this.transitionToSpeaking(spoken, 'Action');
  }

  async createReminderFromScan(scan: MedicineScanResult): Promise<void> {
    const item: ReminderItem = {
      id: `rem-${Date.now()}`,
      title: scan.medicineName,
      medicineName: scan.medicineName,
      dosageNote: scan.dosageInstruction,
      time24: scan.suggestedTime || '09:00',
      timeLabel: scan.suggestedTime === '21:00' ? '9:00 PM' : '9:00 AM',
      relationToMeal: 'after food',
      type: 'medication',
      active: true,
      daysRemaining: 10,
    };
    await saveReminder(item);
    this.onRemindersUpdated?.();
    const msg = `Reminder set for ${item.medicineName} at ${item.timeLabel}.`;
    this.emit({
      screen: 'reminders',
      lastSpokenResponse: msg,
    });
    this.transitionToSpeaking(msg, 'Action');
  }

  async triggerDoseAlert(reminder: ReminderItem): Promise<void> {
    const updated: ReminderItem = {
      ...reminder,
      unconfirmedSince: Date.now(),
      nudgeSent: false,
    };
    await saveReminder(updated);
    this.memory.activeDoseAlert = updated;
    const isEn = this.snapshot.language === 'en-IN';
    const spoken =
      reminder.type === 'checkin'
        ? isEn
          ? 'How are your symptoms feeling today?'
          : 'Aapki khaansi ab kaisi hai?'
        : isEn
          ? `It is time for your ${reminder.title}.`
          : `${reminder.title} ka time ho gaya hai.`;

    await triggerReminderNotification(updated, spoken);
    this.emit({
      screen: 'dose_alert',
      activeDoseAlert: updated,
      lastSpokenResponse: spoken,
    });
    this.transitionToSpeaking(spoken, 'Action');
    this.onRemindersUpdated?.();
  }

  async markDoseTaken(reminder: ReminderItem, silent = false): Promise<void> {
    const updated: ReminderItem = {
      ...reminder,
      lastTakenAt: Date.now(),
      unconfirmedSince: undefined,
      snoozedUntil: undefined,
      nudgeSent: false,
    };
    await saveReminder(updated);
    await addCaregiverLog({
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      reminderId: reminder.id,
      medicineName: reminder.medicineName,
      scheduledTime: reminder.timeLabel,
      status: 'taken',
      note: 'Confirmed by user (Le li)',
    });
    this.memory.activeDoseAlert = null;
    this.onRemindersUpdated?.();
    if (!silent) {
      const msg =
        this.snapshot.language === 'en-IN'
          ? `Great! Marked ${reminder.title} as taken.`
          : `Shabaash! ${reminder.title} taken mark kar diya hai.`;
      this.emit({
        screen: 'reminders',
        activeDoseAlert: null,
        lastSpokenResponse: msg,
      });
      this.transitionToSpeaking(msg, 'Action');
    } else {
      this.emit({ activeDoseAlert: null });
    }
  }

  async snoozeDose(reminder: ReminderItem, silent = false): Promise<void> {
    const updated: ReminderItem = {
      ...reminder,
      snoozedUntil: Date.now() + 10 * 60 * 1000,
    };
    await saveReminder(updated);
    await addCaregiverLog({
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      reminderId: reminder.id,
      medicineName: reminder.medicineName,
      scheduledTime: reminder.timeLabel,
      status: 'snoozed',
      note: 'Snoozed for 10 minutes',
    });
    this.memory.activeDoseAlert = null;
    this.onRemindersUpdated?.();
    if (!silent) {
      const msg =
        this.snapshot.language === 'en-IN'
          ? 'Okay, I will remind you again in 10 minutes.'
          : 'Theek hai, 10 minute baad phir yaad dilaunga.';
      this.emit({
        screen: 'reminders',
        activeDoseAlert: null,
        lastSpokenResponse: msg,
      });
      this.transitionToSpeaking(msg, 'Action');
    } else {
      this.emit({ activeDoseAlert: null });
    }
  }

  async simulateMissedDoseNudge(reminder: ReminderItem): Promise<void> {
    await addCaregiverLog({
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      reminderId: reminder.id,
      medicineName: reminder.medicineName,
      scheduledTime: reminder.timeLabel,
      status: 'missed',
      note: 'Unconfirmed after 30 minutes — follow-up nudge sent & logged for caregiver',
    });
    await triggerReminderNotification(
      reminder,
      `Gentle nudge: ${reminder.title} was missed 30 minutes ago.`
    );
    this.onRemindersUpdated?.();
    const msg = `${reminder.title} 30 minute se pending hai. Caregiver log update kar diya hai.`;
    this.emit({
      screen: 'caregiver',
      lastSpokenResponse: msg,
    });
    this.transitionToSpeaking(msg, 'Action');
  }

  private transitionToSpeaking(
    text: string,
    afterState: 'Idle' | 'Action'
  ): void {
    this.emit({ state: 'Speaking', lastSpokenResponse: text });
    speakText(
      text,
      this.snapshot.language,
      () => {
        if (this.snapshot.state === 'Speaking') {
          this.emit({ state: afterState });
        }
      },
      this.wisprConfig.groqApiKey,
      (ttsEngine, ttsNote) => {
        this.emit({ ttsEngine, ttsNote });
      },
      this.wisprConfig.geminiApiKey,
      this.wisprConfig.ttsMode || 'auto_3tier'
    );
  }
}

export const orchestrator = new VoiceOrchestrator();
