import type { ReminderItem } from '../types';

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch {
    return null;
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return await Notification.requestPermission();
}

export async function triggerReminderNotification(
  reminder: ReminderItem,
  customBody?: string
): Promise<void> {
  const body =
    customBody ||
    (reminder.type === 'checkin'
      ? 'Aapki khaansi ab kaisi hai? Tap to reply by voice.'
      : reminder.type === 'refill'
        ? `${reminder.medicineName} ke sirf ${reminder.daysRemaining ?? 2} din ki goli bachi hai. Refill karwa lein.`
        : `${reminder.medicineName} ka time ho gaya hai.`);

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }

  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg && 'showNotification' in reg) {
    await reg.showNotification('Awaaz Health', {
      body,
      icon: '/icons/icon-192.svg',
      badge: '/icons/icon-192.svg',
      requireInteraction: true,
      data: {
        reminderId: reminder.id,
        spokenText: body,
        type: reminder.type,
      },
      actions:
        reminder.type === 'medication'
          ? [
              { action: 'taken', title: 'Le li (Taken)' },
              { action: 'snooze', title: '10 min baad' },
            ]
          : undefined,
    } as NotificationOptions);
  } else {
    new Notification('Awaaz Health', {
      body,
      icon: '/icons/icon-192.svg',
    });
  }
}
