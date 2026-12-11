import { WebSocket } from 'ws';

export interface CLIClient {
  ws: WebSocket;
  sessionId?: string;
  authenticated: boolean;
  cookies: string;
  userId: string;
}

const clients = new Map<string, CLIClient>();

export function getClients(): Map<string, CLIClient> {
  return clients;
}

export function generateSessionId(): string {
  return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function generateClientId(): string {
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const send = (ws: WebSocket, message: object) => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
};