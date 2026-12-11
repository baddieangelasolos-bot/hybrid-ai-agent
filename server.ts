import { createServer } from 'http';
import { parse } from 'url';
import next from 'next';
import { WebSocketServer, WebSocket } from 'ws';
import { isAuthed, verifyPassword, sessionToken, parseCookies } from './lib/auth';
import { Orchestrator } from './lib/orchestrator';
import { createAgentUIStreamResponse, type UIMessage } from 'ai';
import { getChain, createFailoverModel } from './lib/failover/index';
import { effectiveEffort, type Effort, AGENTS, normalizeAgent, type AgentId } from './lib/agents';
import { planAgent, instantiateAgent } from './lib/orchestrator';
import { resolvePermissions } from './lib/connectors/permissions';
import { prepareHistory, estimateTokens, historyChars } from './lib/history';
import { routeIntent, wantsMemoryTool } from './lib/router';
import { normalizePersona } from './lib/personas';
import { profileBlock } from './lib/profile';
import { MODEL_BY_KEY } from './lib/models';
import { detectSkill } from './lib/skills';
import { loadSkill } from './lib/skills/lazy';
import { redactSecrets } from './lib/security';
import { REPLY_MARK, replyForModel } from './lib/markers';
import { searchNative, initializeNativeRag } from '@/lib/rag/index';
import { edithCodeManager } from '@/lib/edith-code/manager';
import { browserManager } from '@/lib/browser/manager/manager';
import { syncIn, syncOut } from '@/lib/edith-code/sync';
import { handleNotificationWebSocketConnection } from '@/lib/notifications/push';

const dev = process.env.NODE_ENV !== 'production';
const hostname = 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

interface CLIClient {
  ws: WebSocket;
  sessionId?: string;
  authenticated: boolean;
  cookies: string;
  userId: string;
}

const clients = new Map<string, CLIClient>();

function generateSessionId(): string {
  return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function generateClientId(): string {
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const send = (ws: WebSocket, message: object) => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
};

function withReadableReplies(m: UIMessage): UIMessage {
  const parts = (m.parts ?? []) as unknown as { type: string; text?: string; mediaType?: string }[];
  if (!parts.some((p) => p.type === 'text' && p.text?.startsWith(REPLY_MARK))) return m;
  return { ...m, parts: parts.map((p) => (p.type === 'text' && p.text?.startsWith(REPLY_MARK) ? { ...p, text: replyForModel(p.text) } : p)) as unknown as UIMessage['parts'] };
}

function lastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return messages[i];
  return undefined;
}

async function handleChatMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const userMessage = message.message;
    const agent = message.agent || 'auto';
    const persona = message.persona || 'default';
    const incognito = message.incognito || false;
    
    const skill = detectSkill(userMessage).skill;
    const customSkill = !skill ? await loadSkill(userMessage.toLowerCase()) : null;
    const activeSkill = skill || customSkill;
    
    const requested = normalizeAgent(agent);
    let agentId: AgentId;
    let reason: string;
    if (requested !== 'auto') {
      agentId = requested;
      reason = 'You chose ' + AGENTS[requested].name;
    } else if (activeSkill) {
      agentId = activeSkill.agent;
      reason = 'Command ' + (activeSkill.command || activeSkill.id);
    } else {
      const r = routeIntent(userMessage, { image: false, doc: false });
      agentId = r.agent;
      reason = r.reason;
    }
    
    const memory: string[] = [];
    
    const plan = planAgent({
      agent: agentId,
      persona: normalizePersona(persona),
      skill: activeSkill,
      permissions: resolvePermissions({}),
      memory,
      incognito,
      wantMemoryTool: agentId === 'auto' && wantsMemoryTool(userMessage),
      profile: incognito ? '' : profileBlock({}),
    });
    
    const def = AGENTS[agentId];
    const chain = getChain({
      agent: agentId,
      vision: false,
      docs: false,
      tools: plan.toolset.activeNames.length > 0,
      estTokens: plan.baseTokens,
      rotation: 0,
    });
    if (chain.nodes.length === 0) {
      send(ws, { type: 'error', error: 'No AI model is available for this request.' });
      return;
    }
    
    const effort = effectiveEffort(agentId, null);
    const model = createFailoverModel(chain.nodes, { effort, ttftMs: def.ttftMs });
    const agentInstance = instantiateAgent(plan, model);
    
    const history = [
      { id: 'msg-1', role: 'user', parts: [{ type: 'text', text: userMessage }] } as UIMessage,
    ];
    
    const response = await createAgentUIStreamResponse({
      agent: agentInstance,
      uiMessages: history,
      onError: (error: unknown) => {
        console.error('[chat] stream error:', error);
        return redactSecrets('The model call failed: ' + String(error)).slice(0, 800);
      },
      messageMetadata: ({ part }: { part: { type: string } }) => {
        if (part.type === 'start' || part.type === 'finish') {
          return { agent: agentId, agentName: def.name, reason, model: chain.nodes[0].label };
        }
        return undefined;
      },
    } as never);
    
    const reader = response.body?.getReader();
    if (!reader) {
      send(ws, { type: 'error', error: 'No response body' });
      return;
    }
    
    const decoder = new TextDecoder();
    let fullResponse = '';
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      const chunk = decoder.decode(value, { stream: true });
      fullResponse += chunk;
      
      // Send streaming tokens
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'text' && data.value) {
              send(ws, { type: 'stream', token: data.value });
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    }
    
    send(ws, {
      type: 'complete',
      command: 'chat',
      args: [userMessage],
      response: fullResponse,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Chat processing failed',
    });
  }
}

