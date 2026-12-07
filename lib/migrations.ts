import { type StorageAdapter } from './storage-adapter';
import type { Settings } from './settings';
import type { UserProfile } from './profile';

/**
 * Storage Migration System - Handles schema versioning and data migrations
 */

export interface Migration {
  version: number;
  description: string;
  up: (adapter: StorageAdapter) => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Initial schema - settings, profile, memory, tasks, sessions',
    up: async (adapter: StorageAdapter) => {
      // Initial schema - no migration needed
    },
  },
  {
    version: 2,
    description: 'Add voice settings and image generation settings',
    up: async (adapter: StorageAdapter) => {
      const settings = await adapter.load<Settings>('prefs/settings');
      if (settings && !('voiceName' in settings)) {
        const updated = {
          ...settings,
          voiceName: undefined,
          voiceRate: 1,
          voicePitch: 1,
          voiceVolume: 1,
          voiceEngineV2: 'browser',
          imageSize: '1024x1024',
          imageSteps: 30,
          pushNotifications: false,
        } as Settings;
        await adapter.save('prefs/settings', updated);
      }
    },
  },
  {
    version: 3,
    description: 'Add notification settings and backup metadata',
    up: async (adapter: StorageAdapter) => {
      // No data migration needed for v3
    },
  },
];

const CURRENT_SCHEMA_VERSION = 3;
const SCHEMA_VERSION_KEY = 'prefs/schemaVersion';

export async function runMigrations(adapter: StorageAdapter): Promise<void> {
  let currentVersion = await adapter.load<number>(SCHEMA_VERSION_KEY) || 0;
  
  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      console.log(`[migration] Running migration v${migration.version}: ${migration.description}`);
      try {
        await migration.up(adapter);
        currentVersion = migration.version;
        await adapter.save(SCHEMA_VERSION_KEY, currentVersion);
        console.log(`[migration] Migration v${migration.version} completed`);
      } catch (e) {
        console.error(`[migration] Migration v${migration.version} failed:`, e);
        throw e;
      }
    }
  }
  
  console.log(`[migration] All migrations complete. Current schema version: ${currentVersion}`);
}

export async function getCurrentSchemaVersion(adapter: StorageAdapter): Promise<number> {
  return await adapter.load<number>(SCHEMA_VERSION_KEY) || 0;
}

export function getRequiredMigrations(currentVersion: number): Migration[] {
  return MIGRATIONS.filter(m => m.version > currentVersion);
}