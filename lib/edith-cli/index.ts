import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

interface Config {
  serverUrl: string;
  password?: string;
  sessionId?: string;
  autoReconnect: boolean;
  reconnectInterval: number;
  maxReconnectAttempts: number;
}

interface SessionData {
  id: string;
  createdAt: number;
  lastActiveAt: number;
  history: HistoryEntry[];
  cookies: string;
}

interface HistoryEntry {
  timestamp: number;
  command: string;
  args: string[];
  response?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface APIResponse<T = unknown> {
  ok: boolean;
  code?: string;
  message?: string;
  data?: T;
}

class EdithCLI {
  private config: Config;
  private session: SessionData | null = null;
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private isConnected = false;
  private messageQueue: string[] = [];
  private rl: ReturnType<typeof createInterface>;
  private sessionPath: string;
  private configPath: string;

  constructor() {
    this.config = this.loadConfig();
    this.sessionPath = join(homedir(), '.edith', 'session.json');
    this.configPath = join(homedir(), '.edith', 'config.json');
    this.rl = createInterface({ input, output });
    this.ensureDataDir();
  }

  private ensureDataDir(): void {
    const dir = join(homedir(), '.edith');
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  private loadConfig(): Config {
    const defaultConfig: Config = {
      serverUrl: process.env.EDITH_SERVER_URL || 'http://localhost:3000',
      password: process.env.APP_PASSWORD,
      autoReconnect: true,
      reconnectInterval: 5000,
      maxReconnectAttempts: 10,
    };

    if (existsSync(this.configPath)) {
      try {
        const saved = JSON.parse(readFileSync(this.configPath, 'utf-8'));
        return { ...defaultConfig, ...saved };
      } catch {
        return defaultConfig;
      }
    }
    return defaultConfig;
  }

  private saveConfig(): void {
    const { password, ...configToSave } = this.config;
    writeFileSync(this.configPath, JSON.stringify(configToSave, null, 2));
  }

  private loadSession(): SessionData | null {
    if (existsSync(this.sessionPath)) {
      try {
        return JSON.parse(readFileSync(this.sessionPath, 'utf-8')) as SessionData;
      } catch {
        return null;
      }
    }
    return null;
  }

  private saveSession(): void {
    if (this.session) {
      this.session.lastActiveAt = Date.now();
      writeFileSync(this.sessionPath, JSON.stringify(this.session, null, 2));
    }
  }

  private generateSessionId(): string {
    return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  async connect(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return;

    const wsUrl = this.config.serverUrl.replace(/^http/, 'ws') + '/api/edith-cli/ws';
    this.ws = new WebSocket(wsUrl, {
      headers: {
        'Cookie': this.session?.cookies || '',
        'x-app-password': this.config.password || '',
      },
    });

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, 10000);

      this.ws!.on('open', () => {
        clearTimeout(timeout);
        this.isConnected = true;
        this.reconnectAttempts = 0;
        console.log('Connected to Edith server');
        
        if (this.session) {
          this.send({ type: 'resume', sessionId: this.session.id });
        } else {
          this.send({ type: 'init', password: this.config.password });
        }

        this.flushQueue();
        resolve();
      });

      this.ws!.on('message', (data) => {
        this.handleMessage(data.toString());
      });

      this.ws!.on('close', () => {
        clearTimeout(timeout);
        this.isConnected = false;
        console.log('Disconnected from server');
        this.scheduleReconnect();
      });

      this.ws!.on('error', (error) => {
        clearTimeout(timeout);
        console.error('WebSocket error:', error.message);
        this.scheduleReconnect();
      });
    });
  }

