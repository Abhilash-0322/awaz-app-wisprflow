import {
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Globe,
  HeartPulse,
  Mic,
  Moon,
  PhoneCall,
  Settings,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  FIRST_LAUNCH_GREETING,
  orchestrator,
} from './orchestrator/VoiceOrchestrator';
import {
  DEFAULT_PROFILE,
  DEFAULT_WISPR_CONFIG,
  deleteReminder,
  getCaregiverLogs,
  getReminders,
  getUserProfile,
  getWisprConfig,
  saveUserProfile,
  saveWisprConfig,
} from './reminders/db';
import {
  registerServiceWorker,
  requestNotificationPermission,
} from './reminders/pushManager';
import type {
  CaregiverLog,
  OrchestratorSnapshot,
  ReminderItem,
  SupportedLanguage,
  UserProfile,
  WisprConfig,
} from './types';
import { EmergencyCard } from './ui/EmergencyCard';
import { MedicineResultCard } from './ui/MedicineResultCard';
import { MicButton } from './ui/MicButton';
import { RemindersScreen } from './ui/RemindersScreen';
import { ScannerScreen } from './ui/ScannerScreen';
import { SettingsDrawer } from './ui/SettingsDrawer';
// DEBUG: import { VoiceDemoBar } from './ui/VoiceDemoBar';
import { UI_STRINGS } from './ui/i18n';

const LANGUAGES: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en-IN', label: 'English' },
  { code: 'hinglish', label: 'Hinglish' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'mr-IN', label: 'मराठी' },
];