async function handleCodeMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const task = message.task;
    const repository = message.repository;
    const branch = message.branch || `edith-code-${Date.now()}`;
    const mode = message.mode || 'plan';
    
    send(ws, { type: 'stream', token: '🔧 Creating coding session...\n' });
    
    const session = await edithCodeManager.createSession({
      userId: client.userId,
      title: task,
      goal: task,
      repository,
      branch,
      mode: mode as 'plan' | 'build',
    });
    
    send(ws, { type: 'stream', token: `✅ Session created: ${session.id}\n` });
    send(ws, { type: 'stream', token: `📝 Mode: ${session.mode}\n` });
    send(ws, { type: 'stream', token: `🌿 Branch: ${session.branch}\n` });
    send(ws, { type: 'stream', token: `📁 Repository: ${session.repository || 'current'}\n\n` });
    
    if (mode === 'plan') {
      send(ws, { type: 'stream', token: '📋 Plan mode - session ready for planning\n' });
    } else if (mode === 'build') {
      send(ws, { type: 'stream', token: '🏗️ Build mode - session ready for execution\n' });
    }
    
    send(ws, {
      type: 'complete',
      command: 'code',
      args: [task],
      response: `Coding session ${session.id} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Code task failed',
    });
  }
}

async function handleBrowseMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const url = message.url;
    
    send(ws, { type: 'stream', token: `🌐 Opening browser session for ${url}...\n` });
    
    const session = await browserManager.createSession({ initialUrl: url });
    
    send(ws, { type: 'stream', token: `✅ Browser session: ${session.id}\n` });
    send(ws, { type: 'stream', token: `📄 Title: ${session.title}\n` });
    send(ws, { type: 'stream', token: `🔗 URL: ${session.url}\n\n` });
    
    const logInterval = setInterval(async () => {
      const logs = await browserManager.getConsoleLogs(session.id);
      if (logs.ok && logs.data?.logs?.length) {
        const recent = logs.data.logs.slice(-5);
        for (const log of recent) {
          send(ws, { type: 'stream', token: `[console:${log.type}] ${log.text}\n` });
        }
      }
    }, 2000);
    
    await new Promise(resolve => setTimeout(resolve, 30000));
    clearInterval(logInterval);
    
    await browserManager.closeSession(session.id);
    
    send(ws, {
      type: 'complete',
      command: 'browse',
      args: [url],
      response: `Browser session completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Browse task failed',
    });
  }
}

async function handleResearchMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const query = message.query;
    
    send(ws, { type: 'stream', token: `🔍 Starting research on: ${query}\n\n` });
    
    const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': client.cookies,
      },
      body: JSON.stringify({ query, fullResearch: true }),
    });
    
    if (!response.ok) {
      throw new Error('Research API request failed');
    }
    
    const data = await response.json();
    
    if (data.ok && data.session) {
      send(ws, { type: 'stream', token: `📚 Research session: ${data.session.id}\n` });
      send(ws, { type: 'stream', token: `📋 Plan: ${data.session.plan}\n\n` });
      
      if (data.session.synthesis) {
        send(ws, { type: 'stream', token: data.session.synthesis + '\n\n' });
      }
      
      if (data.session.citations && data.session.citations.length > 0) {
        send(ws, { type: 'stream', token: '📖 Citations:\n' });
        for (const citation of data.session.citations) {
          send(ws, { type: 'stream', token: `[${citation.id}] ${citation.title} - ${citation.url}\n` });
        }
      }
    }
    
    send(ws, {
      type: 'complete',
      command: 'research',
      args: [query],
      response: 'Research completed',
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Research task failed',
    });
  }
}

