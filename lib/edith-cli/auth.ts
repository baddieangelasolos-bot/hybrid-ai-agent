import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const sessionPath = join(homedir(), '.edith', 'session.json');

export interface SessionToken {
  sessionId: string;
  cookies: string;
  createdAt: number;
  lastActiveAt: number;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  return password === storedHash;
}

export function generateSessionToken(sessionId: string, cookies: string): SessionToken {
  return {
    sessionId,
    cookies,
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  };
}

export function loadSessionToken(): SessionToken | null {
  if (existsSync(sessionPath)) {
    try {
      const data = JSON.parse(readFileSync(sessionPath, 'utf-8'));
      return data as SessionToken;
    } catch {
      return null;
    }
  }
  return null;
}

export function saveSessionToken(token: SessionToken): void {
  const dir = join(homedir(), '.edith');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(sessionPath, JSON.stringify(token, null, 2));
}

export function updateSessionActivity(token: SessionToken): SessionToken {
  return {
    ...token,
    lastActiveAt: Date.now(),
  };
}

export function clearSessionToken(): void {
  if (existsSync(sessionPath)) {
    writeFileSync(sessionPath, '{}');
  }
}