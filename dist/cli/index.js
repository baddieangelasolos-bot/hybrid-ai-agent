// lib/edith-cli/index.ts
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";

// lib/edith-cli/auth.ts
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var sessionPath = join(homedir(), ".edith", "session.json");
function loadSessionToken() {
  if (existsSync(sessionPath)) {
    try {
      const data = JSON.parse(readFileSync(sessionPath, "utf-8"));
      return data;
    } catch {
      return null;
    }
  }
  return null;
}
function saveSessionToken(token) {
  const dir = join(homedir(), ".edith");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(sessionPath, JSON.stringify(token, null, 2));
}

// lib/edith-cli/websocket.ts
import WebSocket from "ws";
var WebSocketManager = class {
  ws = null;
  config;
  session = null;
  handlers;
  reconnectAttempts = 0;
  isConnected = false;
  isAuthenticated = false;
  messageQueue = [];
  authResolve = null;
  authReject = null;
  pendingResponse = null;
  constructor(config, session, handlers) {
    this.config = config;
    this.session = session;
    this.handlers = handlers;
  }
  setSession(session) {
    this.session = session;
  }
  getWebSocket() {
    return this.ws;
  }
  getIsConnected() {
    return this.isConnected;
  }
  async connect() {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    const wsUrl = this.config.serverUrl.replace(/^http/, "ws") + "/api/edith-cli/ws";
    this.ws = new WebSocket(wsUrl, {
      headers: {
        Cookie: this.session?.cookies || "",
        "x-app-password": this.config.password || ""
      }
    });
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Connection timeout"));
      }, 1e4);
      this.ws.on("open", () => {
        clearTimeout(timeout);
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.handlers.onOpen();
        this.flushQueue();
        this.ws.on("message", (data) => {
          try {
            const message = JSON.parse(data.toString());
            this.handlers.onMessage(message);
            if (message.type === "auth" && message.success) {
              this.isAuthenticated = true;
              if (this.authResolve) {
                this.authResolve();
                this.authResolve = null;
                this.authReject = null;
              }
            }
            if (message.type === "auth" && !message.success) {
              if (this.authReject) {
                const errorMsg = typeof message.error === "string" ? message.error : "Authentication failed";
                this.authReject(new Error(errorMsg));
                this.authResolve = null;
                this.authReject = null;
              }
            }
            if (message.type === "complete" && this.pendingResponse) {
              const response = typeof message.response === "string" ? message.response : "";
              this.pendingResponse.resolve(response);
              this.pendingResponse = null;
            }
          } catch (error) {
            console.error("Failed to parse message:", error);
          }
        });
        this.ws.on("close", () => {
          this.isConnected = false;
          this.isAuthenticated = false;
          this.handlers.onClose();
          this.scheduleReconnect();
        });
        this.ws.on("error", (error) => {
          console.error("WebSocket error:", error.message);
          this.handlers.onError(error);
          if (this.authReject) {
            this.authReject(error);
            this.authResolve = null;
            this.authReject = null;
          }
          this.scheduleReconnect();
        });
        resolve();
      });
      this.ws.on("error", (error) => {
        clearTimeout(timeout);
        console.error("WebSocket error:", error.message);
        this.handlers.onError(error);
        reject(error);
      });
    });
    await new Promise((resolve, reject) => {
      this.authResolve = resolve;
      this.authReject = reject;
      setTimeout(() => {
        if (!this.isAuthenticated) {
          this.authResolve = null;
          this.authReject = null;
          reject(new Error("Authentication timeout"));
        }
      }, 1e4);
    });
  }
  scheduleReconnect() {
    if (!this.config.autoReconnect) return;
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts) {
      console.log("Max reconnect attempts reached");
      return;
    }
    this.reconnectAttempts++;
    console.log(`Reconnecting in ${this.config.reconnectInterval}ms (attempt ${this.reconnectAttempts})...`);
    setTimeout(() => this.connect(), this.config.reconnectInterval);
  }
  send(message) {
    const payload = JSON.stringify(message);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    } else {
      this.messageQueue.push(payload);
    }
  }
  flushQueue() {
    while (this.messageQueue.length > 0) {
      const msg = this.messageQueue.shift();
      if (msg && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(msg);
      }
    }
  }
  async disconnect() {
    this.config.autoReconnect = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }
  setPendingResponse(resolve, reject) {
    this.pendingResponse = { resolve, reject };
  }
  async waitForComplete(timeoutMs = 6e4) {
    return new Promise((resolve, reject) => {
      this.setPendingResponse(resolve, reject);
      setTimeout(() => {
        if (this.pendingResponse) {
          this.pendingResponse = null;
          reject(new Error("Response timeout"));
        }
      }, timeoutMs);
    });
  }
};

