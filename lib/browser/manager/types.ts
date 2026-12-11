import { ConsoleMessage } from 'playwright';

export interface BrowserViewport {
  width: number;
  height: number;
}

export interface BrowserAction {
  type: 'navigate' | 'click' | 'fill' | 'extract' | 'screenshot' | 'wait';
  selector?: string;
  value?: string;
  url?: string;
  timestamp: number;
  approved: boolean;
}

export interface ConsoleLogEntry {
  type: 'log' | 'error' | 'warning' | 'info' | 'debug';
  text: string;
  timestamp: number;
  location?: { url: string; lineNumber: number; columnNumber: number };
}

export interface NetworkLogEntry {
  url: string;
  method: string;
  statusCode: number | null;
  resourceType: string;
  timestamp: number;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string> | null;
  duration: number;
}

export interface BrowserSession {
  id: string;
  url: string;
  title: string;
  status: 'created' | 'navigating' | 'active' | 'closed' | 'error';
  viewport: BrowserViewport;
  createdAt: number;
  updatedAt: number;
  actions: BrowserAction[];
  consoleLogs: ConsoleLogEntry[];
  networkLogs: NetworkLogEntry[];
  approvedDomains: string[];
}

export interface SessionData {
  session: BrowserSession;
  context: import('playwright').BrowserContext;
  page: import('playwright').Page;
  pendingAction: BrowserAction | null;
  approvalResolver: ((approved: boolean) => void) | null;
}