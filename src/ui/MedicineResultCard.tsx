import { AlertCircle, BellPlus, Pill, Volume2 } from 'lucide-react';
import type { MedicineScanResult } from '../types';

interface MedicineResultCardProps {
  scan: MedicineScanResult;
  onReplayAudio: () => void;
  onSetReminder: () => void;
  onBack: () => void;
}

export function MedicineResultCard({
  scan,
  onReplayAudio,
  onSetReminder,
  onBack,
}: MedicineResultCardProps) {
  return (
    <section
      className={`rounded-3xl border-2 p-5 shadow-md ${
        scan.legible
          ? 'border-[#0B6E75] bg-white'
          : 'border-[#D97706] bg-[#FFFBEB]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white ${
            scan.legible ? 'bg-[#0B6E75]' : 'bg-[#D97706]'
          }`}
        >
          {scan.legible ? (
            <Pill className="h-6 w-6" />
          ) : (
            <AlertCircle className="h-6 w-6" />
          )}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[#4A6B6E]">
              {scan.legible ? 'Verified Strip Info' : 'Safety Guardrail'}
            </span>
            {scan.ocrSource && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  scan.ocrSource === 'tesseract+gpt-oss-120b'
                    ? 'bg-[#D1FAE5] text-[#065F46]'
                    : scan.ocrSource === 'tesseract-fallback'
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#EDF4F5] text-[#355558]'
                }`}
              >
                {scan.ocrSource === 'tesseract+gpt-oss-120b'
                  ? 'Main: Tesseract + GPT-OSS-120B'
                  : scan.ocrSource === 'tesseract-fallback'
                    ? 'Fallback: Tesseract Local'
                    : 'Demo Strip'}
              </span>
            )}
          </div>
          <h2 className="text-xl font-extrabold text-[#0F2426]">
            {scan.medicineName}
          </h2>
        </div>
      </div>

      <div className="mt-4 space-y-2 rounded-2xl bg-[#F4F9FA] p-4 text-base text-[#0F2426]">
        <p>
          <span className="font-bold">Use:</span> {scan.purpose}
        </p>
        <p>
          <span className="font-bold">Guidance:</span> {scan.dosageInstruction}
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <button
          type="button"
          onClick={onReplayAudio}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#0B6E75] bg-[#E6F4F5] px-4 py-3 text-base font-bold text-[#0B6E75]"
        >
          <Volume2 className="h-5 w-5" />
          Replay Audio
        </button>

        {scan.legible && (
          <button
            type="button"
            onClick={onSetReminder}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B6E75] px-4 py-3 text-base font-bold text-white shadow-sm"
          >
            <BellPlus className="h-5 w-5" />
            Set Reminder?
          </button>
        )}

        <button
          type="button"
          onClick={onBack}
          className="py-2 text-sm font-semibold text-[#4A6B6E] underline"
        >
          Done
        </button>
      </div>
    </section>
  );
}
