import { WebSocket } from 'ws';
import { verifyPassword, sessionToken } from '@/lib/auth';
import { CLIClient, getClients, generateClientId, generateSessionId, send } from '@/server/types';
import { setupWebSocketHandlers } from './websocket';

export async function handleWebSocketConnection(ws: WebSocket, req: any, cookies: string, passwordHeader: string) {
  const clientId = generateClientId();
  const client: CLIClient = {
    ws,
    authenticated: false,
    cookies,
    userId: 'cli-user',
  };

  getClients().set(clientId, client);

  const handleMessage = async (data: Buffer) => {
    try {
      const message = JSON.parse(data.toString());

      if (!client.authenticated) {
        // Handle authentication messages
        switch (message.type) {
          case 'init': {
            const providedPassword = message.password || passwordHeader;
            const isValid = providedPassword && verifyPassword(providedPassword);
            
            if (isValid) {
              client.authenticated = true;
              client.sessionId = message.sessionId || generateSessionId();
              
              send(ws, {
                type: 'auth',
                success: true,
                sessionId: client.sessionId,
                cookies: sessionToken(),
              });
              
              // Delegate to command handlers after successful auth
              setupWebSocketHandlers(ws, client);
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
              send(ws, {
                type: 'auth',
                success: true,
                sessionId: client.sessionId,
                cookies: sessionToken(),
              });
              
              // Delegate to command handlers after resume
              setupWebSocketHandlers(ws, client);
            } else {
              send(ws, {
                type: 'auth',
                success: false,
                error: 'No session ID provided',
              });
            }
            break;
          }

          default:
            send(ws, {
              type: 'error',
              error: `Unknown message type: ${message.type}`,
            });
        }
      } else {
        // Client is authenticated, but the message came here before the new handler was set up
        // This shouldn't happen normally, but just in case, we can ignore or forward
        // The new handler from setupWebSocketHandlers will handle it
      }
    } catch (error) {
      send(ws, {
        type: 'error',
        error: error instanceof Error ? error.message : 'Failed to process message',
      });
    }
  };

  ws.on('message', handleMessage);

  ws.on('close', () => {
    getClients().delete(clientId);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    getClients().delete(clientId);
  });
}