export type StorageMode = 'drive' | 'local';
export type FailureReason = 'not-configured' | 'auth' | 'quota' | 'offline' | 'timeout' | 'app-auth' | 'error';

export interface StorageStatus {
  mode: StorageMode;
  reason: FailureReason | null;
  message: string;
  pending: number;
  lastSyncAt: number | null;
  checking: boolean;
}

export interface SaveResult {
  ok: boolean;
  mode: StorageMode;
  queued: boolean;
  key: string;
}

export interface LoadResult<T> {
  value: T | null;
  source: 'drive' | 'local' | 'none';
}

export interface StorageListItem {
  key: string;
  updatedAt: number;
}

export interface StorageEntry {
  key: string;
  value: string;
  updatedAt: number;
  dirty: boolean;
  deleted: boolean;
}

export interface StorageOptions {
  keyPrefix?: string;
  timeoutMs?: number;
  healthCheckIntervalMs?: number;
}

export interface StorageAdapter {
  load<T>(key: string): Promise<T | null>;
  save<T>(key: string, data: T): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix?: string): Promise<string[]>;
  isConfigured(): Promise<boolean>;
  getType(): string;
}

export interface LocalBackend {
  get(key: string): Promise<StorageEntry | undefined>;
  put(doc: StorageEntry): Promise<void>;
  remove(key: string): Promise<void>;
  all(): Promise<StorageEntry[]>;
}