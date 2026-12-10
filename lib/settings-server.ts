import { SETTINGS_STORE_KEY, type Settings, DEFAULT_SETTINGS, sanitizeSettings } from './settings';
import { driveGet, driveConfigured } from './drive';

export async function getSettings(): Promise<Settings> {
  if (!driveConfigured()) {
    return DEFAULT_SETTINGS;
  }
  try {
    const doc = await driveGet(SETTINGS_STORE_KEY);
    const parsed = JSON.parse(doc.value) as Partial<Settings>;
    return sanitizeSettings({ ...DEFAULT_SETTINGS, ...parsed });
  } catch {
    return DEFAULT_SETTINGS;
  }
}