  private scheduleReconnect(): void {
    if (!this.config.autoReconnect) return;
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts) {
      console.log('Max reconnect attempts reached');
      return;
    }
    this.reconnectAttempts++;
    console.log(`Reconnecting in ${this.config.reconnectInterval}ms (attempt ${this.reconnectAttempts})...`);
    setTimeout(() => this.connect(), this.config.reconnectInterval);
  }

  private send(message: unknown): void {
    const payload = JSON.stringify(message);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    } else {
      this.messageQueue.push(payload);
    }
  }

  private flushQueue(): void {
    while (this.messageQueue.length > 0) {
      const msg = this.messageQueue.shift();
      if (msg && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(msg);
      }
    }
  }

  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data);
      
      switch (message.type) {
        case 'auth':
          if (message.success) {
            this.session = {
              id: message.sessionId,
              createdAt: Date.now(),
              lastActiveAt: Date.now(),
              history: [],
              cookies: message.cookies,
            };
            this.saveSession();
            console.log('Authenticated successfully');
          } else {
            console.error('Authentication failed:', message.error);
          }
          break;
          
        case 'stream':
          process.stdout.write(message.token);
          break;
          
        case 'complete':
          console.log();
          if (this.session && message.response) {
            this.session.history.push({
              timestamp: Date.now(),
              command: message.command || 'chat',
              args: message.args || [],
              response: message.response,
            });
            this.saveSession();
          }
          break;
          
        case 'error':
          console.error('Server error:', message.error);
          break;
          
        case 'task':
          console.log(`Task ${message.action}:`, message.task);
          break;
          
        case 'settings':
          console.log('Settings:', JSON.stringify(message.data, null, 2));
          break;
          
        default:
          console.log('Received:', JSON.stringify(message, null, 2));
      }
    } catch (error) {
      console.error('Failed to parse message:', error);
    }
  }

  async chat(message: string, options: { agent?: string; persona?: string; incognito?: boolean } = {}): Promise<void> {
    await this.ensureConnected();
    this.send({
      type: 'chat',
      message,
      agent: options.agent,
      persona: options.persona,
      incognito: options.incognito,
    });
  }

  async code(task: string, options: { repository?: string; branch?: string; mode?: 'plan' | 'build' } = {}): Promise<void> {
    await this.ensureConnected();
    this.send({
      type: 'code',
      task,
      repository: options.repository,
      branch: options.branch,
      mode: options.mode,
    });
  }

  async browse(url: string): Promise<void> {
    await this.ensureConnected();
    this.send({ type: 'browse', url });
  }

  async research(query: string): Promise<void> {
    await this.ensureConnected();
    this.send({ type: 'research', query });
  }

  async rag(query: string, options: { collection?: string; action?: 'search' | 'ingest' | 'delete' } = {}): Promise<void> {
    await this.ensureConnected();
    this.send({ type: 'rag', query, ...options });
  }

  async tasks(action: 'list' | 'create' | 'cancel' | 'stats', options: Record<string, unknown> = {}): Promise<void> {
    await this.ensureConnected();
    this.send({ type: 'tasks', action, ...options });
  }

  async settings(action: 'get' | 'set', options: Record<string, unknown> = {}): Promise<void> {
    await this.ensureConnected();
    this.send({ type: 'settings', action, ...options });
  }

  async history(limit = 20): Promise<void> {
    if (!this.session) {
      console.log('No active session');
      return;
    }
    const entries = this.session.history.slice(-limit);
    for (const entry of entries) {
      const date = new Date(entry.timestamp).toLocaleString();
      console.log(`[${date}] ${entry.command} ${entry.args.join(' ')}`);
      if (entry.response) {
        console.log(`  -> ${entry.response.slice(0, 100)}...`);
      }
    }
  }

  private async ensureConnected(): Promise<void> {
    if (!this.isConnected) {
      await this.connect();
    }
  }

  async runREPL(): Promise<void> {
    await this.connect();
    
    console.log('Edith CLI - Type "help" for commands, "exit" to quit');
    console.log('Commands: chat, code, browse, research, rag, tasks, settings, history, config');
    
    while (true) {
      try {
        const line = await this.rl.question('\n> ');
        const trimmed = line.trim();
        
        if (!trimmed) continue;
        if (trimmed === 'exit' || trimmed === 'quit') break;
        
        await this.parseCommand(trimmed);
      } catch (error) {
        if (error instanceof Error && error.message.includes('SIGINT')) break;
        console.error('Error:', error);
      }
    }
    
    await this.disconnect();
  }

  private async parseCommand(line: string): Promise<void> {
    const parts = this.parseArgs(line);
    const command = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (command) {
      case 'help':
        this.showHelp();
        break;
      case 'chat':
        await this.chat(args.join(' '));
        break;
      case 'code':
        await this.code(args.join(' '));
        break;
      case 'browse':
        if (args[0]) await this.browse(args[0]);
        else console.log('Usage: browse <url>');
        break;
      case 'research':
        await this.research(args.join(' '));
        break;
      case 'rag':
        if (args[0]) {
          const action = (args[0] === 'search' || args[0] === 'ingest' || args[0] === 'delete') ? args.shift()! : 'search';
          await this.rag(args.join(' '), { action: action as 'search' | 'ingest' | 'delete' });
        } else {
          console.log('Usage: rag [search|ingest|delete] <query>');
        }
        break;
      case 'tasks':
        await this.tasks(args[0] as any || 'list', { filter: args.slice(1).join(' ') });
        break;
      case 'settings':
        await this.settings(args[0] as any || 'get', { key: args[1], value: args.slice(2).join(' ') });
        break;
      case 'history':
        await this.history(parseInt(args[0]) || 20);
        break;
      case 'config':
        this.handleConfig(args);
        break;
      case 'connect':
        await this.connect();
        break;
      case 'disconnect':
        await this.disconnect();
        break;
      case 'status':
        console.log(`Connected: ${this.isConnected}`);
        console.log(`Server: ${this.config.serverUrl}`);
        console.log(`Session: ${this.session?.id || 'none'}`);
        break;
      default:
        console.log(`Unknown command: ${command}. Type "help" for available commands.`);
    }
  }

  private parseArgs(line: string): string[] {
    const args: string[] = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = '';

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if ((char === '"' || char === "'") && (i === 0 || line[i - 1] !== '\\')) {
        if (!inQuotes) {
          inQuotes = true;
          quoteChar = char;
        } else if (char === quoteChar) {
          inQuotes = false;
          quoteChar = '';
        } else {
          current += char;
        }
      } else if (char === ' ' && !inQuotes) {
        if (current) {
          args.push(current);
          current = '';
        }
      } else {
        current += char;
      }
    }
    
    if (current) args.push(current);
    return args;
  }

  private showHelp(): void {
    console.log(`
Edith CLI Commands:
  chat <message>              Send a chat message
  code <task>                 Start a coding task
  browse <url>                Browse a URL
  research <query>            Research a topic
  rag [search|ingest|delete] <query>  RAG operations
  tasks [list|create|cancel|stats]  Task management
  settings [get|set] [key] [value]    Settings management
  history [limit]             Show command history
  config [get|set] <key> [value]      CLI configuration
  connect                     Connect to server
  disconnect                  Disconnect from server
  status                      Show connection status
  help                        Show this help
  exit                        Exit CLI
    `);
  }

  private handleConfig(args: string[]): void {
    if (args.length === 0) {
      console.log('Current config:', JSON.stringify(this.config, null, 2));
      return;
    }
    
    const subcommand = args[0];
    if (subcommand === 'get' && args[1]) {
      const configRecord = this.config as unknown as Record<string, unknown>;
      console.log(`${args[1]}: ${configRecord[args[1]]}`);
    } else if (subcommand === 'set' && args[1] && args[2]) {
      const configRecord = this.config as unknown as Record<string, unknown>;
      configRecord[args[1]] = args[2];
      this.saveConfig();
      console.log(`Set ${args[1]} = ${args[2]}`);
    } else {
      console.log('Usage: config [get|set] <key> [value]');
    }
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }

  async commandMode(command: string, args: string[]): Promise<void> {
    const localCommands = ['help', 'config', 'status'];
    if (localCommands.includes(command)) {
      switch (command) {
        case 'help':
          this.showHelp();
          break;
        case 'config':
          this.handleConfig(args);
          break;
        case 'status':
          console.log(`Connected: ${this.isConnected}`);
          console.log(`Server: ${this.config.serverUrl}`);
          console.log(`Session: ${this.session?.id || 'none'}`);
          break;
      }
      return;
    }

    await this.connect();
    
    switch (command) {
      case 'chat':
        await this.chat(args.join(' '));
        break;
      case 'code':
        await this.code(args.join(' '));
        break;
      case 'browse':
        if (args[0]) await this.browse(args[0]);
        else throw new Error('browse requires a URL');
        break;
      case 'research':
        await this.research(args.join(' '));
        break;
      case 'rag':
        const action = (args[0] === 'search' || args[0] === 'ingest' || args[0] === 'delete') ? args.shift()! : 'search';
        await this.rag(args.join(' '), { action: action as 'search' | 'ingest' | 'delete' });
        break;
      case 'tasks':
        await this.tasks(args[0] as any || 'list', { filter: args.slice(1).join(' ') });
        break;
      case 'settings':
        await this.settings(args[0] as any || 'get', { key: args[1], value: args.slice(2).join(' ') });
        break;
      default:
        throw new Error(`Unknown command: ${command}`);
    }
    
    await new Promise(resolve => setTimeout(resolve, 1000));
    await this.disconnect();
  }
}

async function main(): Promise<void> {
  const cli = new EdithCLI();
  const args = process.argv.slice(2);

  if (args.length === 0) {
    await cli.runREPL();
  } else {
    const command = args[0];
    const commandArgs = args.slice(1);
    await cli.commandMode(command, commandArgs);
  }
}

export { EdithCLI, main };