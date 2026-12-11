import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import {
  Config,
  SessionData,
  HistoryEntry,
  CLIClient,
  ChatOptions,
  CodeOptions,
  RAGOptions,
  TaskAction,
  SettingsAction,
} from './types';
import { loadSessionToken, saveSessionToken, updateSessionActivity, clearSessionToken, SessionToken } from './auth';
import { WebSocketManager, WebSocketHandlers } from './websocket';
import { handleChatCommand } from './commands/chat';
import { handleCodeCommand } from './commands/code';
import { handleBrowseCommand } from './commands/browse';
import { handleResearchCommand } from './commands/research';
import { handleRAGCommand } from './commands/rag';
import { handleTasksCommand } from './commands/tasks';
import { handleSettingsCommand } from './commands/settings';

class EdithCLI implements CLIClient {
  private config: Config;
  private session: SessionData | null = null;
  private wsManager: WebSocketManager;
  private rl: ReturnType<typeof createInterface>;
  private configPath: string;

  constructor() {
    this.config = this.loadConfig();
    this.configPath = join(homedir(), '.edith', 'config.json');
    this.rl = createInterface({ input, output });
    this.ensureDataDir();

    const handlers: WebSocketHandlers = {
      onOpen: () => this.handleOpen(),
      onMessage: (message) => this.handleMessage(message),
      onClose: () => this.handleClose(),
      onError: (error) => this.handleError(error),
    };

    this.wsManager = new WebSocketManager(this.config, this.session, handlers);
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
    const token = loadSessionToken();
    if (token) {
      return {
        id: token.sessionId,
        createdAt: token.createdAt,
        lastActiveAt: token.lastActiveAt,
        history: [],
        cookies: token.cookies,
      };
    }
    return null;
  }

  private saveSession(): void {
    if (this.session) {
      this.session.lastActiveAt = Date.now();
      const token = {
        sessionId: this.session.id,
        cookies: this.session.cookies,
        createdAt: this.session.createdAt,
        lastActiveAt: this.session.lastActiveAt,
      };
      saveSessionToken(token);
    }
  }

  private generateSessionId(): string {
    return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  private handleOpen(): void {
    console.log('Connected to Edith server');

    if (this.session) {
      this.wsManager.send({ type: 'resume', sessionId: this.session.id });
    } else {
      this.wsManager.send({ type: 'init', password: this.config.password });
    }
  }

  private handleMessage(message: unknown): void {
    const msg = message as Record<string, unknown>;

    switch (msg.type) {
      case 'auth':
        if (msg.success) {
          this.session = {
            id: msg.sessionId as string,
            createdAt: Date.now(),
            lastActiveAt: Date.now(),
            history: [],
            cookies: msg.cookies as string,
          };
          this.saveSession();
          console.log('Authenticated successfully');
        } else {
          console.error('Authentication failed:', msg.error);
        }
        break;

      case 'stream':
        process.stdout.write(msg.token as string);
        break;

      case 'complete':
        console.log();
        if (this.session && msg.response) {
          this.session.history.push({
            timestamp: Date.now(),
            command: (msg.command as string) || 'chat',
            args: (msg.args as string[]) || [],
            response: msg.response as string,
          });
          this.saveSession();
        }
        break;

      case 'error':
        console.error('Server error:', msg.error);
        break;

      case 'task':
        console.log(`Task ${msg.action}:`, msg.task);
        break;

      case 'settings':
        console.log('Settings:', JSON.stringify(msg.data, null, 2));
        break;

      default:
        console.log('Received:', JSON.stringify(msg, null, 2));
    }
  }

  private handleClose(): void {
    console.log('Disconnected from server');
  }

  private handleError(error: Error): void {
    console.error('WebSocket error:', error.message);
  }

  async connect(): Promise<void> {
    this.session = this.loadSession();
    this.wsManager.setSession(this.session);
    await this.wsManager.connect();
  }

  private async ensureConnected(): Promise<void> {
    if (!this.wsManager.getIsConnected()) {
      await this.connect();
    }
  }

  async chat(message: string, options: ChatOptions = {}): Promise<string> {
    await this.ensureConnected();
    this.wsManager.send({
      type: 'chat',
      message,
      agent: options.agent,
      persona: options.persona,
      incognito: options.incognito,
    });
    return this.wsManager.waitForComplete();
  }

  async code(task: string, options: CodeOptions = {}): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({
      type: 'code',
      task,
      repository: options.repository,
      branch: options.branch,
      mode: options.mode,
    });
  }

  async browse(url: string): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({ type: 'browse', url });
  }

  async research(query: string): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({ type: 'research', query });
  }

  async rag(query: string, options: RAGOptions = {}): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({ type: 'rag', query, ...options });
  }

  async tasks(action: TaskAction, options: Record<string, unknown> = {}): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({ type: 'tasks', action, ...options });
  }

  async settings(action: SettingsAction, options: Record<string, unknown> = {}): Promise<void> {
    await this.ensureConnected();
    this.wsManager.send({ type: 'settings', action, ...options });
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

  private async parseCommand(line: string): Promise<void> {
    const parts = this.parseArgs(line);
    const command = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (command) {
      case 'help':
        this.showHelp();
        break;
      case 'chat':
        await handleChatCommand(this, args);
        break;
      case 'code':
        await handleCodeCommand(this, args);
        break;
      case 'browse':
        await handleBrowseCommand(this, args);
        break;
      case 'research':
        await handleResearchCommand(this, args);
        break;
      case 'rag':
        await handleRAGCommand(this, args);
        break;
      case 'tasks':
        await handleTasksCommand(this, args);
        break;
      case 'settings':
        await handleSettingsCommand(this, args);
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
        console.log(`Connected: ${this.wsManager.getIsConnected()}`);
        console.log(`Server: ${this.config.serverUrl}`);
        console.log(`Session: ${this.session?.id || 'none'}`);
        break;
      default:
        console.log(`Unknown command: ${command}. Type "help" for available commands.`);
    }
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
    await this.wsManager.disconnect();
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
          console.log(`Connected: ${this.wsManager.getIsConnected()}`);
          console.log(`Server: ${this.config.serverUrl}`);
          console.log(`Session: ${this.session?.id || 'none'}`);
          break;
      }
      return;
    }

    await this.connect();

    switch (command) {
      case 'chat':
        await handleChatCommand(this, args);
        break;
      case 'code':
        await handleCodeCommand(this, args);
        break;
      case 'browse':
        if (args[0]) await handleBrowseCommand(this, args);
        else throw new Error('browse requires a URL');
        break;
      case 'research':
        await handleResearchCommand(this, args);
        break;
      case 'rag':
        await handleRAGCommand(this, args);
        break;
      case 'tasks':
        await handleTasksCommand(this, args);
        break;
      case 'settings':
        await handleSettingsCommand(this, args);
        break;
      default:
        throw new Error(`Unknown command: ${command}`);
    }

    // For commands other than chat, wait a bit for any streaming response
    if (command !== 'chat') {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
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