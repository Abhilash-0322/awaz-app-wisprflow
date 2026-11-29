import { ChevronDown, ChevronUp, Sparkles, Wand2 } from 'lucide-react';
import { useState } from 'react';
import type { OrchestratorSnapshot } from '../types';

interface VoiceDemoBarProps {
  snapshot: OrchestratorSnapshot;
  onRunScenario: (
    text: string,
    opts?: { confidence?: number; noiseDb?: number }
  ) => void;
}

const SCENARIOS: Array<{
  label: string;
  tag: string;
  text: string;
  confidence?: number;
  noiseDb?: number;
}> = [
  {
    label: 'What can you do in this app?',
    tag: 'Intro Guide',
    text: 'Namaste, what can you do in this app?',
  },
  {
    label: 'Chest heaviness + saans phool rahi',
    tag: 'Red Flag',
    text: 'Kal raat se chest mein heavy lag raha hai aur saans phool rahi hai',
  },
  {
    label: 'Halki khaansi & gale mein kharaash',
    tag: 'Triage',
    text: 'Do din se halki khaansi aur gale mein kharaash hai',
  },
  {
    label: 'Subah... nahi shaam 8 baje BP ki goli',
    tag: 'Self-Correction',
    text: 'Subah... nahi shaam 8 baje BP ki goli remind karna',
  },
  {
    label: 'Noisy / unclear speech recovery',
    tag: 'Recovery',
    text: 'Mujhe... dard hai',
    confidence: 0.52,
    noiseDb: 78,
  },
  {
    label: 'Yeh dawai kis kaam ki hai?',
    tag: 'Scan Rx',
    text: 'Yeh dawai kis kaam ki hai?',
  },
];

export function VoiceDemoBar({ snapshot, onRunScenario }: VoiceDemoBarProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-[#CBE0E2] bg-white/90 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0B6E75]">
          <Wand2 className="h-4 w-4" />
          Wispr Flow Pipeline & Quick Voice Demos
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-[#4A6B6E]" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[#4A6B6E]" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-[#E2EEF0] px-4 py-3">
          {snapshot.appliedCorrections.length > 0 && (
            <div className="rounded-xl bg-[#E6F4F5] p-2.5 text-xs">
              <p className="font-bold text-[#0B6E75]">
                Wispr Voice Correction Applied:
              </p>
              <p className="mt-0.5 text-[#0F2426]">
                Raw: <span className="italic">"{snapshot.lastUserTranscript}"</span>
              </p>
              <p className="text-[#0F2426]">
                Cleaned: <span className="font-bold">"{snapshot.lastCleanedTranscript}"</span>
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {snapshot.appliedCorrections.map((c, idx) => (
                  <span
                    key={idx}
                    className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0B6E75]"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#4A6B6E]">
              <Sparkles className="h-3 w-3 text-[#D97706]" />
              Tap to Simulate Spoken Voice Flow
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SCENARIOS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() =>
                    onRunScenario(s.text, {
                      confidence: s.confidence,
                      noiseDb: s.noiseDb,
                    })
                  }
                  className="rounded-xl border border-[#CBE0E2] bg-[#F4F9FA] px-2.5 py-1.5 text-left text-xs font-semibold text-[#0F2426] hover:bg-[#E6F4F5]"
                >
                  <span className="mr-1.5 rounded bg-[#0B6E75] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {s.tag}
                  </span>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
