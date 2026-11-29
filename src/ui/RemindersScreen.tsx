import { Bell, BellRing, CheckCircle2, Clock, PackageCheck, Trash2 } from 'lucide-react';
import type { ReminderItem } from '../types';

interface RemindersScreenProps {
  reminders: ReminderItem[];
  notifPermission: NotificationPermission | 'unsupported';
  onEnableNotifications: () => void;
  onTriggerAlert: (item: ReminderItem) => void;
  onMarkTaken: (item: ReminderItem) => void;
  onSnooze: (item: ReminderItem) => void;
  onSimulateMissed: (item: ReminderItem) => void;
  onDelete: (id: string) => void;
}

export function RemindersScreen({
  reminders,
  notifPermission,
  onEnableNotifications,
  onTriggerAlert,
  onMarkTaken,
  onSnooze,
  onSimulateMissed,
  onDelete,
}: RemindersScreenProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-[#0F2426]">
          Medicines & Check-ins
        </h2>
        {notifPermission !== 'granted' && (
          <button
            type="button"
            onClick={onEnableNotifications}
            className="flex items-center gap-1.5 rounded-full bg-[#0B6E75] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm"
          >
            <Bell className="h-3.5 w-3.5" />
            Enable Push Alerts
          </button>
        )}
      </div>

      {reminders.map((item) => {
        const isRefillLow =
          item.type === 'medication' &&
          typeof item.daysRemaining === 'number' &&
          item.daysRemaining <= 3;

        return (
          <div
            key={item.id}
            className="rounded-3xl border border-[#CBE0E2] bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#E6F4F5] px-2.5 py-0.5 text-xs font-bold text-[#0B6E75]">
                    {item.timeLabel}
                  </span>
                  {item.type === 'checkin' && (
                    <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-bold text-[#92400E]">
                      Symptom Check-in
                    </span>
                  )}
                  {isRefillLow && (
                    <span className="flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-bold text-[#991B1B]">
                      <PackageCheck className="h-3 w-3" />
                      {item.daysRemaining}d Refill Left
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-base font-extrabold text-[#0F2426]">
                  {item.medicineName}
                </h3>
                <p className="text-sm font-medium text-[#4A6B6E]">
                  {item.dosageNote}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                className="rounded-full p-2 text-[#4A6B6E] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                aria-label={`Delete ${item.title}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onMarkTaken(item)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-3 py-2 text-sm font-bold text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Le li (Taken)
              </button>
              <button
                type="button"
                onClick={() => onSnooze(item)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE0E2] bg-[#F4F9FA] px-3 py-2 text-sm font-bold text-[#0F2426]"
              >
                <Clock className="h-4 w-4" />
                10 min baad
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-[#EDF4F5] pt-2 text-xs">
              <button
                type="button"
                onClick={() => onTriggerAlert(item)}
                className="flex items-center gap-1 font-bold text-[#0B6E75] hover:underline"
              >
                <BellRing className="h-3.5 w-3.5" />
                Test Push Alert
              </button>
              <button
                type="button"
                onClick={() => onSimulateMissed(item)}
                className="font-semibold text-[#B45309] hover:underline"
              >
                Simulate 30m Missed Nudge
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
