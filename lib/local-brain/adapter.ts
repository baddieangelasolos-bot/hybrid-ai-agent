import type { LanguageModel } from 'ai';
import { OllamaClient } from './ollama';
import type { OllamaChatMessage, OllamaChatRequest, OllamaOptions, OllamaChatResponse } from './types';

interface OllamaLanguageModelOptions {
  model: string;
  baseUrl: string;
  timeout?: number;
  defaultOptions?: OllamaOptions;
}

function convertToOllamaMessages(messages: Array<{ role: string; content: string | Array<{ type: string; text?: string; image?: string }> }>): OllamaChatMessage[] {
  return messages.map((msg) => {
    let content = '';
    const images: string[] = [];

    if (typeof msg.content === 'string') {
      content = msg.content;
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part.type === 'text' && part.text) {
          content += part.text;
        } else if (part.type === 'image' && part.image) {
          images.push(part.image);
        }
      }
    }

    return {
      role: msg.role as 'system' | 'user' | 'assistant',
      content,
      images: images.length > 0 ? images : undefined,
    };
  });
}

function convertOllamaOptions(options: Record<string, unknown>): OllamaOptions {
  const ollamaOptions: OllamaOptions = {};

  if (typeof options.temperature === 'number') ollamaOptions.temperature = options.temperature;
  if (typeof options.topP === 'number') ollamaOptions.top_p = options.topP;
  if (typeof options.topK === 'number') ollamaOptions.top_k = options.topK;
  if (typeof options.maxOutputTokens === 'number') ollamaOptions.num_predict = options.maxOutputTokens;
  if (typeof options.seed === 'number') ollamaOptions.seed = options.seed;
  if (Array.isArray(options.stopSequences)) ollamaOptions.stop = options.stopSequences as string[];
  if (typeof options.frequencyPenalty === 'number') ollamaOptions.repeat_penalty = options.frequencyPenalty;
  if (typeof options.presencePenalty === 'number') ollamaOptions.repeat_penalty = (ollamaOptions.repeat_penalty ?? 1.0) + options.presencePenalty;

  return ollamaOptions;
}

function mapOllamaFinishReason(done: boolean): 'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'other' | undefined {
  return done ? 'stop' : 'length';
}

export class OllamaLanguageModel {
  private client: OllamaClient;
  private model: string;
  private defaultOptions: OllamaOptions;

  readonly specificationVersion = 'v2';
  readonly supportedUrls: Record<string, RegExp[]> = {};

  constructor(options: OllamaLanguageModelOptions) {
    this.client = new OllamaClient({ baseUrl: options.baseUrl, timeout: options.timeout });
    this.model = options.model;
    this.defaultOptions = options.defaultOptions ?? {};
  }

  get provider(): string {
    return 'ollama';
  }

  get modelId(): string {
    return this.model;
  }

  async doGenerate(options: {
    prompt: Array<{ role: string; content: string | Array<{ type: string; text?: string; image?: string }> }>;
    temperature?: number;
    topP?: number;
    topK?: number;
    maxOutputTokens?: number;
    stopSequences?: string[];
    seed?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    providerOptions?: Record<string, unknown>;
  }): Promise<{
    text: string;
    finishReason: 'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'other' | undefined;
    usage: { promptTokens: number; completionTokens: number; totalTokens: number };
    rawResponse: { headers: Record<string, string> };
    request: { body: string };
  }> {
    const messages = convertToOllamaMessages(options.prompt);
    const ollamaOptions = { ...this.defaultOptions, ...convertOllamaOptions(options) };

    const request: OllamaChatRequest = {
      model: this.model,
      messages,
      options: ollamaOptions,
      stream: false,
    };

    const response = await this.client.chat(request);

    return {
      text: response.message.content,
      finishReason: mapOllamaFinishReason(response.done),
      usage: {
        promptTokens: response.prompt_eval_count ?? 0,
        completionTokens: response.eval_count ?? 0,
        totalTokens: (response.prompt_eval_count ?? 0) + (response.eval_count ?? 0),
      },
      rawResponse: { headers: {} },
      request: { body: JSON.stringify(request) },
    };
  }

  async doStream(options: {
    prompt: Array<{ role: string; content: string | Array<{ type: string; text?: string; image?: string }> }>;
    temperature?: number;
    topP?: number;
    topK?: number;
    maxOutputTokens?: number;
    stopSequences?: string[];
    seed?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    providerOptions?: Record<string, unknown>;
  }): Promise<{
    stream: ReadableStream<{
      type: 'text-delta' | 'tool-call' | 'finish' | 'error';
      textDelta?: string;
      toolCall?: { toolCallId: string; toolName: string; args: unknown };
      finishReason?: 'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'other';
      usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    }>;
    rawResponse: { headers: Record<string, string> };
    request: { body: string };
  }> {
    const messages = convertToOllamaMessages(options.prompt);
    const ollamaOptions = { ...this.defaultOptions, ...convertOllamaOptions(options) };

    const request: OllamaChatRequest = {
      model: this.model,
      messages,
      options: ollamaOptions,
      stream: true,
    };

    const encoder = new TextEncoder();
    let promptTokens = 0;
    let completionTokens = 0;
    const self = this;

    const stream = new ReadableStream<{
      type: 'text-delta' | 'tool-call' | 'finish' | 'error';
      textDelta?: string;
      toolCall?: { toolCallId: string; toolName: string; args: unknown };
      finishReason?: 'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'other';
      usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    }>({
      async start(controller) {
        try {
          for await (const chunk of self.client.chatStream(request)) {
            if (chunk.message.content) {
              controller.enqueue({
                type: 'text-delta',
                textDelta: chunk.message.content,
              });
            }

            if (chunk.message.tool_calls && chunk.message.tool_calls.length > 0) {
              for (const toolCall of chunk.message.tool_calls) {
                controller.enqueue({
                  type: 'tool-call',
                  toolCall: {
                    toolCallId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                    toolName: toolCall.function.name,
                    args: toolCall.function.arguments,
                  },
                });
              }
            }

            if (chunk.done) {
              promptTokens = chunk.prompt_eval_count ?? 0;
              completionTokens = chunk.eval_count ?? 0;
              controller.enqueue({
                type: 'finish',
                finishReason: mapOllamaFinishReason(chunk.done),
                usage: {
                  promptTokens,
                  completionTokens,
                  totalTokens: promptTokens + completionTokens,
                },
              });
              controller.close();
              return;
            }
          }
        } catch (error) {
          controller.enqueue({
            type: 'error',
            finishReason: 'error',
          });
          controller.error(error);
        }
      },
    });

    return {
      stream,
      rawResponse: { headers: {} },
      request: { body: JSON.stringify(request) },
    };
  }
}

export function createOllamaLanguageModel(options: OllamaLanguageModelOptions): LanguageModel {
  return new OllamaLanguageModel(options) as unknown as LanguageModel;
}

export function ollama(options: OllamaLanguageModelOptions): LanguageModel {
  return createOllamaLanguageModel(options);
}