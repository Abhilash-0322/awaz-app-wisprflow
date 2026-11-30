import { Loader2, Mic, MicOff, Volume2 } from 'lucide-react';
import type { OrchestratorState, SupportedLanguage } from '../types';
import { UI_STRINGS } from './i18n';

interface MicButtonProps {
  state: OrchestratorState;
  language: SupportedLanguage;
  noiseDb: number;
  onClick: () => void;
}

export function MicButton({ state, language, noiseDb, onClick }: MicButtonProps) {
  void noiseDb; // kept for DEBUG status line below
  const t = UI_STRINGS[language] || UI_STRINGS['en-IN'];
  const isListening = state === 'Listening';
  const isProcessing = state === 'Processing';
  const isSpeaking = state === 'Speaking';

  const bgClass = isListening
    ? 'bg-[#DC2626] mic-pulse-listening'
    : isProcessing
      ? 'bg-[#D97706]'
      : isSpeaking
        ? 'bg-[#059669] mic-pulse-speaking'
        : 'bg-[#0B6E75] hover:bg-[#074E53] mic-pulse-idle';

  const statusLabel = isListening
    ? t.micListening
    : isProcessing
      ? t.micProcessing
      : isSpeaking
        ? t.micSpeaking
        : t.micTapSpeak;

  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <button
        type="button"
        onClick={onClick}
        aria-label={statusLabel}
        style={{ width: '120px', height: '120px' }}
        className={`relative flex items-center justify-center rounded-full text-white shadow-xl transition-colors focus:outline-none focus:ring-4 focus:ring-[#0B6E75]/40 cursor-pointer ${bgClass}`}
      >
        {isProcessing ? (
          <Loader2 className="h-12 w-12 animate-spin" strokeWidth={2.5} />
        ) : isSpeaking ? (
          <Volume2 className="h-12 w-12" strokeWidth={2.5} />
        ) : isListening ? (
          <MicOff className="h-12 w-12" strokeWidth={2.5} />
        ) : (
          <Mic className="h-12 w-12" strokeWidth={2.5} />
        )}
      </button>

      <div className="text-center">
        <p className="text-base font-bold tracking-tight text-[#0F2426]">
          {statusLabel}
        </p>
        {/* DEBUG: State & Room Noise telemetry
        <p className="text-xs font-medium text-[#4A6B6E]">
          {t.stateLabel}: <span className="font-semibold text-[#0B6E75]">{state}</span> •{' '}
          {t.roomNoise}: {noiseDb} dB
        </p>
        */}
      </div>
    </div>
  );
}