async function handleRAGMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const query = message.query;
    const action = message.action || 'search';
    const collection = message.collection || 'default';
    
    await initializeNativeRag();
    
    if (action === 'search') {
      send(ws, { type: 'stream', token: `🔍 Searching knowledge base for: ${query}\n\n` });
      
      const results = await searchNative(query, {
        topK: 10,
        useAgentic: false,
        useReranker: true,
      });
      
      if (results.length === 0) {
        send(ws, { type: 'stream', token: 'No results found.\n' });
      } else {
        for (const [i, result] of results.entries()) {
          send(ws, { type: 'stream', token: `[${i + 1}] ${result.document.slice(0, 300)}...\n` });
          send(ws, { type: 'stream', token: `    Source: ${result.metadata.source}, Score: ${result.score.toFixed(3)}\n\n` });
        }
      }
    } else if (action === 'ingest') {
      send(ws, { type: 'stream', token: `📥 Ingesting document...\n` });
      send(ws, { type: 'stream', token: 'Ingest not implemented in CLI bridge yet.\n' });
    } else if (action === 'delete') {
      send(ws, { type: 'stream', token: `🗑️ Deleting from knowledge base...\n` });
      send(ws, { type: 'stream', token: 'Delete not implemented in CLI bridge yet.\n' });
    }
    
    send(ws, {
      type: 'complete',
      command: 'rag',
      args: [query],
      response: `RAG ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'RAG task failed',
    });
  }
}

async function handleTasksMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const action = message.action || 'list';
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    
    let url = `${baseUrl}/api/tasks`;
    let method = 'GET';
    let body: string | undefined;
    
    if (action === 'create') {
      method = 'POST';
      body = JSON.stringify(message.options || {});
    } else if (action !== 'list') {
      url += `/${message.taskId}`;
      if (action === 'cancel') method = 'DELETE';
    }
    
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': client.cookies,
      },
      body,
    });
    
    const data = await response.json();
    
    if (data.ok) {
      send(ws, { type: 'stream', token: JSON.stringify(data, null, 2) + '\n' });
    } else {
      send(ws, { type: 'stream', token: `Error: ${data.message}\n` });
    }
    
    send(ws, {
      type: 'complete',
      command: 'tasks',
      args: [action],
      response: `Tasks ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Tasks task failed',
    });
  }
}

