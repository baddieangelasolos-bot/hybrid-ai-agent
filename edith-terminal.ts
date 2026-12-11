#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output, stderr } from 'node:process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, relative, basename, dirname, extname } from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Ollama } from 'ollama';

/**
 * Terminal-native Edith Agent - Runs locally like Claude Code
 * No server dependency, runs entirely in terminal
 */

// ============================================
// TYPES
// ============================================

interface Tool {
  name: string;
  description: string;
  inputSchema: any;
  execute: (args: any) => Promise<ToolResult>;
}

interface ToolResult {
  success: boolean;
  output?: string;
  error?: string;
  data?: any;
}

interface Message {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
}

interface ToolCall {
  id: string;
  name: string;
  args: any;
}

interface AgentConfig {
  model: string;
  ollamaHost: string;
  apiKey?: string;
  apiProvider?: 'openai' | 'anthropic' | 'openrouter';
  maxTokens: number;
  temperature: number;
  maxSteps: number;
  workingDir: string;
}

// ============================================
// LOCAL TOOLS
// ============================================

const tools: Tool[] = [
  {
    name: 'read',
    description: 'Read a file from the filesystem',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to working directory' },
      },
      required: ['path'],
    },
    execute: async ({ path }) => {
      try {
        const fullPath = resolve(process.cwd(), path);
        if (!existsSync(fullPath)) {
          return { success: false, error: `File not found: ${path}` };
        }
        const content = readFileSync(fullPath, 'utf-8');
        return { success: true, output: content };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'write',
    description: 'Write content to a file',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to working directory' },
        content: { type: 'string', description: 'Content to write' },
      },
      required: ['path', 'content'],
    },
    execute: async ({ path, content }) => {
      try {
        const fullPath = resolve(process.cwd(), path);
        mkdirSync(dirname(fullPath), { recursive: true });
        writeFileSync(fullPath, content, 'utf-8');
        return { success: true, output: `Written ${path} (${content.length} chars)` };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'edit',
    description: 'Edit a file by replacing a string',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path' },
        oldString: { type: 'string', description: 'Text to replace' },
        newString: { type: 'string', description: 'New text' },
        replaceAll: { type: 'boolean', default: false },
      },
      required: ['path', 'oldString', 'newString'],
    },
    execute: async ({ path, oldString, newString, replaceAll = false }) => {
      try {
        const fullPath = resolve(process.cwd(), path);
        let content = readFileSync(fullPath, 'utf-8');
        if (replaceAll) {
          content = content.replaceAll(oldString, newString);
        } else {
          if (!content.includes(oldString)) {
            return { success: false, error: 'oldString not found in file' };
          }
          content = content.replace(oldString, newString);
        }
        writeFileSync(fullPath, content, 'utf-8');
        return { success: true, output: `Edited ${path}` };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'list',
    description: 'List files in a directory',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', default: '.', description: 'Directory path' },
        recursive: { type: 'boolean', default: false },
      },
    },
    execute: async ({ path = '.', recursive = false }) => {
      try {
        const fullPath = resolve(process.cwd(), path);
        const files = readdirSync(fullPath, { withFileTypes: true });
        const results = [];
        
        for (const file of files) {
          const relPath = join(path, file.name);
          if (file.isDirectory()) {
            if (recursive) {
              results.push({ path: relPath + '/', type: 'dir' });
            } else {
              results.push({ path: relPath + '/', type: 'dir' });
            }
          } else {
            const stat = statSync(join(fullPath, file.name));
            results.push({ path: relPath, type: 'file', size: stat.size });
          }
        }
        return { success: true, output: JSON.stringify(results, null, 2) };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'glob',
    description: 'Find files matching a pattern',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Glob pattern (e.g., **/*.ts)' },
      },
      required: ['pattern'],
    },
    execute: async ({ pattern }) => {
      try {
        // Simple glob implementation using find
        const cmd = `find . -type f -name "${pattern.replace('**/', '').replace('*', '*')}" 2>/dev/null | head -100`;
        const output = execSync(cmd, { encoding: 'utf-8', cwd: process.cwd() });
        return { success: true, output: output.trim() };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'grep',
    description: 'Search for pattern in files',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Regex pattern to search' },
        path: { type: 'string', default: '.', description: 'Directory to search' },
        include: { type: 'string', description: 'File pattern to include (e.g., *.ts)' },
      },
      required: ['pattern'],
    },
    execute: async ({ pattern, path = '.', include }) => {
      try {
        const includeFlag = include ? `--include="${include}"` : '';
        const cmd = `grep -r "${pattern}" ${includeFlag} ${path} 2>/dev/null | head -50`;
        const output = execSync(cmd, { encoding: 'utf-8', cwd: process.cwd() });
        return { success: true, output: output.trim() };
      } catch (e) {
        return { success: false, error: String(e) };
      }
    },
  },
  {
    name: 'bash',
    description: 'Execute a shell command',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Command to execute' },
        timeout: { type: 'number', default: 30000, description: 'Timeout in ms' },
      },
      required: ['command'],
    },
    execute: async ({ command, timeout = 30000 }) => {
      try {
        const output = execSync(command, { 
          encoding: 'utf-8', 
          cwd: process.cwd(),
          timeout,
          maxBuffer: 1024 * 1024,
        });
        return { success: true, output };
      } catch (e: any) {
        return { success: false, error: e.stdout || e.stderr || String(e), code: e.status };
      }
    },
  },
  {
    name: 'git',
    description: 'Execute git command',
    inputSchema: {
      type: 'object',
      properties: {
        args: { type: 'array', items: { type: 'string' }, description: 'Git arguments (e.g., ["status"])' },
      },
      required: ['args'],
    },
    execute: async ({ args }) => {
      try {
        const output = execSync(`git ${args.join(' ')}`, { 
          encoding: 'utf-8', 
          cwd: process.cwd(),
          maxBuffer: 1024 * 1024,
        });
        return { success: true, output };
      } catch (e: any) {
        return { success: false, error: e.stdout || e.stderr || String(e), code: e.status };
      }
    },
  },
  {
    name: 'todo',
    description: 'Manage todo list for the current task',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'update', 'complete', 'list', 'clear'] },
        items: { type: 'array', items: { type: 'string' } },
        index: { type: 'number' },
      },
      required: ['action'],
    },
    execute: async ({ action, items = [], index }) => {
      // Todo state managed in agent
      return { success: true, output: `Todo ${action}: ${items.join(', ')}` };
    },
  },
];

