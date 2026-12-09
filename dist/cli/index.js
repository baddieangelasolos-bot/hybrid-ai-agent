"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EdithCLI = void 0;
exports.main = main;
const promises_1 = require("node:readline/promises");
const node_process_1 = require("node:process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const ws_1 = __importDefault(require("ws"));
class EdithCLI {
    config;
    session = null;
    ws = null;
    reconnectAttempts = 0;
    isConnected = false;
    messageQueue = [];
    rl;
    sessionPath;
    configPath;
    constructor() {
        this.config = this.loadConfig();
        this.sessionPath = (0, node_path_1.join)((0, node_os_1.homedir)(), '.edith', 'session.json');
        this.configPath = (0, node_path_1.join)((0, node_os_1.homedir)(), '.edith', 'config.json');
        this.rl = (0, promises_1.createInterface)({ input: node_process_1.stdin, output: node_process_1.stdout });
        this.ensureDataDir();
    }
    ensureDataDir() {
        const dir = (0, node_path_1.join)((0, node_os_1.homedir)(), '.edith');
        if (!(0, node_fs_1.existsSync)(dir)) {
            (0, node_fs_1.mkdirSync)(dir, { recursive: true });
        }
    }
    loadConfig() {
        const defaultConfig = {
            serverUrl: process.env.EDITH_SERVER_URL || 'http://localhost:3000',
            password: process.env.APP_PASSWORD,
            autoReconnect: true,
            reconnectInterval: 5000,
            maxReconnectAttempts: 10,
        };
        if ((0, node_fs_1.existsSync)(this.configPath)) {
            try {
                const saved = JSON.parse((0, node_fs_1.readFileSync)(this.configPath, 'utf-8'));
                return { ...defaultConfig, ...saved };
            }
            catch {
                return defaultConfig;
            }
        }
        return defaultConfig;
    }
    saveConfig() {
        const { password, ...configToSave } = this.config;
        (0, node_fs_1.writeFileSync)(this.configPath, JSON.stringify(configToSave, null, 2));
    }
    loadSession() {
        if ((0, node_fs_1.existsSync)(this.sessionPath)) {
            try {
                return JSON.parse((0, node_fs_1.readFileSync)(this.sessionPath, 'utf-8'));
            }
            catch {
                return null;
            }
        }
        return null;
    }
    saveSession() {
        if (this.session) {
            this.session.lastActiveAt = Date.now();
            (0, node_fs_1.writeFileSync)(this.sessionPath, JSON.stringify(this.session, null, 2));
        }
    }
    generateSessionId() {
        return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    }
    async connect() {
        if (this.ws?.readyState === ws_1.default.OPEN)
            return;
        const wsUrl = this.config.serverUrl.replace(/^http/, 'ws') + '/api/edith-cli/ws';
        this.ws = new ws_1.default(wsUrl, {
            headers: {
                'Cookie': this.session?.cookies || '',
                'x-app-password': this.config.password || '',
            },
        });
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('Connection timeout'));
            }, 10000);
            this.ws.on('open', () => {
                clearTimeout(timeout);
                this.isConnected = true;
                this.reconnectAttempts = 0;
                console.log('Connected to Edith server');
                if (this.session) {
                    this.send({ type: 'resume', sessionId: this.session.id });
                }
                else {
                    this.send({ type: 'init', password: this.config.password });
                }
                this.flushQueue();
                resolve();
            });
            this.ws.on('message', (data) => {
                this.handleMessage(data.toString());
            });
            this.ws.on('close', () => {
                clearTimeout(timeout);
                this.isConnected = false;
                console.log('Disconnected from server');
                this.scheduleReconnect();
            });
            this.ws.on('error', (error) => {
                clearTimeout(timeout);
                console.error('WebSocket error:', error.message);
                this.scheduleReconnect();
            });
        });
    }
    scheduleReconnect() {
        if (!this.config.autoReconnect)
            return;
        if (this.reconnectAttempts >= this.config.maxReconnectAttempts) {
            console.log('Max reconnect attempts reached');
            return;
        }
        this.reconnectAttempts++;
        console.log(`Reconnecting in ${this.config.reconnectInterval}ms (attempt ${this.reconnectAttempts})...`);
        setTimeout(() => this.connect(), this.config.reconnectInterval);
    }
    send(message) {
        const payload = JSON.stringify(message);
        if (this.ws?.readyState === ws_1.default.OPEN) {
            this.ws.send(payload);
        }
        else {
            this.messageQueue.push(payload);
        }
    }
    flushQueue() {
        while (this.messageQueue.length > 0) {
            const msg = this.messageQueue.shift();
            if (msg && this.ws?.readyState === ws_1.default.OPEN) {
                this.ws.send(msg);
            }
        }
    }
    handleMessage(data) {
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
                    }
                    else {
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
        }
        catch (error) {
            console.error('Failed to parse message:', error);
        }
    }
    async chat(message, options = {}) {
        await this.ensureConnected();
        this.send({
            type: 'chat',
            message,
            agent: options.agent,
            persona: options.persona,
            incognito: options.incognito,
        });
    }
    async code(task, options = {}) {
        await this.ensureConnected();
        this.send({
            type: 'code',
            task,
            repository: options.repository,
            branch: options.branch,
            mode: options.mode,
        });
    }
    async browse(url) {
        await this.ensureConnected();
        this.send({ type: 'browse', url });
    }
    async research(query) {
        await this.ensureConnected();
        this.send({ type: 'research', query });
    }
    async rag(query, options = {}) {
        await this.ensureConnected();
        this.send({ type: 'rag', query, ...options });
    }
    async tasks(action, options = {}) {
        await this.ensureConnected();
        this.send({ type: 'tasks', action, ...options });
    }
    async settings(action, options = {}) {
        await this.ensureConnected();
        this.send({ type: 'settings', action, ...options });
    }
    async history(limit = 20) {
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
    async ensureConnected() {
        if (!this.isConnected) {
            await this.connect();
        }
    }
    async runREPL() {
        await this.connect();
        console.log('Edith CLI - Type "help" for commands, "exit" to quit');
        console.log('Commands: chat, code, browse, research, rag, tasks, settings, history, config');
        while (true) {
            try {
                const line = await this.rl.question('\n> ');
                const trimmed = line.trim();
                if (!trimmed)
                    continue;
                if (trimmed === 'exit' || trimmed === 'quit')
                    break;
                await this.parseCommand(trimmed);
            }
            catch (error) {
                if (error instanceof Error && error.message.includes('SIGINT'))
                    break;
                console.error('Error:', error);
            }
        }
        await this.disconnect();
    }
    async parseCommand(line) {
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
                if (args[0])
                    await this.browse(args[0]);
                else
                    console.log('Usage: browse <url>');
                break;
            case 'research':
                await this.research(args.join(' '));
                break;
            case 'rag':
                if (args[0]) {
                    const action = (args[0] === 'search' || args[0] === 'ingest' || args[0] === 'delete') ? args.shift() : 'search';
                    await this.rag(args.join(' '), { action: action });
                }
                else {
                    console.log('Usage: rag [search|ingest|delete] <query>');
                }
                break;
            case 'tasks':
                await this.tasks(args[0] || 'list', { filter: args.slice(1).join(' ') });
                break;
            case 'settings':
                await this.settings(args[0] || 'get', { key: args[1], value: args.slice(2).join(' ') });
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
    parseArgs(line) {
        const args = [];
        let current = '';
        let inQuotes = false;
        let quoteChar = '';
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if ((char === '"' || char === "'") && (i === 0 || line[i - 1] !== '\\')) {
                if (!inQuotes) {
                    inQuotes = true;
                    quoteChar = char;
                }
                else if (char === quoteChar) {
                    inQuotes = false;
                    quoteChar = '';
                }
                else {
                    current += char;
                }
            }
            else if (char === ' ' && !inQuotes) {
                if (current) {
                    args.push(current);
                    current = '';
                }
            }
            else {
                current += char;
            }
        }
        if (current)
            args.push(current);
        return args;
    }
    showHelp() {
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
    handleConfig(args) {
        if (args.length === 0) {
            console.log('Current config:', JSON.stringify(this.config, null, 2));
            return;
        }
        const subcommand = args[0];
        if (subcommand === 'get' && args[1]) {
            const configRecord = this.config;
            console.log(`${args[1]}: ${configRecord[args[1]]}`);
        }
        else if (subcommand === 'set' && args[1] && args[2]) {
            const configRecord = this.config;
            configRecord[args[1]] = args[2];
            this.saveConfig();
            console.log(`Set ${args[1]} = ${args[2]}`);
        }
        else {
            console.log('Usage: config [get|set] <key> [value]');
        }
    }
    async disconnect() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.isConnected = false;
    }
    async commandMode(command, args) {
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
                if (args[0])
                    await this.browse(args[0]);
                else
                    throw new Error('browse requires a URL');
                break;
            case 'research':
                await this.research(args.join(' '));
                break;
            case 'rag':
                const action = (args[0] === 'search' || args[0] === 'ingest' || args[0] === 'delete') ? args.shift() : 'search';
                await this.rag(args.join(' '), { action: action });
                break;
            case 'tasks':
                await this.tasks(args[0] || 'list', { filter: args.slice(1).join(' ') });
                break;
            case 'settings':
                await this.settings(args[0] || 'get', { key: args[1], value: args.slice(2).join(' ') });
                break;
            default:
                throw new Error(`Unknown command: ${command}`);
        }
        await new Promise(resolve => setTimeout(resolve, 1000));
        await this.disconnect();
    }
}
exports.EdithCLI = EdithCLI;
async function main() {
    const cli = new EdithCLI();
    const args = process.argv.slice(2);
    if (args.length === 0) {
        await cli.runREPL();
    }
    else {
        const command = args[0];
        const commandArgs = args.slice(1);
        await cli.commandMode(command, commandArgs);
    }
}
