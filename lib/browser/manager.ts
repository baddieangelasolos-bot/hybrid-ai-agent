import { chromium, Browser, BrowserContext, Page, ConsoleMessage, Request, Response } from 'playwright';
import { assertSafeBrowserUrl, isSafeBrowserUrl } from './ssrf';
import { randomUUID } from 'node:crypto';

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

interface SessionData {
  session: BrowserSession;
  context: BrowserContext;
  page: Page;
  pendingAction: BrowserAction | null;
  approvalResolver: ((approved: boolean) => void) | null;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private sessions = new Map<string, SessionData>();
  private defaultViewport: BrowserViewport = { width: 1280, height: 720 };

  async initialize(): Promise<void> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
    }
  }

  async createSession(options: { viewport?: BrowserViewport; initialUrl?: string } = {}): Promise<BrowserSession> {
    await this.initialize();
    if (!this.browser) throw new Error('Browser not initialized');

    const id = randomUUID();
    const viewport = options.viewport ?? this.defaultViewport;

    const context = await this.browser.newContext({
      viewport,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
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
      if (session.consoleLogs.length > 1000) session.consoleLogs.shift();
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
      if (session.networkLogs.length > 1000) session.networkLogs.shift();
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
      if (session.networkLogs.length > 1000) session.networkLogs.shift();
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
      approvedDomains: [...s.approvedDomains]
    };
  }

  getSession(id: string): BrowserSession {
    return this.getSessionSnapshot(id);
  }

  async closeSession(id: string): Promise<void> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await data.context.close();
    data.session.status = 'closed';
    data.session.updatedAt = Date.now();
    this.sessions.delete(id);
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

  private async queueAction(sessionId: string, action: BrowserAction): Promise<void> {
    const data = this.sessions.get(sessionId);
    if (!data) throw new Error(`Session ${sessionId} not found`);

    const requiresApproval = this.requiresApproval(action);
    if (requiresApproval) {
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

  approveDomain(sessionId: string, domain: string): void {
    const data = this.sessions.get(sessionId);
    if (!data) throw new Error(`Session ${sessionId} not found`);
    if (!data.session.approvedDomains.includes(domain)) {
      data.session.approvedDomains.push(domain);
    }
  }

  isDomainApproved(sessionId: string, domain: string): boolean {
    const data = this.sessions.get(sessionId);
    if (!data) return false;
    return data.session.approvedDomains.includes(domain);
  }

  async navigate(id: string, url: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; url: string; title: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    assertSafeBrowserUrl(url);

    const parsed = new URL(url);
    const domain = parsed.hostname;

    if (!this.isDomainApproved(id, domain)) {
      await this.queueAction(id, { type: 'navigate', url, timestamp: Date.now(), approved: false });
      return { ok: false, error: `Navigation to ${domain} requires approval`, data: { sessionId: id, url, title: '' } };
    }

    await this.queueAction(id, { type: 'navigate', url, timestamp: Date.now(), approved: true });

    data.session.status = 'navigating';
    data.session.updatedAt = Date.now();

    try {
      const response = await data.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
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

  async click(id: string, selector: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await this.queueAction(id, { type: 'click', selector, timestamp: Date.now(), approved: false });

    try {
      await data.page.click(selector, { timeout: 10000 });
      data.session.updatedAt = Date.now();
      return { ok: true, data: { sessionId: id } };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Click failed' };
    }
  }

  async fill(id: string, selector: string, value: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await this.queueAction(id, { type: 'fill', selector, value, timestamp: Date.now(), approved: false });

    try {
      await data.page.fill(selector, value, { timeout: 10000 });
      data.session.updatedAt = Date.now();
      return { ok: true, data: { sessionId: id } };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Fill failed' };
    }
  }

  async extract(id: string, selector: string, options: { includeHtml?: boolean } = {}): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; text: string; html?: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      const element = await data.page.$(selector);
      if (!element) return { ok: false, error: `Element not found: ${selector}` };
      
      const text = await element.textContent();
      const result: { sessionId: string; text: string; html?: string } = { 
        sessionId: id, 
        text: text ?? '' 
      };
      
      if (options.includeHtml) {
        result.html = await element.innerHTML();
      }
      
      return { ok: true, data: result };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Extract failed' };
    }
  }

  async screenshot(id: string, options: { fullPage?: boolean; format?: 'png' | 'jpeg'; quality?: number } = {}): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; screenshot: Buffer; mimeType: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      const buffer = await data.page.screenshot({
        fullPage: options.fullPage ?? false,
        type: options.format ?? 'png',
        quality: options.quality,
      });
      data.session.updatedAt = Date.now();
      return { 
        ok: true, 
        data: { 
          sessionId: id, 
          screenshot: buffer, 
          mimeType: options.format === 'jpeg' ? 'image/jpeg' : 'image/png' 
        } 
      };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Screenshot failed' };
    }
  }

  async getPageContent(id: string): Promise<string> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return data.page.content();
  }

  async getConsoleLogs(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; logs: ConsoleLogEntry[] } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return { ok: true, data: { sessionId: id, logs: [...data.session.consoleLogs] } };
  }

  async getNetworkRequests(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; requests: NetworkLogEntry[] } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return { ok: true, data: { sessionId: id, requests: [...data.session.networkLogs] } };
  }

  async wait(id: string, options: { selector?: string; timeout?: number; navigation?: boolean } = {}): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      if (options.selector) {
        await data.page.waitForSelector(options.selector, { state: 'visible', timeout: options.timeout ?? 30000 });
      }
      if (options.navigation) {
        await data.page.waitForLoadState('networkidle', { timeout: options.timeout ?? 30000 });
      }
      data.session.updatedAt = Date.now();
      return { ok: true, data: { sessionId: id } };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Wait failed' };
    }
  }

  async clearConsoleLogs(id: string): Promise<void> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    data.session.consoleLogs = [];
  }

  async clearNetworkLogs(id: string): Promise<void> {
    const data = this.sessions.get(id);
    if (!data) throw new Error(`Session ${id} not found`);
    data.session.networkLogs = [];
  }

  getAllSessions(): BrowserSession[] {
    return Array.from(this.sessions.values()).map(d => this.getSessionSnapshot(d.session.id));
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
}

export const browserManager = new BrowserManager();

export function getBrowserManager(): BrowserManager {
  return browserManager;
}