// ============================================
// MODEL CLIENT (Ollama + API Fallback)
// ============================================

class ModelClient {
  private ollama: Ollama;
  private config: AgentConfig;
  private useOllama = true;

  constructor(config: AgentConfig) {
    this.config = config;
    this.ollama = new Ollama({ host: config.ollamaHost });
  }

  async *chat(messages: Message[], tools: Tool[]): AsyncGenerator<{ type: 'text' | 'tool_call'; content?: string; toolCall?: ToolCall }, void, unknown> {
    const systemPrompt = this.buildSystemPrompt(tools);
    const fullMessages: Message[] = [{ role: 'system', content: systemPrompt }, ...messages];

    if (this.useOllama) {
      try {
        yield* this.chatOllama(fullMessages, tools);
        return;
      } catch (e) {
        console.error('Ollama failed, falling back to API:', e);
        this.useOllama = false;
      }
    }

    if (this.config.apiKey) {
      yield* this.chatAPI(fullMessages, tools);
    } else {
      throw new Error('No model available (Ollama failed, no API key)');
    }
  }

  private buildSystemPrompt(tools: Tool[]): string {
    const toolDescriptions = tools.map(t => 
      `## ${t.name}\n${t.description}\nArgs: ${JSON.stringify(t.inputSchema.properties)}`
    ).join('\n\n');

    return `You are Edith, a terminal-native AI agent that helps users with coding tasks.
You have access to these tools:

${toolDescriptions}

RULES:
- Think step by step, use <thinking> tags for reasoning
- Use tools to explore, read, write, edit, and execute
- Prefer editing existing files over creating new ones
- Run tests after making changes
- Be concise in responses, show tool results
- If a tool fails, try a different approach
- Complete tasks fully before responding

Current directory: ${process.cwd()}`;
  }

  private async *chatOllama(messages: Message[], tools: Tool[]): AsyncGenerator<any> {
    const response = await this.ollama.chat({
      model: this.config.model,
      messages: messages.map(m => ({ role: m.role as Message['role'], content: m.content })),
      options: {
        temperature: this.config.temperature,
        num_predict: this.config.maxTokens,
      },
      stream: true,
    });

    let toolCallsBuffer = '';
    for await (const chunk of response) {
      const content = chunk.message.content || '';
      if (content) {
        yield { type: 'text', content };
      }
      if (chunk.message.tool_calls) {
        for (const tc of chunk.message.tool_calls) {
          const args = typeof tc.function.arguments === 'string' 
            ? JSON.parse(tc.function.arguments) 
            : tc.function.arguments;
          yield { 
            type: 'tool_call', 
            toolCall: { 
              id: tc.function.name + '_' + Date.now(),
              name: tc.function.name,
              args,
            }
          };
        }
      }
    }
  }

