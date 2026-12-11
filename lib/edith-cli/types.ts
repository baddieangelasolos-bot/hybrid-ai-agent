export interface Config {
  serverUrl: string;
  password?: string;
  sessionId?: string;
  autoReconnect: boolean;
  reconnectInterval: number;
  maxReconnectAttempts: number;
}

export interface SessionData {
  id: string;
  createdAt: number;
  lastActiveAt: number;
  history: HistoryEntry[];
  cookies: string;
}

export interface HistoryEntry {
  timestamp: number;
  command: string;
  args: string[];
  response?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface APIResponse<T = unknown> {
  ok: boolean;
  code?: string;
  message?: string;
  data?: T;
}

export interface CLIClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  chat(message: string, options?: ChatOptions): Promise<string>;
  code(task: string, options?: CodeOptions): Promise<void>;
  browse(url: string): Promise<void>;
  research(query: string): Promise<void>;
  rag(query: string, options?: RAGOptions): Promise<void>;
  tasks(action: TaskAction, options?: Record<string, unknown>): Promise<void>;
  settings(action: SettingsAction, options?: Record<string, unknown>): Promise<void>;
  history(limit?: number): Promise<void>;
  runREPL(): Promise<void>;
  commandMode(command: string, args: string[]): Promise<void>;
}

export interface CLIMessage {
  type: string;
  [key: string]: unknown;
}

export interface CLISession {
  id: string;
  createdAt: number;
  lastActiveAt: number;
  history: HistoryEntry[];
  cookies: string;
}

export interface ChatOptions {
  agent?: string;
  persona?: string;
  incognito?: boolean;
}

export interface CodeOptions {
  repository?: string;
  branch?: string;
  mode?: 'plan' | 'build';
}

export interface RAGOptions {
  collection?: string;
  action?: 'search' | 'ingest' | 'delete';
}

export type TaskAction = 'list' | 'create' | 'cancel' | 'stats';
export type SettingsAction = 'get' | 'set';