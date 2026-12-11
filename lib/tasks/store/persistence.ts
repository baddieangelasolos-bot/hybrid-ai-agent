import { type TaskRecord, type TaskEvent, type DeadLetterEntry, type TaskQueueOptions } from '../types';

export interface StoredTaskData {
  tasks: Map<string, TaskRecord>;
  events: Map<string, TaskEvent[]>;
  deadLetterQueue: Map<string, DeadLetterEntry>;
  options: TaskQueueOptions;
  version: number;
}

const STORAGE_VERSION = 1;
const STORAGE_KEY = 'hybrid-ai-agent:tasks';

export function serializeForStorage(data: StoredTaskData): string {
  const serializable = {
    version: STORAGE_VERSION,
    tasks: Array.from(data.tasks.entries()),
    events: Array.from(data.events.entries()),
    deadLetterQueue: Array.from(data.deadLetterQueue.entries()),
    options: data.options,
  };
  return JSON.stringify(serializable);
}

export function deserializeFromStorage(json: string): StoredTaskData | null {
  try {
    const parsed = JSON.parse(json);
    if (parsed.version !== STORAGE_VERSION) {
      console.warn(`Storage version mismatch: expected ${STORAGE_VERSION}, got ${parsed.version}`);
    }
    return {
      version: parsed.version,
      tasks: new Map(parsed.tasks),
      events: new Map(parsed.events),
      deadLetterQueue: new Map(parsed.deadLetterQueue),
      options: parsed.options,
    };
  } catch (error) {
    console.error('Failed to deserialize task storage:', error);
    return null;
  }
}

export async function loadFromStorage(storage?: Storage): Promise<StoredTaskData | null> {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return null;

  const json = store.getItem(STORAGE_KEY);
  if (!json) return null;

  return deserializeFromStorage(json);
}

export async function saveToStorage(data: StoredTaskData, storage?: Storage): Promise<void> {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;

  const json = serializeForStorage(data);
  store.setItem(STORAGE_KEY, json);
}

export function createPersistedStore(
  initialOptions: TaskQueueOptions,
  storage?: Storage
): {
  load: () => Promise<StoredTaskData | null>;
  save: (data: StoredTaskData) => Promise<void>;
} {
  return {
    load: () => loadFromStorage(storage),
    save: (data) => saveToStorage(data, storage),
  };
}

export const TASKS_PREFIX = 'tasks/';
export const EVENTS_PREFIX = 'task-events/';
export const DEAD_LETTER_PREFIX = 'dead-letter/';