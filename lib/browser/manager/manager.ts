import { BrowserConfig, DEFAULT_CONFIG } from './config';
import { SessionManager } from './session';
import { ActionManager } from './actions';
import { ConsoleManager } from './console';
import {
  BrowserSession,
  BrowserAction,
  ConsoleLogEntry,
  NetworkLogEntry,
  BrowserViewport,
} from './types';

export type { BrowserSession };

export class BrowserManager {
  private sessionManager: SessionManager;
  private actionManager: ActionManager;
  private consoleManager: ConsoleManager;

  constructor(config: BrowserConfig = DEFAULT_CONFIG) {
    this.sessionManager = new SessionManager(config);
    this.actionManager = new ActionManager(this.sessionManager);
    this.consoleManager = new ConsoleManager(this.sessionManager);
  }

  async initialize(): Promise<void> {
    await this.sessionManager.initialize();
  }

  async createSession(options: { viewport?: BrowserViewport; initialUrl?: string } = {}): Promise<BrowserSession> {
    return this.sessionManager.createSession(options);
  }

  getSession(id: string): BrowserSession {
    return this.sessionManager.getSession(id);
  }

  async closeSession(id: string): Promise<void> {
    await this.sessionManager.closeSession(id);
  }

  async navigate(id: string, url: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; url: string; title: string } }> {
    return this.sessionManager.navigate(id, url);
  }

  async click(id: string, selector: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    return this.actionManager.click(id, selector);
  }

  async fill(id: string, selector: string, value: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    return this.actionManager.fill(id, selector, value);
  }

  async extract(
    id: string,
    selector: string,
    options: { includeHtml?: boolean } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; text: string; html?: string } }> {
    return this.actionManager.extract(id, selector, options);
  }

  async screenshot(
    id: string,
    options: { fullPage?: boolean; format?: 'png' | 'jpeg'; quality?: number } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; screenshot: Buffer; mimeType: string } }> {
    return this.actionManager.screenshot(id, options);
  }

  async getPageContent(id: string): Promise<string> {
    return this.actionManager.getPageContent(id);
  }

  async getConsoleLogs(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; logs: ConsoleLogEntry[] } }> {
    return this.consoleManager.getConsoleLogs(id);
  }

  async getNetworkRequests(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; requests: NetworkLogEntry[] } }> {
    return this.consoleManager.getNetworkRequests(id);
  }

  async wait(
    id: string,
    options: { selector?: string; timeout?: number; navigation?: boolean } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    return this.actionManager.wait(id, options);
  }

  async evaluate<T>(id: string, expression: string, arg?: unknown): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; result: T } }> {
    return this.actionManager.evaluate(id, expression, arg);
  }

  async clearConsoleLogs(id: string): Promise<void> {
    return this.consoleManager.clearConsoleLogs(id);
  }

  async clearNetworkLogs(id: string): Promise<void> {
    return this.consoleManager.clearNetworkLogs(id);
  }

  approveAction(sessionId: string, approved: boolean): void {
    this.sessionManager.approveAction(sessionId, approved);
  }

  approveDomain(sessionId: string, domain: string): void {
    this.sessionManager.approveDomain(sessionId, domain);
  }

  isDomainApproved(sessionId: string, domain: string): boolean {
    return this.sessionManager.isDomainApproved(sessionId, domain);
  }

  getAllSessions(): BrowserSession[] {
    return this.sessionManager.getAllSessions();
  }

  async shutdown(): Promise<void> {
    await this.sessionManager.shutdown();
  }
}

export const browserManager = new BrowserManager();

export function getBrowserManager(): BrowserManager {
  return browserManager;
}