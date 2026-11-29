import { AlertTriangle, PhoneCall, ShieldAlert, UserCheck } from 'lucide-react';
import type { UserProfile } from '../types';

interface EmergencyCardProps {
  reason: string | null;
  profile: UserProfile;
  onDismiss: () => void;
}

export function EmergencyCard({ reason, profile, onDismiss }: EmergencyCardProps) {
  return (
    <section
      aria-label="Urgent Medical Alert"
      className="rounded-3xl border-4 border-[#DC2626] bg-[#FEF2F2] p-5 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#DC2626] text-white">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <div>
          <span className="inline-block rounded-full bg-[#DC2626] px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
            Urgent Red Flag
          </span>
          <h2 className="mt-1 text-xl font-extrabold text-[#7F1D1D]">
            Needs Urgent Medical Care
          </h2>
          <p className="mt-1 text-sm font-semibold text-[#991B1B]">
            {reason || 'Chest heaviness with breathlessness detected. Please do not wait.'}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        <a
          href="tel:108"
          className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-[#DC2626] px-5 py-4 text-lg font-extrabold text-white shadow-md active:scale-[0.99]"
        >
          <PhoneCall className="h-6 w-6" />
          Call 108 Ambulance
        </a>

        <a
          href={`tel:${profile.doctorPhone}`}
          className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl border-2 border-[#0B6E75] bg-white px-5 py-3.5 text-base font-bold text-[#0B6E75] shadow-sm active:scale-[0.99]"
        >
          <ShieldAlert className="h-5 w-5" />
          Call {profile.doctorName}
        </a>

        <a
          href={`tel:${profile.emergencyContactPhone}`}
          className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl border-2 border-[#991B1B]/30 bg-white px-5 py-3.5 text-base font-bold text-[#7F1D1D] shadow-sm active:scale-[0.99]"
        >
          <UserCheck className="h-5 w-5" />
          Call {profile.emergencyContactName}
        </a>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        className="mt-4 w-full rounded-xl py-2.5 text-sm font-semibold text-[#7F1D1D] underline"
      >
        Back to Home
      </button>
    </section>
  );
}
