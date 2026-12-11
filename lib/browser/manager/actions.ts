import { Page } from 'playwright';
import { BrowserAction, BrowserSession, SessionData } from './types';
import { SessionManager } from './session';

export class ActionManager {
  private sessionManager: SessionManager;

  constructor(sessionManager: SessionManager) {
    this.sessionManager = sessionManager;
  }

  async click(id: string, selector: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await this.sessionManager.queueAction(id, { type: 'click', selector, timestamp: Date.now(), approved: true });
    data.approvalResolver?.(true);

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
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);

    await this.sessionManager.queueAction(id, { type: 'fill', selector, value, timestamp: Date.now(), approved: true });
    data.approvalResolver?.(true);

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

  async extract(
    id: string,
    selector: string,
    options: { includeHtml?: boolean } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; text: string; html?: string } }> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      const element = await data.page.$(selector);
      if (!element) return { ok: false, error: `Element not found: ${selector}` };

      const text = await element.textContent();
      const result: { sessionId: string; text: string; html?: string } = {
        sessionId: id,
        text: text ?? '',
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

  async screenshot(
    id: string,
    options: { fullPage?: boolean; format?: 'png' | 'jpeg'; quality?: number } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; screenshot: Buffer; mimeType: string } }> {
    const data = this.sessionManager.getSessionData(id);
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
          mimeType: options.format === 'jpeg' ? 'image/jpeg' : 'image/png',
        },
      };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Screenshot failed' };
    }
  }

  async getPageContent(id: string): Promise<string> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return data.page.content();
  }

  async wait(
    id: string,
    options: { selector?: string; timeout?: number; navigation?: boolean } = {}
  ): Promise<{ ok: boolean; error?: string; data?: { sessionId: string } }> {
    const data = this.sessionManager.getSessionData(id);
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

  async evaluate<T>(id: string, expression: string, arg?: unknown): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; result: T } }> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);

    try {
      const result = await data.page.evaluate<T>(expression, arg);
      data.session.updatedAt = Date.now();
      return { ok: true, data: { sessionId: id, result } };
    } catch (error) {
      data.session.status = 'error';
      data.session.updatedAt = Date.now();
      return { ok: false, error: error instanceof Error ? error.message : 'Evaluate failed' };
    }
  }
}