// lib/edith-cli/commands/chat.ts
async function handleChatMessage(client, message, options = {}) {
  return client.chat(message, options);
}
async function handleChatCommand(client, args) {
  const message = args.join(" ");
  if (!message) {
    console.log("Usage: chat <message>");
    return;
  }
  await handleChatMessage(client, message);
}

// lib/edith-cli/commands/code.ts
async function handleCodeMessage(client, task, options = {}) {
  await client.code(task, options);
}
async function handleCodeCommand(client, args) {
  const task = args.join(" ");
  if (!task) {
    console.log("Usage: code <task>");
    return;
  }
  await handleCodeMessage(client, task);
}

// lib/edith-cli/commands/browse.ts
async function handleBrowseMessage(client, url) {
  await client.browse(url);
}
async function handleBrowseCommand(client, args) {
  if (!args[0]) {
    console.log("Usage: browse <url>");
    return;
  }
  await handleBrowseMessage(client, args[0]);
}

// lib/edith-cli/commands/research.ts
async function handleResearchMessage(client, query) {
  await client.research(query);
}
async function handleResearchCommand(client, args) {
  const query = args.join(" ");
  if (!query) {
    console.log("Usage: research <query>");
    return;
  }
  await handleResearchMessage(client, query);
}

// lib/edith-cli/commands/rag.ts
async function handleRAGMessage(client, query, options = {}) {
  await client.rag(query, options);
}
async function handleRAGCommand(client, args) {
  if (!args[0]) {
    console.log("Usage: rag [search|ingest|delete] <query>");
    return;
  }
  const action = args[0] === "search" || args[0] === "ingest" || args[0] === "delete" ? args.shift() : "search";
  const query = args.join(" ");
  if (!query) {
    console.log("Usage: rag [search|ingest|delete] <query>");
    return;
  }
  await handleRAGMessage(client, query, { action });
}

// lib/edith-cli/commands/tasks.ts
async function handleTasksMessage(client, action, options = {}) {
  await client.tasks(action, options);
}
async function handleTasksCommand(client, args) {
  const action = args[0] || "list";
  const filter = args.slice(1).join(" ");
  await handleTasksMessage(client, action, { filter });
}

// lib/edith-cli/commands/settings.ts
async function handleSettingsMessage(client, action, options = {}) {
  await client.settings(action, options);
}
async function handleSettingsCommand(client, args) {
  const action = args[0] || "get";
  const key = args[1];
  const value = args.slice(2).join(" ");
  await handleSettingsMessage(client, action, { key, value });
}