async function handleSettingsMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const action = message.action || 'get';
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    
    let url = `${baseUrl}/api/settings`;
    let method = 'GET';
    let body: string | undefined;
    
    if (action === 'set') {
      method = 'POST';
      body = JSON.stringify(message.options || {});
    }
    
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': client.cookies,
      },
      body,
    });
    
    const data = await response.json();
    
    if (data.ok) {
      send(ws, { type: 'stream', token: JSON.stringify(data, null, 2) + '\n' });
    } else {
      send(ws, { type: 'stream', token: `Error: ${data.message}\n` });
    }
    
    send(ws, {
      type: 'complete',
      command: 'settings',
      args: [action],
      response: `Settings ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Settings task failed',
    });
  }
}

async function handleWebSocketConnection(ws: WebSocket, req: any, cookies: string, passwordHeader: string) {
  const clientId = generateClientId();
  const client: CLIClient = {
    ws,
    authenticated: false,
    cookies,
    userId: 'cli-user',
  };

  clients.set(clientId, client);

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());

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
          } else {
            send(ws, {
              type: 'auth',
              success: false,
              error: 'No session ID provided',
            });
          }
          break;
        }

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
    clients.delete(clientId);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    clients.delete(clientId);
  });
}

interface CodeClient {
  ws: WebSocket;
  sessionId?: string;
  authenticated: boolean;
  userId: string;
}

const codeClients = new Map<string, CodeClient>();

function generateCodeClientId(): string {
  return `code-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const sendCode = (ws: WebSocket, message: object) => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
};

async function handleCodeWebSocketConnection(ws: WebSocket, req: any, cookies: string, passwordHeader: string) {
  const clientId = generateCodeClientId();
  const client: CodeClient = {
    ws,
    authenticated: false,
    userId: 'local',
  };

  codeClients.set(clientId, client);

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'init': {
          const providedPassword = message.password || passwordHeader;
          const { verifyPassword } = await import('@/lib/auth');
          const isValid = providedPassword && verifyPassword(providedPassword);
          
          if (isValid) {
            client.authenticated = true;
            await syncIn();
            const sessions = edithCodeManager.listSessions('local');
            sendCode(ws, {
              type: 'session_list',
              sessions,
            });
          } else {
            sendCode(ws, {
              type: 'error',
              error: 'Invalid password',
            });
            ws.close();
          }
          break;
        }

        case 'join': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          const session = edithCodeManager.getSession(message.sessionId);
          if (session) {
            sendCode(ws, {
              type: 'session_updated',
              session,
            });
          }
          break;
        }

        case 'create_session': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          const session = edithCodeManager.createSession({
            userId: 'local',
            title: message.session.title,
            goal: message.session.goal,
            repository: message.session.repository,
            branch: message.session.branch,
            workspacePath: message.session.workspacePath,
            mode: message.session.mode,
          });
          await syncOut();
          sendCode(ws, {
            type: 'session_created',
            session,
          });
          break;
        }

        case 'chat': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          const sessionId = message.sessionId;
          const session = edithCodeManager.getSession(sessionId);
          if (!session) {
            sendCode(ws, { type: 'error', error: 'Session not found' });
            break;
          }
          
          // Echo user message
          const userMsg = {
            id: crypto.randomUUID(),
            role: 'user' as const,
            content: message.message,
            timestamp: Date.now(),
          };
          sendCode(ws, {
            type: 'chat_message',
            message: userMsg,
          });
          
          // For now, just echo back - in a real implementation this would call the AI
          const assistantMsg = {
            id: crypto.randomUUID(),
            role: 'assistant' as const,
            content: `Received: ${message.message}`,
            timestamp: Date.now(),
          };
          sendCode(ws, {
            type: 'chat_message',
            message: assistantMsg,
          });
          break;
        }

        case 'get_file_tree': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          // Placeholder - in a real implementation this would read the workspace
          sendCode(ws, {
            type: 'file_tree',
            tree: [],
          });
          break;
        }

        case 'get_diff': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          const changes = edithCodeManager.getFileChanges(message.sessionId);
          const fileChange = changes.find(c => c.path === message.filePath);
          sendCode(ws, {
            type: 'file_diff',
            diff: fileChange?.diff || '',
          });
          break;
        }

        case 'approval_response': {
          if (!client.authenticated) {
            sendCode(ws, { type: 'error', error: 'Not authenticated' });
            break;
          }
          const session = edithCodeManager.getSession(message.sessionId);
          if (session) {
            edithCodeManager.setApproval(message.sessionId, message.approved);
            await syncOut();
            sendCode(ws, {
              type: 'approval_response',
              id: message.id,
              approved: message.approved,
            });
          }
          break;
        }

        default:
          sendCode(ws, {
            type: 'error',
            error: `Unknown message type: ${message.type}`,
          });
      }
    } catch (error) {
      sendCode(ws, {
        type: 'error',
        error: error instanceof Error ? error.message : 'Failed to process message',
      });
    }
  });

  ws.on('close', () => {
    codeClients.delete(clientId);
  });

  ws.on('error', (error) => {
    console.error('Code WebSocket error:', error);
    codeClients.delete(clientId);
  });
}

app.prepare().then(() => {
  const server = createServer(async (req, res) => {
    const parsedUrl = parse(req.url!, true);
    
    if (parsedUrl.pathname === '/api/edith-cli/ws') {
      const cookies = req.headers.cookie || '';
      const password = req.headers['x-app-password'] as string || '';
      
      const wss = new WebSocketServer({ noServer: true });
      
      wss.handleUpgrade(req, req.socket, Buffer.alloc(0), (ws) => {
        wss.emit('connection', ws, req);
      });
      
      wss.on('connection', (ws, req) => {
        handleWebSocketConnection(ws, req, cookies, password);
      });
      
      return;
    }
    
    if (parsedUrl.pathname === '/api/edith-code/ws') {
      const cookies = req.headers.cookie || '';
      const password = req.headers['x-app-password'] as string || '';
      
      const wss = new WebSocketServer({ noServer: true });
      
      wss.handleUpgrade(req, req.socket, Buffer.alloc(0), (ws) => {
        wss.emit('connection', ws, req);
      });
      
      wss.on('connection', (ws, req) => {
        handleCodeWebSocketConnection(ws, req, cookies, password);
      });
      
      return;
    }
    
    if (parsedUrl.pathname === '/api/notifications/ws') {
      const cookies = req.headers.cookie || '';
      const password = req.headers['x-app-password'] as string || '';
      
      const wss = new WebSocketServer({ noServer: true });
      
      wss.handleUpgrade(req, req.socket, Buffer.alloc(0), (ws) => {
        wss.emit('connection', ws, req);
      });
      
      wss.on('connection', (ws, req) => {
        handleNotificationWebSocketConnection(ws, req, cookies, password);
      });
      
      return;
    }
    
    await handle(req, res, parsedUrl);
  });

  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});