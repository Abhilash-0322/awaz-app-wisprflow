import type { CaregiverLog, ReminderItem, UserProfile, WisprConfig } from '../types';

const DB_NAME = 'awaaz_health_db';
const DB_VERSION = 1;

const STORES = {
  REMINDERS: 'reminders',
  LOGS: 'caregiver_logs',
  META: 'meta',
} as const;

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Ramesh Ji',
  ageGroup: '55+',
  preferredLanguage: 'en-IN',
  doctorName: 'Dr. Sharma (Apollo Clinic)',
  doctorPhone: '+919876543210',
  emergencyContactName: 'Priya (Daughter)',
  emergencyContactPhone: '+919811223344',
  firstLaunchDone: false,
};

export const DEFAULT_WISPR_CONFIG: WisprConfig = {
  apiKey: '',
  endpoint: 'https://platform-api.wisprflow.ai/api/v1/dash/api',
  useWebSocket: false,
  groqApiKey: (import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '',
  geminiApiKey: (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '',
  ttsMode: 'auto_3tier',
  llmApiKey: '',
  llmEndpoint: 'https://api.groq.com/openai/v1/chat/completions',
  llmModel: 'openai/gpt-oss-120b',
};

const SEED_REMINDERS: ReminderItem[] = [
  {
    id: 'rem-bp-morning',
    title: 'BP Tablet',
    medicineName: 'Amlodipine 5mg (BP ki goli)',
    dosageNote: '1 tablet after breakfast',
    time24: '08:00',
    timeLabel: '8:00 AM',
    relationToMeal: 'after breakfast',
    type: 'medication',
    active: true,
    daysRemaining: 6,
  },
  {
    id: 'rem-sugar-night',
    title: 'Sugar Tablet',
    medicineName: 'Metformin 500mg (Sugar ki goli)',
    dosageNote: '1 tablet after dinner',
    time24: '20:30',
    timeLabel: '8:30 PM',
    relationToMeal: 'after dinner',
    type: 'medication',
    active: true,
    daysRemaining: 2,
  },
];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.REMINDERS)) {
        db.createObjectStore(STORES.REMINDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.LOGS)) {
        db.createObjectStore(STORES.LOGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getReminders(): Promise<ReminderItem[]> {
  try {
    const list = await withStore<ReminderItem[]>(STORES.REMINDERS, 'readonly', (s) =>
      s.getAll()
    );
    if (list.length === 0) {
      for (const item of SEED_REMINDERS) {
        await saveReminder(item);
      }
      return SEED_REMINDERS;
    }
    return list.sort((a, b) => a.time24.localeCompare(b.time24));
  } catch {
    return SEED_REMINDERS;
  }
}

export async function saveReminder(item: ReminderItem): Promise<void> {
  try {
    await withStore(STORES.REMINDERS, 'readwrite', (s) => s.put(item));
  } catch {
    // ignore in non-IDB test environments
  }
}

export async function deleteReminder(id: string): Promise<void> {
  try {
    await withStore(STORES.REMINDERS, 'readwrite', (s) => s.delete(id));
  } catch {
    // ignore
  }
}

export async function getCaregiverLogs(): Promise<CaregiverLog[]> {
  try {
    const logs = await withStore<CaregiverLog[]>(STORES.LOGS, 'readonly', (s) =>
      s.getAll()
    );
    return logs.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

export async function addCaregiverLog(log: CaregiverLog): Promise<void> {
  try {
    await withStore(STORES.LOGS, 'readwrite', (s) => s.put(log));
  } catch {
    // ignore
  }
}

export async function getUserProfile(): Promise<UserProfile> {
  try {
    const row = await withStore<{ key: string; value: UserProfile } | undefined>(
      STORES.META,
      'readonly',
      (s) => s.get('profile')
    );
    return row?.value || DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  try {
    await withStore(STORES.META, 'readwrite', (s) =>
      s.put({ key: 'profile', value: profile })
    );
  } catch {
    // ignore
  }
}

export async function getWisprConfig(): Promise<WisprConfig> {
  try {
    const row = await withStore<{ key: string; value: Partial<WisprConfig> } | undefined>(
      STORES.META,
      'readonly',
      (s) => s.get('wispr_config')
    );
    const saved = row?.value;
    return {
      ...DEFAULT_WISPR_CONFIG,
      ...saved,
      groqApiKey: saved?.groqApiKey || DEFAULT_WISPR_CONFIG.groqApiKey,
      geminiApiKey: saved?.geminiApiKey || DEFAULT_WISPR_CONFIG.geminiApiKey,
      ttsMode: saved?.ttsMode || 'auto_3tier',
    };
  } catch {
    return DEFAULT_WISPR_CONFIG;
  }
}

export async function saveWisprConfig(config: WisprConfig): Promise<void> {
  try {
    await withStore(STORES.META, 'readwrite', (s) =>
      s.put({ key: 'wispr_config', value: config })
    );
  } catch {
    // ignore
  }
}
