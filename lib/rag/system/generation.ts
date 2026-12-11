import type {
  RagGenerateOptions,
  RagGenerateResult,
  StreamingCallbacks,
} from './types';
import type { NvidiaRagClient } from './nvidia-client';
import type { PromptRequest, Citations, Metrics } from '../nvidia-rag-client';

function buildPromptRequest(options: RagGenerateOptions, nvidiaClient: NvidiaRagClient): PromptRequest {
  const messages: PromptRequest['messages'] = [];
  if (options.systemPrompt) {
    messages.push({ role: 'system', content: options.systemPrompt });
  }
  messages.push({ role: 'user', content: options.query });

  return {
    messages,
    use_knowledge_base: options.useKnowledgeBase ?? true,
    temperature: options.temperature ?? 0.2,
    top_p: options.topP ?? 0.7,
    max_tokens: options.maxTokens ?? 1024,
    reranker_top_k: options.rerankerTopK ?? 10,
    vdb_top_k: options.vdbTopK ?? 100,
    vdb_endpoint: nvidiaClient.getDefaultVdbEndpoint(),
    collection_names: options.collectionNames ?? [nvidiaClient.getDefaultCollection()],
    enable_query_rewriting: options.enableQueryRewriting ?? false,
    enable_reranker: options.enableReranker ?? true,
    enable_guardrails: options.enableGuardrails ?? false,
    enable_citations: options.enableCitations ?? true,
    enable_filter_generator: options.enableFilterGenerator ?? false,
    filter_expr: options.filterExpr ?? '',
    confidence_threshold: options.confidenceThreshold ?? 0,
    agentic: options.agentic ?? false,
    model: options.model ?? nvidiaClient.getDefaultModel(),
    llm_endpoint: nvidiaClient.getDefaultLlmEndpoint() || undefined,
    embedding_model: nvidiaClient.getDefaultEmbeddingModel(),
    embedding_endpoint: nvidiaClient.getDefaultEmbeddingEndpoint() || undefined,
    reranker_model: nvidiaClient.getDefaultRerankerModel(),
    reranker_endpoint: nvidiaClient.getDefaultRerankerEndpoint() || undefined,
    vlm_model: nvidiaClient.getDefaultVlmModel(),
    vlm_endpoint: nvidiaClient.getDefaultVlmEndpoint() || undefined,
  };
}

export async function generate(
  nvidiaClient: NvidiaRagClient,
  options: RagGenerateOptions
): Promise<RagGenerateResult> {
  if (!nvidiaClient.isEnabled() || !nvidiaClient.getClient()) {
    throw new Error(
      'NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.'
    );
  }

  const request = buildPromptRequest(options, nvidiaClient);
  const client = nvidiaClient.getClient()!;
  const response = await client.generate(request);

  const content = response.choices[0]?.message?.content ?? '';
  const answer = typeof content === 'string' ? content : content.map((c) => (c.type === 'text' ? c.text : '')).join('');

  return {
    answer,
    citations: response.citations ?? undefined,
    metrics: response.metrics ?? undefined,
    eventType: response.event_type ?? undefined,
    stage: response.stage ?? undefined,
  };
}

export async function streamPrompt(
  nvidiaClient: NvidiaRagClient,
  options: RagGenerateOptions,
  callbacks: StreamingCallbacks = {}
): Promise<RagGenerateResult> {
  if (!nvidiaClient.isEnabled() || !nvidiaClient.getClient()) {
    throw new Error(
      'NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.'
    );
  }

  const request = buildPromptRequest(options, nvidiaClient);
  request.enable_streaming = true;

  const client = nvidiaClient.getClient()!;
  let fullAnswer = '';
  let citations: Citations | undefined;
  let metrics: Metrics | undefined;
  let eventType: string | undefined;
  let stage: string | undefined;

  try {
    for await (const chunk of client.generateStream(request)) {
      const delta = chunk.choices[0]?.delta;

      if (delta?.content) {
        fullAnswer += delta.content;
        callbacks.onContent?.(delta.content);
      }

      if (delta?.reasoning_content) {
        callbacks.onReasoning?.(delta.reasoning_content);
      }

      if (chunk.citations && !citations) {
        citations = chunk.citations;
        callbacks.onCitations?.(chunk.citations);
      }

      if (chunk.metrics) {
        metrics = chunk.metrics;
        callbacks.onMetrics?.(chunk.metrics);
      }

      if (chunk.event_type) {
        eventType = chunk.event_type;
      }

      if (chunk.stage) {
        stage = chunk.stage;
        callbacks.onStage?.(chunk.stage, chunk.event_type ?? '');
      }

      if (chunk.choices[0]?.finish_reason === 'stop') {
        break;
      }
    }

    const result: RagGenerateResult = {
      answer: fullAnswer,
      citations,
      metrics,
      eventType,
      stage,
    };

    callbacks.onComplete?.(result);
    return result;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    callbacks.onError?.(err);
    throw err;
  }
}

export async function prompt(
  nvidiaClient: NvidiaRagClient,
  options: RagGenerateOptions
): Promise<RagGenerateResult> {
  return generate(nvidiaClient, options);
}