export function App() {
  const [snap, setSnap] = useState<OrchestratorSnapshot>(() =>
    orchestrator.getSnapshot()
  );
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [wisprConfig, setWisprConfig] = useState<WisprConfig>(DEFAULT_WISPR_CONFIG);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [caregiverLogs, setCaregiverLogs] = useState<CaregiverLog[]>([]);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [greeted, setGreeted] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('awaaz_theme') === 'dark';
  });
  const t = UI_STRINGS[snap.language] || UI_STRINGS['en-IN'];
  const activeLangLabel =
    LANGUAGES.find((l) => l.code === snap.language)?.label || 'English';

  const refreshData = async () => {
    const [rems, logs] = await Promise.all([getReminders(), getCaregiverLogs()]);
    setReminders(rems);
    setCaregiverLogs(logs);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('awaaz_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const unsub = orchestrator.subscribe(setSnap);
    orchestrator.setOnRemindersUpdated(() => {
      void refreshData();
    });

    void (async () => {
      const [loadedProfile, loadedWispr] = await Promise.all([
        getUserProfile(),
        getWisprConfig(),
      ]);
      setProfile(loadedProfile);
      setWisprConfig(loadedWispr);
      orchestrator.setWisprConfig(loadedWispr);
      orchestrator.setLanguage(loadedProfile.preferredLanguage);
      await refreshData();
      await registerServiceWorker();
    })();

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_ACTION') {
        const { action, payload } = event.data as {
          action: string;
          payload?: { reminderId?: string; spokenText?: string };
        };
        if (action === 'taken' && payload?.reminderId) {
          void getReminders().then((list) => {
            const found = list.find((r) => r.id === payload.reminderId);
            if (found) void orchestrator.markDoseTaken(found);
          });
        } else if (action === 'snooze' && payload?.reminderId) {
          void getReminders().then((list) => {
            const found = list.find((r) => r.id === payload.reminderId);
            if (found) void orchestrator.snoozeDose(found);
          });
        } else if (payload?.spokenText) {
          orchestrator.replayLastAudio();
        }
      }
    };

    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      unsub();
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, []);

  const handleFirstInteractionGreeting = () => {
    if (!greeted) {
      setGreeted(true);
      orchestrator.speakGreeting();
    }
  };

  const handleMicPress = () => {
    if (!greeted) setGreeted(true);
    orchestrator.toggleMic();
  };

  const handleLanguageChange = (lang: SupportedLanguage) => {
    orchestrator.setLanguage(lang);
    const updated = { ...profile, preferredLanguage: lang };
    setProfile(updated);
    void saveUserProfile(updated);
  };

  const handleEnableNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
  };

  return (
    <div className="min-h-screen bg-[#E7F0F2] flex justify-center md:p-4 lg:p-6">
      <div className="flex min-h-screen md:min-h-[calc(100vh-3rem)] w-full max-w-[440px] md:max-w-5xl lg:max-w-6xl flex-col bg-[#F4F9FA] shadow-2xl md:rounded-3xl md:overflow-hidden md:border md:border-[#CBE0E2]">
        {/* Apollo-inspired Clinical Header */}
        <header className="sticky top-0 z-20 border-b border-[#CBE0E2] bg-white px-4 py-3 md:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B6E75] text-white shadow-sm">
                <HeartPulse className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-lg font-extrabold tracking-tight text-[#0F2426]">
                    Awaaz Health
                  </h1>
                  {/* DEBUG: Active STT pipeline badge
                  <span className="rounded-full bg-[#E6F4F5] px-2 py-0.5 text-[10px] font-bold text-[#0B6E75]">
                    {wisprConfig.apiKey.trim()
                      ? 'Wispr Flow'
                      : wisprConfig.groqApiKey.trim()
                        ? 'Groq Whisper'
                        : 'Web Speech'}
                  </span>
                  */}
                </div>
                <p className="text-[11px] font-semibold text-[#4A6B6E]">
                  {t.tagline}
                </p>
              </div>
            </div>

            {/* Desktop Horizontal Navigation */}
            <nav className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => orchestrator.navigateScreen('home')}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  snap.screen === 'home'
                    ? 'bg-[#0B6E75] text-white'
                    : 'bg-[#F4F9FA] text-[#355558] hover:bg-[#E6F4F5]'
                }`}
              >
                <Mic className="h-4 w-4" />
                {t.navHome}
              </button>
              <button
                type="button"
                onClick={() =>
                  void orchestrator.processSimulatedSpeech('Scan my medicine')
                }
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  snap.screen === 'scanner' || snap.screen === 'medicine_result'
                    ? 'bg-[#0B6E75] text-white'
                    : 'bg-[#F4F9FA] text-[#355558] hover:bg-[#E6F4F5]'
                }`}
              >
                <Camera className="h-4 w-4" />
                {t.navScan}
              </button>
              <button
                type="button"
                onClick={() => orchestrator.navigateScreen('reminders')}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  snap.screen === 'reminders' || snap.screen === 'dose_alert'
                    ? 'bg-[#0B6E75] text-white'
                    : 'bg-[#F4F9FA] text-[#355558] hover:bg-[#E6F4F5]'
                }`}
              >
                <Bell className="h-4 w-4" />
                {t.navReminders} ({reminders.length})
              </button>
            </nav>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLangMenuOpen(true)}
                aria-label="Choose Language"
                className="flex h-10 items-center gap-1.5 rounded-xl border border-[#CBE0E2] bg-[#E6F4F5] px-2.5 text-xs font-extrabold text-[#0B6E75] hover:bg-[#D5ECEE]"
              >
                <Globe className="h-4 w-4" />
                <span>{activeLangLabel}</span>
              </button>
              <a
                href="tel:108"
                aria-label="Emergency 108"
                className="flex h-10 items-center gap-1 rounded-xl bg-[#FEE2E2] px-2.5 text-xs font-extrabold text-[#DC2626]"
              >
                <PhoneCall className="h-4 w-4" />
                108
              </a>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                title={darkMode ? 'Light Mode' : 'Dark Mode'}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBE0E2] bg-[#F4F9FA] text-[#0F2426]"
              >
                {darkMode ? (
                  <Sun className="h-5 w-5 text-[#F59E0B]" />
                ) : (
                  <Moon className="h-5 w-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  orchestrator.navigateScreen(
                    snap.screen === 'caregiver' ? 'home' : 'caregiver'
                  )
                }
                aria-label="Caregiver Log and Settings"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBE0E2] bg-[#F4F9FA] text-[#0F2426]"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Area: Vertical on Mobile, Landscape 2-Column on PC */}
        <main className="flex-1 px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Left Column: Voice Command Center */}
          <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-28">
            {/* First Launch Tap-to-Greet Banner */}
            {!greeted && (
              <button
                type="button"
                onClick={handleFirstInteractionGreeting}
                className="flex w-full items-center justify-between rounded-2xl border-2 border-[#0B6E75] bg-[#E6F4F5] px-4 py-3 text-left shadow-sm"
              >
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B6E75]">
                    {t.firstLaunchTitle}
                  </p>
                  <p className="text-sm font-bold text-[#0F2426]">
                    {t.firstLaunchSub}
                  </p>
                </div>
                <Volume2 className="h-6 w-6 shrink-0 text-[#0B6E75]" />
              </button>
            )}

            {/* Spoken Response Card */}
            <div className="rounded-3xl border border-[#CBE0E2] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B6E75]">
                    {t.awaazSays}
                  </span>
                  {/* DEBUG: LLM model badge
                  {snap.llmActive && (
                    <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                      GPT-OSS-120B
                    </span>
                  )}
                  */}
                </div>
                <button
                  type="button"
                  onClick={() => orchestrator.replayLastAudio()}
                  className="flex items-center gap-1 rounded-full bg-[#E6F4F5] px-2.5 py-1 text-xs font-bold text-[#0B6E75]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {t.replay}
                </button>
              </div>
              <p className="mt-1.5 text-lg font-bold leading-snug text-[#0F2426]">
                {snap.lastSpokenResponse || FIRST_LAUNCH_GREETING}
              </p>
              {snap.navigationHint && (
                <p className="mt-2 rounded-xl bg-[#E6F4F5] px-3 py-1.5 text-xs font-bold text-[#0B6E75]">
                  {t.nextStep} {snap.navigationHint}
                </p>
              )}
              {snap.lastUserTranscript && (
                <p className="mt-2 border-t border-[#EDF4F5] pt-2 text-xs font-medium text-[#4A6B6E]">
                  {t.youSaid} "{snap.lastUserTranscript}"
                </p>
              )}
              {/* DEBUG: Live STT / LLM / TTS pipeline status strip
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#EDF4F5] pt-2 text-[10px] font-bold">
                <span className="rounded-md bg-[#EDF4F5] px-2 py-0.5 text-[#355558]">
                  STT: {snap.lastSource}
                </span>
                <span className="rounded-md bg-[#EDF4F5] px-2 py-0.5 text-[#355558]">
                  LLM: {snap.llmActive ? 'gpt-oss-120b' : 'local'}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 ${
                    snap.ttsEngine === 'groq-orpheus'
                      ? 'bg-[#D1FAE5] text-[#065F46]'
                      : 'bg-[#FEF3C7] text-[#92400E]'
                  }`}
                >
                  TTS: {snap.ttsEngine || 'web-speech'}
                  {snap.ttsNote ? ` (${snap.ttsNote})` : ''}
                </span>
              </div>
              */}
            </div>

            {/* Central 120px Pulsing Mic Button */}
            <div className="flex justify-center py-1 lg:rounded-3xl lg:border lg:border-[#CBE0E2] lg:bg-white lg:p-5 lg:shadow-sm">
              <MicButton
                state={snap.state}
                language={snap.language}
                noiseDb={snap.noiseFloorDb}
                onClick={handleMicPress}
              />
            </div>

            {/* DEBUG: Desktop Demo Bar placement
            <div className="hidden lg:block">
              <VoiceDemoBar
                snapshot={snap}
                onRunScenario={(text, opts) => {
                  if (!greeted) setGreeted(true);
                  void orchestrator.processSimulatedSpeech(text, opts);
                }}
              />
            </div>
            */}
          </div>

          {/* Right Column: Dynamic Clinical Workspace */}
          <div className="mt-4 space-y-4 lg:mt-0 lg:col-span-7">

          {/* Dynamic Voice-Triggered Screen States */}
          {snap.screen === 'emergency' && (
            <EmergencyCard
              reason={snap.emergencyReason}
              profile={profile}
              onDismiss={() => orchestrator.navigateScreen('home')}
            />
          )}

          {snap.screen === 'recovery' && snap.recoveryPrompt && (
            <section className="rounded-3xl border-2 border-[#D97706] bg-[#FFFBEB] p-5 shadow-md">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                Speech Recovery Confirmation
              </p>
              <h2 className="mt-1 text-lg font-extrabold text-[#0F2426]">
                {snap.recoveryPrompt.readbackPrompt}
              </h2>
              <div className="mt-4 flex flex-col gap-2.5">
                {snap.recoveryPrompt.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => void orchestrator.handleRecoveryOption(opt.value)}
                    className="min-h-[54px] w-full rounded-2xl border-2 border-[#0B6E75] bg-white px-4 py-3 text-base font-extrabold text-[#0B6E75] shadow-sm active:scale-[0.99]"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {snap.screen === 'triage' && snap.triageSession && (
            <section className="rounded-3xl border border-[#CBE0E2] bg-white p-5 shadow-md">
              <span className="rounded-full bg-[#E6F4F5] px-3 py-1 text-xs font-bold text-[#0B6E75]">
                Guided Symptom Check ({snap.triageSession.questionsAsked}/
                {snap.triageSession.maxQuestions})
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-[#0F2426]">
                {snap.triageSession.completed
                  ? 'Simple Home-Care Guidance'
                  : snap.triageSession.currentQuestion}
              </h2>

              {!snap.triageSession.completed ? (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      void orchestrator.processSimulatedSpeech(
                        snap.language === 'en-IN' ? 'Yes, a little bit' : 'Haan, thoda hai'
                      )
                    }
                    className="min-h-[52px] rounded-2xl bg-[#0B6E75] px-4 py-3 text-base font-bold text-white"
                  >
                    {snap.language === 'en-IN' ? 'Yes' : 'Haan (Yes)'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void orchestrator.processSimulatedSpeech(
                        snap.language === 'en-IN' ? 'No, I do not' : 'Nahi, aisa nahi hai'
                      )
                    }
                    className="min-h-[52px] rounded-2xl border-2 border-[#CBE0E2] bg-[#F4F9FA] px-4 py-3 text-base font-bold text-[#0F2426]"
                  >
                    {snap.language === 'en-IN' ? 'No' : 'Nahi (No)'}
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  <ul className="space-y-2 rounded-2xl bg-[#F4F9FA] p-3.5 text-sm font-semibold text-[#0F2426]">
                    {snap.triageSession.guidance?.map((g, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                        <span>{g}</span>
                      </li>
                    ))}
                  </ul>
                  {snap.triageSession.offerCheckIn && (
                    <button
                      type="button"
                      onClick={() =>
                        void orchestrator.processSimulatedSpeech(
                          snap.language === 'en-IN'
                            ? 'Yes, schedule a check-in for tomorrow'
                            : 'Haan, kal ka check-in laga do'
                        )
                      }
                      className="min-h-[52px] w-full rounded-2xl bg-[#0B6E75] px-4 py-3 text-base font-bold text-white"
                    >
                      Yes, Schedule Tomorrow Check-in
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {snap.screen === 'scanner' && (
            <ScannerScreen
              geminiApiKey={wisprConfig.geminiApiKey}
              onScanComplete={(res) => orchestrator.handleMedicineScanResult(res)}
              onClose={() => orchestrator.navigateScreen('home')}
            />
          )}

          {snap.screen === 'medicine_result' && snap.lastMedicineScan && (
            <MedicineResultCard
              scan={snap.lastMedicineScan}
              onReplayAudio={() => orchestrator.replayLastAudio()}
              onSetReminder={() =>
                void orchestrator.createReminderFromScan(snap.lastMedicineScan!)
              }
              onBack={() => orchestrator.navigateScreen('home')}
            />
          )}

          {snap.screen === 'dose_alert' && snap.activeDoseAlert && (
            <section className="rounded-3xl border-4 border-[#0B6E75] bg-white p-5 shadow-lg">
              <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-extrabold text-[#92400E]">
                Medicine Reminder Alert
              </span>
              <h2 className="mt-2 text-xl font-extrabold text-[#0F2426]">
                {snap.activeDoseAlert.medicineName}
              </h2>
              <p className="text-sm font-semibold text-[#4A6B6E]">
                {snap.activeDoseAlert.timeLabel} • {snap.activeDoseAlert.dosageNote}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    void orchestrator.markDoseTaken(snap.activeDoseAlert!)
                  }
                  className="flex min-h-[58px] items-center justify-center gap-2 rounded-2xl bg-[#059669] px-4 py-3 text-base font-extrabold text-white"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {snap.language === 'en-IN' ? 'Taken' : 'Le li (Taken)'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void orchestrator.snoozeDose(snap.activeDoseAlert!)
                  }
                  className="flex min-h-[58px] items-center justify-center gap-2 rounded-2xl border-2 border-[#0B6E75] bg-[#E6F4F5] px-4 py-3 text-base font-extrabold text-[#0B6E75]"
                >
                  <Clock className="h-5 w-5" />
                  {snap.language === 'en-IN' ? '10 min later' : '10 min baad'}
                </button>
              </div>
            </section>
          )}

          {snap.screen === 'reminders' && (
            <RemindersScreen
              reminders={reminders}
              notifPermission={notifPerm}
              onEnableNotifications={() => void handleEnableNotifications()}
              onTriggerAlert={(item) => void orchestrator.triggerDoseAlert(item)}
              onMarkTaken={(item) => void orchestrator.markDoseTaken(item)}
              onSnooze={(item) => void orchestrator.snoozeDose(item)}
              onSimulateMissed={(item) =>
                void orchestrator.simulateMissedDoseNudge(item)
              }
              onDelete={(id) =>
                void deleteReminder(id).then(() => refreshData())
              }
            />
          )}

          {snap.screen === 'caregiver' && (
            <SettingsDrawer
              profile={profile}
              wisprConfig={wisprConfig}
              caregiverLogs={caregiverLogs}
              onSaveProfile={(p) => {
                setProfile(p);
                void saveUserProfile(p);
              }}
              onSaveWisprConfig={(w) => {
                setWisprConfig(w);
                orchestrator.setWisprConfig(w);
                void saveWisprConfig(w);
              }}
              onClose={() => orchestrator.navigateScreen('home')}
            />
          )}

          {/* Quick Home Action Cards when on Home screen */}
          {snap.screen === 'home' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    void orchestrator.processSimulatedSpeech('Scan my medicine')
                  }
                  className="flex min-h-[96px] flex-col items-start justify-between rounded-3xl border border-[#CBE0E2] bg-white p-4 text-left shadow-sm hover:border-[#0B6E75]"
                >
                  <Camera className="h-6 w-6 text-[#0B6E75]" />
                  <div>
                    <p className="text-sm font-extrabold text-[#0F2426]">
                      {t.scanMedicine}
                    </p>
                    <p className="text-xs font-medium text-[#4A6B6E]">
                      {t.scanMedicineSub}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => orchestrator.navigateScreen('reminders')}
                  className="flex min-h-[96px] flex-col items-start justify-between rounded-3xl border border-[#CBE0E2] bg-white p-4 text-left shadow-sm hover:border-[#0B6E75]"
                >
                  <Bell className="h-6 w-6 text-[#D97706]" />
                  <div>
                    <p className="text-sm font-extrabold text-[#0F2426]">
                      {t.remindersTitle} ({reminders.length})
                    </p>
                    <p className="text-xs font-medium text-[#4A6B6E]">
                      {t.remindersSub}
                    </p>
                  </div>
                </button>
              </div>

              {/* Desktop Landscape Schedule Preview */}
              <div className="hidden lg:block rounded-3xl border border-[#CBE0E2] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between pb-3">
                  <h2 className="text-base font-extrabold text-[#0F2426]">
                    {t.todaySchedule}
                  </h2>
                  <button
                    type="button"
                    onClick={() => orchestrator.navigateScreen('reminders')}
                    className="text-xs font-bold text-[#0B6E75] hover:underline"
                  >
                    {t.manageAll}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {reminders.slice(0, 4).map((rem) => (
                    <div
                      key={rem.id}
                      className="rounded-2xl border border-[#E2EEF0] bg-[#F4F9FA] p-3.5"
                    >
                      <span className="rounded-full bg-[#E6F4F5] px-2.5 py-0.5 text-[11px] font-bold text-[#0B6E75]">
                        {rem.timeLabel}
                      </span>
                      <p className="mt-1.5 text-sm font-extrabold text-[#0F2426]">
                        {rem.medicineName}
                      </p>
                      <p className="text-xs font-medium text-[#4A6B6E]">
                        {rem.dosageNote}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* DEBUG: Mobile Demo Bar placement
          <div className="lg:hidden">
            <VoiceDemoBar
              snapshot={snap}
              onRunScenario={(text, opts) => {
                if (!greeted) setGreeted(true);
                void orchestrator.processSimulatedSpeech(text, opts);
              }}
            />
          </div>
          */}

          <p className="text-center text-[11px] font-medium text-[#4A6B6E]">
            {t.disclaimer}
          </p>
          </div>
        </main>

        {/* Bottom Navigation Bar (Mobile only) */}
        <nav className="fixed bottom-0 z-20 flex w-full max-w-[440px] border-t border-[#CBE0E2] bg-white px-4 py-2 md:hidden">
          <button
            type="button"
            onClick={() => orchestrator.navigateScreen('home')}
            className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-xs font-bold ${
              snap.screen === 'home' ? 'text-[#0B6E75]' : 'text-[#4A6B6E]'
            }`}
          >
            <Mic className="h-5 w-5" />
            {t.navHome}
          </button>
          <button
            type="button"
            onClick={() =>
              void orchestrator.processSimulatedSpeech('Scan my medicine')
            }
            className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-xs font-bold ${
              snap.screen === 'scanner' || snap.screen === 'medicine_result'
                ? 'text-[#0B6E75]'
                : 'text-[#4A6B6E]'
            }`}
          >
            <Camera className="h-5 w-5" />
            {t.navScan}
          </button>
          <button
            type="button"
            onClick={() => orchestrator.navigateScreen('reminders')}
            className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-xs font-bold ${
              snap.screen === 'reminders' || snap.screen === 'dose_alert'
                ? 'text-[#0B6E75]'
                : 'text-[#4A6B6E]'
            }`}
          >
            <Bell className="h-5 w-5" />
            {t.navReminders}
          </button>
        </nav>

        {/* Slide-over Language Selector Menu */}
        <div
          className={`fixed inset-0 z-50 transition-opacity duration-200 ${
            langMenuOpen
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
          aria-hidden={!langMenuOpen}
        >
          <div
            className="absolute inset-0 bg-[#0F2426]/45 backdrop-blur-[1px]"
            onClick={() => setLangMenuOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Select Language"
            className={`absolute right-0 top-0 flex h-full w-full max-w-[340px] flex-col bg-white p-5 shadow-2xl transition-transform duration-300 ease-out ${
              langMenuOpen ? 'translate-x-0' : 'translate-x-full'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[#E2EEF0] pb-4">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-[#0B6E75]" />
                <h2 className="text-lg font-extrabold text-[#0F2426]">
                  {t.chooseLanguage}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLangMenuOpen(false)}
                aria-label="Close language menu"
                className="rounded-full bg-[#EDF4F5] p-2 text-[#0F2426]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs font-semibold text-[#4A6B6E]">
              {t.languageHint}
            </p>

            <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
              {LANGUAGES.map((l) => {
                const active = snap.language === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      handleLanguageChange(l.code);
                      setLangMenuOpen(false);
                    }}
                    className={`flex min-h-[56px] w-full items-center justify-between rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-[#0B6E75] bg-[#E6F4F5] text-[#0B6E75]'
                        : 'border-[#E2EEF0] bg-[#F4F9FA] text-[#0F2426] hover:border-[#0B6E75]/40'
                    }`}
                  >
                    <span className="text-base font-extrabold">{l.label}</span>
                    {active && (
                      <CheckCircle2 className="h-5 w-5 text-[#0B6E75]" />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default App;
