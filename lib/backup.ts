import type { Settings } from './settings';
import type { UserProfile } from './profile';
import type { StorageAdapter } from './storage-adapter';
import { getStorageAdapter } from './storage-adapter';

/**
 * Backup/Restore System - Versioned exports, restores, and migrations.
 */

export interface BackupMetadata {
  version: number;
  timestamp: number;
  schemaVersion: number;
  checksum: string;
  dataTypes: string[];
  size: number;
}

export interface BackupData {
  metadata: BackupMetadata;
  settings?: Settings;
  profile?: UserProfile;
  memory?: Array<{ id: string; fact: string; tag: string; ts: number }>;
  tasks?: unknown[];
  codingSessions?: unknown[];
  browserSessions?: unknown[];
  researchSessions?: unknown[];
  [key: string]: unknown;
}

const CURRENT_SCHEMA_VERSION = 1;
const CURRENT_BACKUP_VERSION = 1;

export interface BackupOptions {
  includeSettings?: boolean;
  includeProfile?: boolean;
  includeMemory?: boolean;
  includeTasks?: boolean;
  includeCodingSessions?: boolean;
  includeBrowserSessions?: boolean;
  includeResearchSessions?: boolean;
  storageAdapter?: StorageAdapter;
}

export interface RestoreOptions {
  overwriteSettings?: boolean;
  overwriteProfile?: boolean;
  overwriteMemory?: boolean;
  overwriteTasks?: boolean;
  overwriteCodingSessions?: boolean;
  overwriteBrowserSessions?: boolean;
  overwriteResearchSessions?: boolean;
  storageAdapter?: StorageAdapter;
}

/**
 * Generate a checksum for data integrity verification
 */
