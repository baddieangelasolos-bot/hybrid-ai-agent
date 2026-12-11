import { chromium, Browser, BrowserContext, Page, ConsoleMessage, Request, Response } from 'playwright';
import { randomUUID } from 'node:crypto';
import { assertSafeBrowserUrl, isSafeBrowserUrl } from '../ssrf';
import { BrowserConfig, DEFAULT_CONFIG } from './config';
import {
  BrowserSession,
  SessionData,
  BrowserViewport,
  ConsoleLogEntry,
  NetworkLogEntry,
  BrowserAction,
} from './types';

export class SessionManager {
  private browser: Browser | null = null;
  private sessions = new Map<string, SessionData>();
  private config: BrowserConfig;

  constructor(config: BrowserConfig = DEFAULT_CONFIG) {
    this.config = config;
  }

  async initialize(): Promise<void> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: this.config.headless,
        args: this.config.launchArgs,
      });
    }
  }

  getBrowser(): Browser | null {
    return this.browser;
  }

  async createSession(options: { viewport?: BrowserViewport; initialUrl?: string } = {}): Promise<BrowserSession> {
    await this.initialize();
    if (!this.browser) throw new Error('Browser not initialized');

    const id = randomUUID();
    const viewport = options.viewport ?? this.config.defaultViewport;

    const context = await this.browser.newContext({
      viewport,
      userAgent: this.config.userAgent,
    });

    const page = await context.newPage();

    const session: BrowserSession = {
      id,
      url: 'about:blank',
      title: '',
      status: 'created',
      viewport,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      actions: [],
      consoleLogs: [],
      networkLogs: [],
      approvedDomains: [],
    };

    const sessionData: SessionData = {
      session,
      context,
      page,
      pendingAction: null,
      approvalResolver: null,
    };

    this.setupPageListeners(sessionData);
    this.sessions.set(id, sessionData);

    if (options.initialUrl) {
      await this.navigate(id, options.initialUrl);
    }

    return this.getSessionSnapshot(id);
  }

  private setupPageListeners(data: SessionData): void {
    const { page, session } = data;
    const requestStartTimes = new Map<string, number>();

    page.on('console', (msg: ConsoleMessage) => {
      session.consoleLogs.push({
        type: msg.type() as ConsoleLogEntry['type'],
        text: msg.text(),
        timestamp: Date.now(),
        location: msg.location(),
      });
      if (session.consoleLogs.length > this.config.maxLogs) session.consoleLogs.shift();
    });

    page.on('request', (request: Request) => {
      requestStartTimes.set(request.url(), Date.now());
    });

    page.on('response', (response: Response) => {
      const request = response.request();
      const startTime = requestStartTimes.get(request.url()) ?? Date.now();
      requestStartTimes.delete(request.url());

      session.networkLogs.push({
        url: request.url(),
        method: request.method(),
        statusCode: response.status(),
        resourceType: request.resourceType(),
        timestamp: startTime,
        requestHeaders: request.headers(),
        responseHeaders: response.headers(),
        duration: Date.now() - startTime,
      });
      if (session.networkLogs.length > this.config.maxLogs) session.networkLogs.shift();
    });

    page.on('requestfailed', (request: Request) => {
      const startTime = requestStartTimes.get(request.url()) ?? Date.now();
      requestStartTimes.delete(request.url());

      session.networkLogs.push({
        url: request.url(),
        method: request.method(),
        statusCode: null,
        resourceType: request.resourceType(),
        timestamp: startTime,
        requestHeaders: request.headers(),
        responseHeaders: null,
        duration: Date.now() - startTime,
      });
      if (session.networkLogs.length > this.config.maxLogs) session.networkLogs.shift();
    });

    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        session.url = frame.url();
        session.updatedAt = Date.now();
      }
    });

    page.on('load', () => {
      session.status = 'active';
      session.updatedAt = Date.now();
    });
  }

  private getSessionSnapshot(id: string): BrowserSession {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    const s = data.session;
    return {
      ...s,
      actions: [...s.actions],
      consoleLogs: [...s.consoleLogs],
      networkLogs: [...s.networkLogs],
      approvedDomains: [...s.approvedDomains],
    };
  }

  getSession(id: string): BrowserSession {
    return this.getSessionSnapshot(id);
  }

  getSessionData(id: string): SessionData | undefined {
    return this.sessions.get(id);
  }

  async closeSession(id: string): Promise<void> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await data.context.close();
    data.session.status = 'closed';
    data.session.updatedAt = Date.now();
    this.sessions.delete(id);
  }

  getAllSessions(): BrowserSession[] {
    return Array.from(this.sessions.values()).map((d) => this.getSessionSnapshot(d.session.id));
  }

  async shutdown(): Promise<void> {
    for (const [, data] of this.sessions) {
      await data.context.close();
    }
    this.sessions.clear();
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  async navigate(id: string, url: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; url: string; title: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      assertSafeBrowserUrl(url);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Invalid URL' };
    }

    const parsed = new URL(url);
    const domain = parsed.hostname;

    if (!this.isDomainApproved(id, domain)) {
      this.queueAction(id, { type: 'navigate', url, timestamp: Date.now(), approved: false });
      return { ok: false, error: `Navigation to ${domain} requires approval`, data: { sessionId: id, url, title: '' } };
    }

    await this.queueAction(id, { type: 'navigate', url, timestamp: Date.now(), approved: true });
    data.approvalResolver?.(true);

    data.session.status = 'navigating';
    data.session.updatedAt = Date.now();

    try {
      const response = await data.page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.config.navigationTimeout });
      data.session.url = url;
      data.session.title = await data.page.title();
      data.session.status = 'active';
      data.session.updatedAt = Date.now();

      if (!response?.ok()) {
        data.session.status = 'error';
        return { ok: false, error: `Navigation failed with status: ${response?.status()}` };
      }

      return { ok: true, data: { sessionId: id, url, title: data.session.title } };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Navigation failed' };
    }
  }

  isDomainApproved(sessionId: string, domain: string): boolean {
    const data = this.sessions.get(sessionId);
    if (!data) return false;
    return data.session.approvedDomains.includes(domain);
  }

  approveDomain(sessionId: string, domain: string): void {
    const data = this.sessions.get(sessionId);
    if (!data) throw new Error(`Session ${sessionId} not found`);
    if (!data.session.approvedDomains.includes(domain)) {
      data.session.approvedDomains.push(domain);
    }
  }

  private requiresApproval(action: BrowserAction): boolean {
    if (action.type === 'navigate' && action.url) {
      return true;
    }
    if (action.type === 'click' || action.type === 'fill') {
      return true;
    }
    return false;
  }

  async queueAction(sessionId: string, action: BrowserAction): Promise<void> {
    const data = this.sessions.get(sessionId);
    if (!data) throw new Error(`Session ${sessionId} not found`);

    const requiresApproval = this.requiresApproval(action);
    if (requiresApproval && !action.approved) {
      action.approved = false;
      data.pendingAction = action;
      data.session.actions.push(action);
      await this.waitForApproval(sessionId);
    } else {
      action.approved = true;
      data.session.actions.push(action);
    }
  }

  private async waitForApproval(sessionId: string): Promise<void> {
    const data = this.sessions.get(sessionId);
    if (!data) throw new Error(`Session ${sessionId} not found`);

    return new Promise((resolve, reject) => {
      data.approvalResolver = (approved) => {
        data.pendingAction = null;
        data.approvalResolver = null;
        if (!approved) {
          reject(new Error('Action not approved'));
        } else {
          resolve();
        }
      };
    });
  }

  approveAction(sessionId: string, approved: boolean): void {
    const data = this.sessions.get(sessionId);
    if (!data || !data.approvalResolver) {
      throw new Error('No pending action to approve');
    }
    data.approvalResolver(approved);
  }
}