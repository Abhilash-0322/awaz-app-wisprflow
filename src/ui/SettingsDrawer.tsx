import { ClipboardList, KeyRound, Save, UserCheck, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import type { CaregiverLog, TtsMode, UserProfile, WisprConfig } from '../types';

interface SettingsDrawerProps {
  profile: UserProfile;
  wisprConfig: WisprConfig;
  caregiverLogs: CaregiverLog[];
  onSaveProfile: (profile: UserProfile) => void;
  onSaveWisprConfig: (config: WisprConfig) => void;
  onClose: () => void;
}

export function SettingsDrawer({
  profile,
  wisprConfig,
  caregiverLogs,
  onSaveProfile,
  onSaveWisprConfig,
  onClose,
}: SettingsDrawerProps) {
  const [draftProfile, setDraftProfile] = useState<UserProfile>(profile);
  const [draftWispr, setDraftWispr] = useState<WisprConfig>(wisprConfig);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = () => {
    onSaveProfile(draftProfile);
    onSaveWisprConfig(draftWispr);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2000);
  };

  return (
    <section className="space-y-4 rounded-3xl border border-[#CBE0E2] bg-white p-5 shadow-md">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-[#0F2426]">
          Caregiver Log & Wispr Flow
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-[#EDF4F5] p-2 text-[#0F2426]"
          aria-label="Close settings"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Caregiver Missed-Dose & Adherence Log */}
      <div className="rounded-2xl border border-[#E2EEF0] bg-[#F4F9FA] p-3.5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B6E75]">
          <ClipboardList className="h-4 w-4" />
          Caregiver Adherence Log
        </h3>
        {caregiverLogs.length === 0 ? (
          <p className="mt-2 text-xs font-medium text-[#4A6B6E]">
            No dose events logged yet. Confirm or simulate a reminder to see caregiver logs.
          </p>
        ) : (
          <ul className="mt-2 space-y-2 max-h-44 overflow-y-auto">
            {caregiverLogs.map((log) => (
              <li
                key={log.id}
                className="rounded-xl bg-white p-2.5 text-xs border border-[#E2EEF0]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0F2426]">
                    {log.medicineName} ({log.scheduledTime})
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                      log.status === 'taken'
                        ? 'bg-[#D1FAE5] text-[#065F46]'
                        : log.status === 'missed'
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
                <p className="mt-1 text-[#4A6B6E]">{log.note}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Saved Doctor & Emergency Contacts */}
      <div className="space-y-2.5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F2426]">
          <UserCheck className="h-4 w-4 text-[#0B6E75]" />
          Saved Emergency Contacts
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={draftProfile.doctorName}
            onChange={(e) =>
              setDraftProfile({ ...draftProfile, doctorName: e.target.value })
            }
            placeholder="Doctor Name"
            className="rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
          />
          <input
            type="tel"
            value={draftProfile.doctorPhone}
            onChange={(e) =>
              setDraftProfile({ ...draftProfile, doctorPhone: e.target.value })
            }
            placeholder="Doctor Phone"
            className="rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={draftProfile.emergencyContactName}
            onChange={(e) =>
              setDraftProfile({
                ...draftProfile,
                emergencyContactName: e.target.value,
              })
            }
            placeholder="Caregiver Name"
            className="rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
          />
          <input
            type="tel"
            value={draftProfile.emergencyContactPhone}
            onChange={(e) =>
              setDraftProfile({
                ...draftProfile,
                emergencyContactPhone: e.target.value,
              })
            }
            placeholder="Caregiver Phone"
            className="rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Voice Output (TTS) Selector */}
      <div className="space-y-2 border-t border-[#E2EEF0] pt-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F2426]">
          <Volume2 className="h-4 w-4 text-[#0B6E75]" />
          Voice Output (TTS Mode)
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              {
                mode: 'auto_3tier' as TtsMode,
                title: '3-Tier Voice',
                sub: 'Gemini Live → Groq → Browser',
              },
              {
                mode: 'browser_only' as TtsMode,
                title: 'Browser TTS Only',
                sub: 'Offline / zero API calls',
              },
            ] as const
          ).map((opt) => {
            const active = (draftWispr.ttsMode || 'auto_3tier') === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => {
                  const next = { ...draftWispr, ttsMode: opt.mode };
                  setDraftWispr(next);
                  onSaveWisprConfig(next);
                }}
                className={`rounded-2xl border-2 p-3 text-left transition-colors ${
                  active
                    ? 'border-[#0B6E75] bg-[#E6F4F5] text-[#0B6E75]'
                    : 'border-[#E2EEF0] bg-[#F4F9FA] text-[#0F2426] hover:border-[#0B6E75]/40'
                }`}
              >
                <p className="text-xs font-extrabold">{opt.title}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[#4A6B6E]">
                  {opt.sub}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Wispr Flow & Groq Whisper API Configuration */}
      <div className="space-y-2.5 border-t border-[#E2EEF0] pt-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F2426]">
          <KeyRound className="h-4 w-4 text-[#0B6E75]" />
          Voice STT Waterfall (Wispr Flow → Groq Whisper → Web Speech)
        </h3>
        <p className="text-xs text-[#4A6B6E]">
          Tier 1: Wispr Flow API key. Tier 2: Groq Whisper (whisper-large-v3-turbo) if Wispr is unavailable. Tier 3: Browser Web Speech API fallback.
        </p>
        <input
          type="password"
          value={draftWispr.apiKey}
          onChange={(e) =>
            setDraftWispr({ ...draftWispr, apiKey: e.target.value })
          }
          placeholder="Tier 1: Wispr Flow API Key (Bearer token)"
          className="w-full rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
        />
        <input
          type="password"
          value={draftWispr.groqApiKey}
          onChange={(e) =>
            setDraftWispr({ ...draftWispr, groqApiKey: e.target.value })
          }
          placeholder="Tier 2: Groq API Key (gsk_...)"
          className="w-full rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
        />
        <input
          type="password"
          value={draftWispr.geminiApiKey}
          onChange={(e) =>
            setDraftWispr({ ...draftWispr, geminiApiKey: e.target.value })
          }
          placeholder="Tier 1 TTS: Gemini API Key (AQ...)"
          className="w-full rounded-xl border border-[#CBE0E2] px-3 py-2 text-sm"
        />
        <input
          type="url"
          value={draftWispr.endpoint}
          onChange={(e) =>
            setDraftWispr({ ...draftWispr, endpoint: e.target.value })
          }
          placeholder="Wispr Flow REST Endpoint"
          className="w-full rounded-xl border border-[#CBE0E2] px-3 py-2 text-xs text-[#4A6B6E]"
        />
      </div>

      <button
        type="button"
        onClick={handleSave}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B6E75] px-4 py-3 text-sm font-bold text-white"
      >
        <Save className="h-4 w-4" />
        {savedBanner ? 'Saved to IndexedDB!' : 'Save Settings'}
      </button>
    </section>
  );
}
