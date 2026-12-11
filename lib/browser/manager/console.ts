import { ConsoleLogEntry, NetworkLogEntry, SessionData } from './types';
import { SessionManager } from './session';

export class ConsoleManager {
  private sessionManager: SessionManager;

  constructor(sessionManager: SessionManager) {
    this.sessionManager = sessionManager;
  }

  async getConsoleLogs(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; logs: ConsoleLogEntry[] } }> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return { ok: true, data: { sessionId: id, logs: [...data.session.consoleLogs] } };
  }

  async getNetworkRequests(id: string): Promise<{ ok: boolean; error?: string; data?: { sessionId: string; requests: NetworkLogEntry[] } }> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);
    return { ok: true, data: { sessionId: id, requests: [...data.session.networkLogs] } };
  }

  async clearConsoleLogs(id: string): Promise<void> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);
    data.session.consoleLogs = [];
  }

  async clearNetworkLogs(id: string): Promise<void> {
    const data = this.sessionManager.getSessionData(id);
    if (!data) throw new Error(`Session ${id} not found`);
    data.session.networkLogs = [];
  }
}