// lib/edith-cli/index.ts
var EdithCLI = class {
  config;
  session = null;
  wsManager;
  rl;
  configPath;
  constructor() {
    this.config = this.loadConfig();
    this.configPath = join2(homedir2(), ".edith", "config.json");
    this.rl = createInterface({ input, output });
    this.ensureDataDir();
    const handlers = {
      onOpen: () => this.handleOpen(),
      onMessage: (message) => this.handleMessage(message),
      onClose: () => this.handleClose(),
      onError: (error) => this.handleError(error)
    };
    this.wsManager = new WebSocketManager(this.config, this.session, handlers);
  }
  ensureDataDir() {
    const dir = join2(homedir2(), ".edith");
    if (!existsSync2(dir)) {
      mkdirSync2(dir, { recursive: true });
    }
  }
  loadConfig() {
    const defaultConfig = {
      serverUrl: process.env.EDITH_SERVER_URL || "http://localhost:3000",
      password: process.env.APP_PASSWORD,
      autoReconnect: true,
      reconnectInterval: 5e3,
      maxReconnectAttempts: 10
    };
    if (existsSync2(this.configPath)) {
      try {
        const saved = JSON.parse(readFileSync2(this.configPath, "utf-8"));
        return { ...defaultConfig, ...saved };
      } catch {
        return defaultConfig;
      }
    }
    return defaultConfig;
  }
  saveConfig() {
    const { password, ...configToSave } = this.config;
    writeFileSync2(this.configPath, JSON.stringify(configToSave, null, 2));
  }
  loadSession() {
    const token = loadSessionToken();
    if (token) {
      return {
        id: token.sessionId,
        createdAt: token.createdAt,
        lastActiveAt: token.lastActiveAt,
        history: [],
        cookies: token.cookies
      };
    }
    return null;
  }
  saveSession() {
    if (this.session) {
      this.session.lastActiveAt = Date.now();
      const token = {
        sessionId: this.session.id,
        cookies: this.session.cookies,
        createdAt: this.session.createdAt,
        lastActiveAt: this.session.lastActiveAt
      };
      saveSessionToken(token);
    }
  }
  generateSessionId() {
    return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
  handleOpen() {
    console.log("Connected to Edith server");
    if (this.session) {
      this.wsManager.send({ type: "resume", sessionId: this.session.id });
    } else {
      this.wsManager.send({ type: "init", password: this.config.password });
    }
  }
  handleMessage(message) {
    const msg = message;
    switch (msg.type) {
      case "auth":
        if (msg.success) {
          this.session = {
            id: msg.sessionId,
            createdAt: Date.now(),
            lastActiveAt: Date.now(),
            history: [],
            cookies: msg.cookies
          };
          this.saveSession();
          console.log("Authenticated successfully");
        } else {
          console.error("Authentication failed:", msg.error);
        }
        break;
      case "stream":
        process.stdout.write(msg.token);
        break;
      case "complete":
        console.log();
        if (this.session && msg.response) {
          this.session.history.push({
            timestamp: Date.now(),
            command: msg.command || "chat",
            args: msg.args || [],
            response: msg.response
          });
          this.saveSession();
        }
        break;
      case "error":
        console.error("Server error:", msg.error);
        break;
      case "task":
        console.log(`Task ${msg.action}:`, msg.task);
        break;
      case "settings":
        console.log("Settings:", JSON.stringify(msg.data, null, 2));
        break;
      default:
        console.log("Received:", JSON.stringify(msg, null, 2));
    }
  }
  handleClose() {
    console.log("Disconnected from server");
  }
  handleError(error) {
    console.error("WebSocket error:", error.message);
  }
  async connect() {
    this.session = this.loadSession();
    this.wsManager.setSession(this.session);
    await this.wsManager.connect();
  }
  async ensureConnected() {
    if (!this.wsManager.getIsConnected()) {
      await this.connect();
    }
  }
  async chat(message, options = {}) {
    await this.ensureConnected();
    this.wsManager.send({
      type: "chat",
      message,
      agent: options.agent,
      persona: options.persona,
      incognito: options.incognito
    });
    return this.wsManager.waitForComplete();
  }
  async code(task, options = {}) {
    await this.ensureConnected();
    this.wsManager.send({
      type: "code",
      task,
      repository: options.repository,
      branch: options.branch,
      mode: options.mode
    });
  }
  async browse(url) {
    await this.ensureConnected();
    this.wsManager.send({ type: "browse", url });
  }
  async research(query) {
    await this.ensureConnected();
    this.wsManager.send({ type: "research", query });
  }
  async rag(query, options = {}) {
    await this.ensureConnected();
    this.wsManager.send({ type: "rag", query, ...options });
  }
  async tasks(action, options = {}) {
    await this.ensureConnected();
    this.wsManager.send({ type: "tasks", action, ...options });
  }
  async settings(action, options = {}) {
    await this.ensureConnected();
    this.wsManager.send({ type: "settings", action, ...options });
  }
  async history(limit = 20) {
    if (!this.session) {
      console.log("No active session");
      return;
    }
    const entries = this.session.history.slice(-limit);
    for (const entry of entries) {
      const date = new Date(entry.timestamp).toLocaleString();
      console.log(`[${date}] ${entry.command} ${entry.args.join(" ")}`);
      if (entry.response) {
        console.log(`  -> ${entry.response.slice(0, 100)}...`);
      }
    }
  }
  async runREPL() {
    await this.connect();
    console.log('Edith CLI - Type "help" for commands, "exit" to quit');
    console.log("Commands: chat, code, browse, research, rag, tasks, settings, history, config");
    while (true) {
      try {
        const line = await this.rl.question("\n> ");
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed === "exit" || trimmed === "quit") break;
        await this.parseCommand(trimmed);
      } catch (error) {
        if (error instanceof Error && error.message.includes("SIGINT")) break;
        console.error("Error:", error);
      }
    }
    await this.disconnect();
  }
  parseArgs(line) {
    const args = [];
    let current = "";
    let inQuotes = false;
    let quoteChar = "";
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if ((char === '"' || char === "'") && (i === 0 || line[i - 1] !== "\\")) {
        if (!inQuotes) {
          inQuotes = true;
          quoteChar = char;
        } else if (char === quoteChar) {
          inQuotes = false;
          quoteChar = "";
        } else {
          current += char;
        }
      } else if (char === " " && !inQuotes) {
        if (current) {
          args.push(current);
          current = "";
        }
      } else {
        current += char;
      }
    }
    if (current) args.push(current);
    return args;
  }
  async parseCommand(line) {
    const parts = this.parseArgs(line);
    const command = parts[0].toLowerCase();
    const args = parts.slice(1);
    switch (command) {
      case "help":
        this.showHelp();
        break;
      case "chat":
        await handleChatCommand(this, args);
        break;
      case "code":
        await handleCodeCommand(this, args);
        break;
      case "browse":
        await handleBrowseCommand(this, args);
        break;
      case "research":
        await handleResearchCommand(this, args);
        break;
      case "rag":
        await handleRAGCommand(this, args);
        break;
      case "tasks":
        await handleTasksCommand(this, args);
        break;
      case "settings":
        await handleSettingsCommand(this, args);
        break;
      case "history":
        await this.history(parseInt(args[0]) || 20);
        break;
      case "config":
        this.handleConfig(args);
        break;
      case "connect":
        await this.connect();
        break;
      case "disconnect":
        await this.disconnect();
        break;
      case "status":
        console.log(`Connected: ${this.wsManager.getIsConnected()}`);
        console.log(`Server: ${this.config.serverUrl}`);
        console.log(`Session: ${this.session?.id || "none"}`);
        break;
      default:
        console.log(`Unknown command: ${command}. Type "help" for available commands.`);
    }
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
      console.log("Current config:", JSON.stringify(this.config, null, 2));
      return;
    }
    const subcommand = args[0];
    if (subcommand === "get" && args[1]) {
      const configRecord = this.config;
      console.log(`${args[1]}: ${configRecord[args[1]]}`);
    } else if (subcommand === "set" && args[1] && args[2]) {
      const configRecord = this.config;
      configRecord[args[1]] = args[2];
      this.saveConfig();
      console.log(`Set ${args[1]} = ${args[2]}`);
    } else {
      console.log("Usage: config [get|set] <key> [value]");
    }
  }
  async disconnect() {
    await this.wsManager.disconnect();
  }
  async commandMode(command, args) {
    const localCommands = ["help", "config", "status"];
    if (localCommands.includes(command)) {
      switch (command) {
        case "help":
          this.showHelp();
          break;
        case "config":
          this.handleConfig(args);
          break;
        case "status":
          console.log(`Connected: ${this.wsManager.getIsConnected()}`);
          console.log(`Server: ${this.config.serverUrl}`);
          console.log(`Session: ${this.session?.id || "none"}`);
          break;
      }
      return;
    }
    await this.connect();
    switch (command) {
      case "chat":
        await handleChatCommand(this, args);
        break;
      case "code":
        await handleCodeCommand(this, args);
        break;
      case "browse":
        if (args[0]) await handleBrowseCommand(this, args);
        else throw new Error("browse requires a URL");
        break;
      case "research":
        await handleResearchCommand(this, args);
        break;
      case "rag":
        await handleRAGCommand(this, args);
        break;
      case "tasks":
        await handleTasksCommand(this, args);
        break;
      case "settings":
        await handleSettingsCommand(this, args);
        break;
      default:
        throw new Error(`Unknown command: ${command}`);
    }
    if (command !== "chat") {
      await new Promise((resolve) => setTimeout(resolve, 1e3));
    }
    await this.disconnect();
  }
};
async function main() {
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
export {
  EdithCLI,
  main
};