async function generateChecksum(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Create a full backup of all app data
 */
export async function createBackup(options: BackupOptions = {}): Promise<BackupData> {
  const {
    includeSettings = true,
    includeProfile = true,
    includeMemory = true,
    includeTasks = true,
    includeCodingSessions = true,
    includeBrowserSessions = true,
    includeResearchSessions = true,
    storageAdapter,
  } = options;

  const adapter = storageAdapter || await getStorageAdapter();
  const backup: BackupData = {
    metadata: {
      version: CURRENT_BACKUP_VERSION,
      timestamp: Date.now(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      checksum: '',
      dataTypes: [],
      size: 0,
    },
  };

  // Load each data type
  if (includeSettings) {
    const settings = await adapter.load<Settings>('prefs/settings');
    if (settings) {
      backup.settings = settings;
      backup.metadata.dataTypes.push('settings');
    }
  }

  if (includeProfile) {
    const profile = await adapter.load<UserProfile>('prefs/profile');
    if (profile) {
      backup.profile = profile;
      backup.metadata.dataTypes.push('profile');
    }
  }

  if (includeMemory) {
    const memory = await adapter.load<Array<{ id: string; fact: string; tag: string; ts: number }>>('memory/facts');
    if (memory) {
      backup.memory = memory;
      backup.metadata.dataTypes.push('memory');
    }
  }

  if (includeTasks) {
    const tasks = await adapter.load<unknown[]>('tasks');
    if (tasks) {
      backup.tasks = tasks;
      backup.metadata.dataTypes.push('tasks');
    }
  }

  if (includeCodingSessions) {
    const sessions = await adapter.load<unknown[]>('coding-sessions');
    if (sessions) {
      backup.codingSessions = sessions;
      backup.metadata.dataTypes.push('codingSessions');
    }
  }

  if (includeBrowserSessions) {
    const sessions = await adapter.load<unknown[]>('browser-sessions');
    if (sessions) {
      backup.browserSessions = sessions;
      backup.metadata.dataTypes.push('browserSessions');
    }
  }

  if (includeResearchSessions) {
    const sessions = await adapter.load<unknown[]>('research-sessions');
    if (sessions) {
      backup.researchSessions = sessions;
      backup.metadata.dataTypes.push('researchSessions');
    }
  }

  // Calculate checksum
  const dataString = JSON.stringify(backup, (key, value) => {
    if (key === 'metadata') return undefined;
    return value;
  });
  backup.metadata.checksum = await generateChecksum(dataString);
  
  // Calculate size
  backup.metadata.size = new TextEncoder().encode(JSON.stringify(backup)).length;

  return backup;
}

/**
 * Restore from a backup
 */
export async function restoreFromBackup(backup: BackupData, options: RestoreOptions = {}): Promise<void> {
  const {
    overwriteSettings = true,
    overwriteProfile = true,
    overwriteMemory = true,
    overwriteTasks = true,
    overwriteCodingSessions = true,
    overwriteBrowserSessions = true,
    overwriteResearchSessions = true,
    storageAdapter,
  } = options;

  // Verify checksum
  const dataString = JSON.stringify(backup, (key, value) => {
    if (key === 'metadata') return undefined;
    return value;
  });
  const checksum = await generateChecksum(dataString);
  if (checksum !== backup.metadata.checksum) {
    throw new Error('Backup checksum verification failed - data may be corrupted');
  }

  // Check schema version compatibility
  if (backup.metadata.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Backup schema version ${backup.metadata.schemaVersion} is newer than current version ${CURRENT_SCHEMA_VERSION}`);
  }

  const adapter = options.storageAdapter || await getStorageAdapter();

  // Restore each data type
  if (overwriteSettings && backup.settings) {
    await adapter.save('prefs/settings', backup.settings);
  }

  if (overwriteProfile && backup.profile) {
    await adapter.save('prefs/profile', backup.profile);
  }

  if (overwriteMemory && backup.memory) {
    await adapter.save('memory/facts', backup.memory);
  }

  if (overwriteTasks && backup.tasks) {
    await adapter.save('tasks', backup.tasks);
  }

  if (overwriteCodingSessions && backup.codingSessions) {
    await adapter.save('coding-sessions', backup.codingSessions);
  }

  if (overwriteBrowserSessions && backup.browserSessions) {
    await adapter.save('browser-sessions', backup.browserSessions);
  }

  if (overwriteResearchSessions && backup.researchSessions) {
    await adapter.save('research-sessions', backup.researchSessions);
  }
}

/**
 * Export backup as downloadable JSON file
 */
export function downloadBackup(backup: BackupData, filename?: string): Response {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const response = new Response(blob, {
    headers: {
      'Content-Disposition': `attachment; filename="${filename || 'hybrid-ai-backup.json'}"`,
    },
  });
  URL.revokeObjectURL(url);
  return response;
}

/**
 * Import backup from JSON file
 */
export function importBackup(file: File): Promise<BackupData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string) as BackupData;
        // Validate basic structure
        if (!data.metadata || !data.metadata.version) {
          throw new Error('Invalid backup file format');
        }
        resolve(data);
      } catch (e) {
        reject(new Error('Failed to parse backup file: ' + (e instanceof Error ? e.message : String(e))));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

/**
 * List available backups (from storage)
 */
export async function listBackups(storageAdapter?: StorageAdapter): Promise<Array<{ key: string; metadata: BackupMetadata }>> {
  const adapter = storageAdapter || await getStorageAdapter();
  const keys = await adapter.list('backup/');
  const backups = [];

  for (const key of keys) {
    try {
      const backup = await storageAdapter?.load<BackupData>(key) || await (await getStorageAdapter()).load<BackupData>(key);
      if (backup?.metadata) {
        backups.push({ key, metadata: backup.metadata });
      }
    } catch {
      // Skip corrupted backups
    }
  }

  return backups.sort((a, b) => b.metadata.timestamp - a.metadata.timestamp);
}

/**
 * Delete a backup
 */
export async function deleteBackup(key: string, storageAdapter?: StorageAdapter): Promise<void> {
  const adapter = storageAdapter || await getStorageAdapter();
  await adapter.delete(key);
}

/**
 * Auto-backup scheduler - runs daily at midnight
 */
export function setupAutoBackup(
  options: BackupOptions & { intervalMs?: number } = {}
): () => void {
  const { intervalMs = 24 * 60 * 60 * 1000, ...backupOptions } = options;
  
  const runBackup = async () => {
    try {
      const backup = await createBackup(backupOptions);
      const { getStorageAdapter: getAdapter } = await import('./storage-adapter');
      const adapter = await getAdapter();
      const key = `backup/auto-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
      await adapter.save(key, backup);
      
      // Cleanup old backups (keep last 30)
      const backups = await listBackups();
      if (backups.length > 30) {
        const toDelete = backups.slice(30);
        for (const backup of toDelete) {
          await deleteBackup(backup.key);
        }
      }
      
      console.log('[backup] Auto-backup completed:', key);
    } catch (e) {
      console.error('[backup] Auto-backup failed:', e instanceof Error ? e.message : e);
    }
  };

  // Run immediately
  runBackup();

  // Set up interval
  const intervalId = setInterval(runBackup, options.intervalMs || intervalMs);

  // Return cleanup function
  return () => clearInterval(intervalId);
}