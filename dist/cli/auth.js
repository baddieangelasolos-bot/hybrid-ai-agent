import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const sessionPath = join(homedir(), '.edith', 'session.json');
export function verifyPassword(password, storedHash) {
    return password === storedHash;
}
export function generateSessionToken(sessionId, cookies) {
    return {
        sessionId,
        cookies,
        createdAt: Date.now(),
        lastActiveAt: Date.now(),
    };
}
export function loadSessionToken() {
    if (existsSync(sessionPath)) {
        try {
            const data = JSON.parse(readFileSync(sessionPath, 'utf-8'));
            return data;
        }
        catch {
            return null;
        }
    }
    return null;
}
export function saveSessionToken(token) {
    const dir = join(homedir(), '.edith');
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
    writeFileSync(sessionPath, JSON.stringify(token, null, 2));
}
export function updateSessionActivity(token) {
    return {
        ...token,
        lastActiveAt: Date.now(),
    };
}
export function clearSessionToken() {
    if (existsSync(sessionPath)) {
        writeFileSync(sessionPath, '{}');
    }
}
