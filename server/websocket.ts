import { WebSocket } from 'ws';
import { CLIClient, getClients } from './types';
import { send } from './types';
import { handleChatMessage } from './handlers/chat';
import { handleCodeMessage } from './handlers/code';
import { handleBrowseMessage } from './handlers/browse';
import { handleResearchMessage } from './handlers/research';
import { handleRAGMessage } from './handlers/rag';
import { handleTasksMessage } from './handlers/tasks';
import { handleSettingsMessage } from './handlers/settings';

export function setupWebSocketHandlers(ws: WebSocket, client: CLIClient) {
  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'chat': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleChatMessage(client, message);
          break;
        }

        case 'code': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleCodeMessage(client, message);
          break;
        }

        case 'browse': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleBrowseMessage(client, message);
          break;
        }

        case 'research': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleResearchMessage(client, message);
          break;
        }

        case 'rag': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleRAGMessage(client, message);
          break;
        }

        case 'tasks': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleTasksMessage(client, message);
          break;
        }

        case 'settings': {
          if (!client.authenticated) {
            send(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          await handleSettingsMessage(client, message);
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
    const clientId = Array.from(getClients().entries()).find(([_, c]) => c.ws === ws)?.[0];
    if (clientId) {
      getClients().delete(clientId);
    }
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    const clientId = Array.from(getClients().entries()).find(([_, c]) => c.ws === ws)?.[0];
    if (clientId) {
      getClients().delete(clientId);
    }
  });
}