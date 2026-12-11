import { WebSocketServer, WebSocket } from 'ws';
import { verifyPassword, sessionToken } from '@/lib/auth';
import { Notification } from './types';

interface NotificationClient {
  ws: WebSocket;
  userId: string;
  authenticated: boolean;
  sessionId?: string;
}

const notificationClients = new Map<string, NotificationClient>();

function generateClientId(): string {
  return `notif-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function send(ws: WebSocket, message: object): boolean {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
    return true;
  }
  return false;
}

function broadcastToUser(userId: string, message: object): number {
  let count = 0;
  for (const [clientId, client] of notificationClients) {
    if (client.userId === userId && client.authenticated) {
      if (send(client.ws, message)) {
        count++;
      }
    }
  }
  return count;
}

function broadcastToAll(message: object): number {
  let count = 0;
  for (const [clientId, client] of notificationClients) {
    if (client.authenticated) {
      if (send(client.ws, message)) {
        count++;
      }
    }
  }
  return count;
}

export async function handleNotificationWebSocketConnection(
  ws: WebSocket, 
  req: any, 
  cookies: string, 
  passwordHeader: string
): Promise<void> {
  const clientId = generateClientId();
  const client: NotificationClient = {
    ws,
    userId: 'default',
    authenticated: false,
  };

  notificationClients.set(clientId, client);

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'init': {
          const providedPassword = message.password || passwordHeader;
          const isValid = providedPassword && verifyPassword(providedPassword);
          
          if (isValid) {
            client.authenticated = true;
            client.userId = message.userId || 'default';
            client.sessionId = message.sessionId;
            
            send(ws, {
              type: 'auth',
              success: true,
              sessionId: client.sessionId,
              cookies: sessionToken(),
            });
            
            send(ws, {
              type: 'connected',
              message: 'Connected to notification server',
            });
          } else {
            send(ws, {
              type: 'auth',
              success: false,
              error: 'Invalid password',
            });
            ws.close();
          }
          break;
        }

        case 'resume': {
          if (message.sessionId) {
            client.sessionId = message.sessionId;
            client.authenticated = true;
            client.userId = message.userId || 'default';
            send(ws, {
              type: 'auth',
              success: true,
              sessionId: client.sessionId,
              cookies: sessionToken(),
            });
          } else {
            send(ws, {
              type: 'auth',
              success: false,
              error: 'No session ID provided',
            });
          }
          break;
        }

        case 'ping': {
          send(ws, { type: 'pong', timestamp: Date.now() });
          break;
        }

        case 'subscribe': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          // Subscription to specific notification types
          send(ws, { type: 'subscribed', types: message.types || [] });
          break;
        }

        case 'unsubscribe': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          send(ws, { type: 'unsubscribed', types: message.types || [] });
          break;
        }

        default:
          send(ws, {
            type: 'error',
            error: `Unknown message type: ${message.type}`,
          });
      }
    } catch (error) {
      send(ws, {
        type: 'error',
        error: error instanceof Error ? error.message : 'Failed to process message',
      });
    }
  });

  ws.on('close', () => {
    notificationClients.delete(clientId);
  });

  ws.on('error', (error) => {
    console.error('Notification WebSocket error:', error);
    notificationClients.delete(clientId);
  });
}

export function pushNotification(userId: string, notification: Notification): number {
  return broadcastToUser(userId, {
    type: 'notification',
    notification,
  });
}

export function pushNotificationToAll(notification: Notification): number {
  return broadcastToAll({
    type: 'notification',
    notification,
  });
}

export function pushSystemMessage(message: string, level: 'info' | 'warning' | 'error' = 'info'): number {
  return broadcastToAll({
    type: 'system',
    message,
    level,
    timestamp: Date.now(),
  });
}

export function getConnectedClientsCount(): number {
  return notificationClients.size;
}

export function getAuthenticatedClientsCount(): number {
  let count = 0;
  for (const client of notificationClients.values()) {
    if (client.authenticated) count++;
  }
  return count;
}

export function getClientsByUser(userId: string): number {
  let count = 0;
  for (const client of notificationClients.values()) {
    if (client.authenticated && client.userId === userId) count++;
  }
  return count;
}

export interface NotificationPushServerOptions {
  path?: string;
}

export function createNotificationPushServer(options: NotificationPushServerOptions = {}) {
  const path = options.path || '/api/notifications/ws';
  
  return {
    path,
    handleUpgrade: (req: any, socket: any, head: Buffer, callback: (ws: WebSocket) => void) => {
      const wss = new WebSocketServer({ noServer: true });
      
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      
      wss.on('connection', (ws, req) => {
        const cookies = req.headers.cookie || '';
        const password = req.headers['x-app-password'] as string || '';
        handleNotificationWebSocketConnection(ws, req, cookies, password);
      });
      
      callback = callback; // satisfy type
    },
  };
}

export { notificationClients };