  private async *chatAPI(messages: Message[], tools: Tool[]): AsyncGenerator<any> {
    // Fallback to OpenAI-compatible API
    const response = await fetch(`${this.config.apiProvider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: messages.map(m => ({ role: m.role as Message['role'], content: m.content })),
        tools: tools.map(t => ({
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          },
        })),
        temperature: this.config.temperature,
        max_tokens: this.config.maxTokens,
        stream: true,
      }),
    });

    if (!response.ok) throw new Error(`API error: ${response.status}`);

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices[0]?.delta;
              if (delta?.content) yield { type: 'text', content: delta.content };
              if (delta?.tool_calls) {
                for (const tc of delta.tool_calls) {
                  yield { type: 'tool_call', toolCall: { id: tc.id, name: tc.function.name, args: JSON.parse(tc.function.arguments) } };
                }
              }
            } catch {}
          }
        }
      }
    }
  }
}

// ============================================
// AGENT LOOP
// ============================================

class EdithAgent {
  private model: ModelClient;
  private config: AgentConfig;
  private messages: Message[] = [];
  private toolMap: Map<string, Tool> = new Map();
  private stepCount = 0;
  private maxSteps: number;

  constructor(config: AgentConfig) {
    this.config = config;
    this.model = new ModelClient(config);
    this.maxSteps = config.maxSteps;
    for (const tool of tools) {
      this.toolMap.set(tool.name, tool);
    }
  }

  async run(userInput: string): Promise<void> {
    this.messages.push({ role: 'user', content: userInput });
    
    while (this.stepCount < this.maxSteps) {
      this.stepCount++;
      
      // Stream response from model
      let fullResponse = '';
      let toolCalls: ToolCall[] = [];
      
      for await (const chunk of this.model.chat(this.messages, tools)) {
        if (chunk.type === 'text' && chunk.content) {
          process.stdout.write(chunk.content);
          fullResponse += chunk.content;
        } else if (chunk.type === 'tool_call') {
          toolCalls.push(chunk.toolCall!);
        }
      }
      console.log(); // newline after streaming

      if (toolCalls.length === 0) {
        // No tool calls, conversation complete
        this.messages.push({ role: 'assistant', content: fullResponse });
        break;
      }

      // Execute tool calls
      this.messages.push({ 
        role: 'assistant', 
        content: fullResponse,
        toolCalls,
      });

      for (const tc of toolCalls) {
        const tool = this.toolMap.get(tc.name);
        if (!tool) {
          console.error(`Unknown tool: ${tc.name}`);
          this.messages.push({ 
            role: 'tool', 
            content: `Error: Unknown tool ${tc.name}`, 
            toolCallId: tc.id 
          });
          continue;
        }

        console.log(`\n🔧 ${tc.name}(${JSON.stringify(tc.args)})`);
        const result = await tool.execute(tc.args);
        
        if (result.success) {
          console.log(`✅ ${result.output}`);
        } else {
          console.error(`❌ ${result.error}`);
        }

        this.messages.push({ 
          role: 'tool', 
          content: result.success ? result.output || 'OK' : `Error: ${result.error}`, 
          toolCallId: tc.id 
        });
      }
    }

    if (this.stepCount >= this.maxSteps) {
      console.log('\n⚠️ Max steps reached');
    }
  }
}

// ============================================
// MAIN REPL
// ============================================

async function main() {
  console.log('🤖 Edith Terminal Agent');
  console.log('Type "exit" to quit, "help" for commands\n');

  const config: AgentConfig = {
    model: process.env.EDITH_MODEL || 'qwen2.5-coder:7b',
    ollamaHost: process.env.OLLAMA_HOST || 'http://localhost:11434',
    apiKey: process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY,
    apiProvider: (process.env.API_PROVIDER as any) || 'openrouter',
    maxTokens: 4096,
    temperature: 0.2,
    maxSteps: 20,
    workingDir: process.cwd(),
  };

  const agent = new EdithAgent(config);
  const rl = createInterface({ input, output });

  while (true) {
    try {
      const line = await rl.question('\n> ');
      const trimmed = line.trim();
      
      if (!trimmed) continue;
      if (trimmed === 'exit' || trimmed === 'quit') {
        console.log('Goodbye!');
        break;
      }
      
      if (trimmed === 'help') {
        console.log(`
Commands:
  help          Show this help
  exit/quit     Exit the agent
  clear         Clear conversation history
  <anything>    Send to agent for processing
        `);
        continue;
      }
      
      if (trimmed === 'clear') {
        agent['messages'] = [];
        console.log('History cleared');
        continue;
      }

      await agent.run(trimmed);
    } catch (e) {
      if (e instanceof Error && e.message.includes('SIGINT')) break;
      console.error('Error:', e);
    }
  }

  rl.close();
}

main().catch(console.error);