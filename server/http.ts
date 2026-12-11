import { createServer } from 'http';
import { parse } from 'url';
import next from 'next';
import { WebSocketServer, WebSocket } from 'ws';
import { handleWebSocketConnection } from './auth';
import { setupWebSocketHandlers } from './websocket';
import { CLIClient, getClients, generateClientId, send } from './types';

const dev = process.env.NODE_ENV !== 'production';
const hostname = 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

let wss: WebSocketServer;

export async function setupHTTPServer() {
  await app.prepare();
  
  const server = createServer(async (req, res) => {
    const parsedUrl = parse(req.url!, true);
    await handle(req, res, parsedUrl);
  });
  
  // Create WebSocket server for /api/edith-cli/ws
  wss = new WebSocketServer({ noServer: true });
  
  wss.on('connection', (ws, req) => {
    console.log('WebSocket connection established');
    const parsedUrl = parse(req.url!, true);
    const cookies = req.headers.cookie || '';
    const password = req.headers['x-app-password'] as string || '';
    handleWebSocketConnection(ws, req, cookies, password);
  });
  
  server.on('upgrade', (req, socket, head) => {
    console.log('Server upgrade event:', req.url);
    const parsedUrl = parse(req.url!, true);
    
    if (parsedUrl.pathname === '/api/edith-cli/ws') {
      console.log('Handling WebSocket upgrade for /api/edith-cli/ws');
      wss.handleUpgrade(req, socket, head, (ws) => {
        console.log('WebSocket upgrade successful');
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });
  
  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
  
  return server;
}