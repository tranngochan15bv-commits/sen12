import { DEFAULT_SETTINGS } from '../data/seedData';
import type { ErrorRecord, MethodLibraryItem, UserSettings } from '../types/sen';

const LEGACY_KEYS = {
  records: 'sen_records_v1',
  methods: 'sen_methods_v1',
  settings: 'sen_settings_v1',
  migratedFlag: 'sen_legacy_migrated_v1',
};

export interface LegacyNotebookData {
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
  settings: UserSettings;
}

export function hasLegacyLocalData(): boolean {
  try {
    if (localStorage.getItem(LEGACY_KEYS.migratedFlag) === 'true') {
      return false;
    }
    const rawRecords = localStorage.getItem(LEGACY_KEYS.records);
    if (!rawRecords) return false;
    const parsed = JSON.parse(rawRecords) as unknown;
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

export function readLegacyLocalData(): LegacyNotebookData | null {
  try {
    const rawRecords = localStorage.getItem(LEGACY_KEYS.records);
    const rawMethods = localStorage.getItem(LEGACY_KEYS.methods);
    const rawSettings = localStorage.getItem(LEGACY_KEYS.settings);
    if (!rawRecords) return null;
    const records = JSON.parse(rawRecords) as ErrorRecord[];
    const methods = rawMethods ? (JSON.parse(rawMethods) as MethodLibraryItem[]) : [];
    const settings: UserSettings = rawSettings
      ? { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) }
      : DEFAULT_SETTINGS;
    return { records, methods, settings };
  } catch {
    return null;
  }
}

export function markLegacyLocalDataMigrated(): void {
  try {
    localStorage.setItem(LEGACY_KEYS.migratedFlag, 'true');
  } catch {
    // ignore storage errors
  }
}
