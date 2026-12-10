import { createAgentUIStreamResponse, type UIMessage } from 'ai';
import { AGENTS, effectiveEffort, normalizeAgent, type AgentId, type Effort } from '@/lib/agents';
import { requireAuth } from '@/lib/auth';
import { resolvePermissions } from '@/lib/connectors/permissions';
import { FailoverError, absorbClientCooldowns, classifyModelError, createFailoverModel, describeShort, getChain, type ModelNode } from '@/lib/failover/index';
import { estimateTokens, historyChars, prepareHistory } from '@/lib/history';
import { errMsg, json } from '@/lib/http';
import { instantiateAgent, planAgent } from '@/lib/orchestrator';
import { normalizePersona } from '@/lib/personas';
import { routeIntent, wantsMemoryTool } from '@/lib/router';
import { redactSecrets } from '@/lib/security';
import { detectSkill } from '@/lib/skills';
import { REPLY_MARK, replyForModel } from '@/lib/markers';
import { profileBlock, getUserIdFromRequest } from '@/lib/profile';
import { MODEL_BY_KEY } from '@/lib/models';
import { ingestRepo } from '@/lib/agents/git-ingest';
import { installSkill } from '@/lib/agents/self-modifier';
import { loadSkill } from '@/lib/skills/lazy';
import { searchNative, initializeNativeRag, isRAGEnabled } from '@/lib/rag/index';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface Body {
  messages?: unknown;
  permissions?: Record<string, unknown>;
  persona?: string;
  memory?: unknown;
  agent?: string;
  incognito?: boolean;
  rotation?: number;
  cooldowns?: unknown;
  profile?: unknown;
  chains?: Record<string, unknown>;
  efforts?: Record<string, unknown>;
}

interface PartLike {
  type: string;
  text?: string;
  mediaType?: string;
}

function withReadableReplies(m: UIMessage): UIMessage {
  const parts = (m.parts ?? []) as unknown as PartLike[];
  if (!parts.some((p) => p.type === 'text' && p.text?.startsWith(REPLY_MARK))) return m;
  return { ...m, parts: parts.map((p) => (p.type === 'text' && p.text?.startsWith(REPLY_MARK) ? { ...p, text: replyForModel(p.text) } : p)) as unknown as UIMessage['parts'] };
}

function lastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return messages[i];
  return undefined;
}

function friendlyStreamError(error: unknown): string {
  console.error('[chat] stream error:', redactSecrets(errMsg(error)).slice(0, 800));
  if (error instanceof FailoverError) return redactSecrets(error.message);
  return redactSecrets('The model call failed: ' + describeShort(classifyModelError(error)));
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return json({ ok: false, code: 'bad-request', message: 'messages must be a non-empty array.' }, 400);
  }

  // Get userId from request
  const userId = getUserIdFromRequest(req);
  
  const rawMessages = body.messages as UIMessage[];
  const messages = rawMessages.map((m, i) => ({ ...(m as any), id: (m as any).id ?? `msg-${i}` })).map(withReadableReplies);
  absorbClientCooldowns(body.cooldowns);

  const lastUser = lastUserMessage(rawMessages);
  const lastParts = (lastUser?.parts ?? []) as unknown as PartLike[];
  const userText = lastParts.map((p) => (p.type === 'text' && !p.text?.startsWith(REPLY_MARK) ? (p.text ?? '') : '')).join(' ');
  const hasImage = lastParts.some((p) => p.type === 'file' && (p.mediaType ?? '').startsWith('image/'));
  const hasDoc = lastParts.some((p) => p.type === 'file' && !(p.mediaType ?? '').startsWith('image/'));

  // 1. Git Ingest & Self-Modify Logic
  const ghUrlMatch = userText.match(/https?:\/\/github\.com\/[^\/\s]+\/[^\/\s]+/);
  const isInstallCommand = /\binstall\b.*\bskill\b/i.test(userText);

  if (ghUrlMatch && !isInstallCommand) {
    try {
      const ingest = await ingestRepo(ghUrlMatch[0], { saveToDrive: true });
      return json({ ok: true, message: ingest.summary, content: ingest.content });
    } catch (e) {
      return json({ ok: false, message: errMsg(e) }, 500);
    }
  }

  if (ghUrlMatch && isInstallCommand) {
    try {
      const ingest = await ingestRepo(ghUrlMatch[0]);
      const slugMatch = userText.match(/\bskill\s+([a-z0-9-]+)\b/i);
      const slug = slugMatch ? slugMatch[1].toLowerCase() : ghUrlMatch[0].split('/').pop() || 'new-skill';
      const result = await installSkill(slug, ingest.content);
      return json({ ok: result.ok, message: result.message });
    } catch (e) {
      return json({ ok: false, message: errMsg(e) }, 500);
    }
  }

  // 2. Normal Routing & Lazy Skill Lookup
  const skill = detectSkill(userText).skill;
  const customSkill = !skill ? await loadSkill(userText.toLowerCase()) : null;
  const activeSkill = skill || customSkill;

  const requested = normalizeAgent(body.agent);
  let agentId: AgentId;
  let reason: string;
  if (requested !== 'auto') {
    agentId = requested;
    reason = 'You chose ' + AGENTS[requested].name;
  } else if (activeSkill) {
    agentId = activeSkill.agent;
    reason = 'Command ' + (activeSkill.command || activeSkill.id);
  } else {
    const r = routeIntent(userText, { image: hasImage, doc: hasDoc });
    agentId = r.agent;
    reason = r.reason;
  }

  const incognito = body.incognito === true;
  const memory = !incognito && Array.isArray(body.memory)
    ? (body.memory as unknown[]).filter((m): m is string => typeof m === 'string').map((m) => redactSecrets(m).slice(0, 300)).slice(0, 10)
    : [];

  const plan = planAgent({
    agent: agentId,
    persona: normalizePersona(body.persona),
    skill: activeSkill,
    permissions: resolvePermissions(body.permissions),
    memory,
    incognito,
    wantMemoryTool: agentId === 'auto' && wantsMemoryTool(userText),
    profile: incognito ? '' : profileBlock(body.profile),
    userId,
  });

  const savedChain = body.chains && typeof body.chains === 'object' ? (body.chains as Record<string, unknown>)[agentId] : undefined;
  const order = Array.isArray(savedChain) ? (savedChain as unknown[]).filter((k): k is string => typeof k === 'string' && k in MODEL_BY_KEY).slice(0, 20) : undefined;

  const savedEffort = body.efforts && typeof body.efforts === 'object' ? (body.efforts as Record<string, unknown>)[agentId] : undefined;
  const effort = effectiveEffort(agentId, typeof savedEffort === 'string' ? (savedEffort as Effort) : null);

  const keepTools = plan.toolset.activeNames.length > 0;
  const history = prepareHistory(messages, { keepTools, maxMessages: agentId === 'auto' ? 10 : 24, maxChars: agentId === 'auto' ? 12000 : 120000 });
  const estTokens = plan.baseTokens + estimateTokens(historyChars(history));

  const chain = getChain({
    agent: agentId,
    vision: hasImage,
    docs: hasDoc,
    tools: keepTools,
    estTokens,
    rotation: typeof body.rotation === 'number' ? body.rotation : 0,
    order,
  });
  if (chain.nodes.length === 0) {
    return json({ ok: false, code: 'no-model', message: 'No AI model is available for this request.' }, 503);
  }

  const def = AGENTS[agentId];
  let answered: ModelNode | null = null;
  const model = createFailoverModel(chain.nodes, { effort, ttftMs: def.ttftMs, onModel: (n) => (answered = n) });
  const agent = instantiateAgent(plan, model);

  const run = (uiMessages: UIMessage[]) => {
    return createAgentUIStreamResponse({
      agent,
      uiMessages,
      onError: friendlyStreamError,
      messageMetadata: ({ part }: { part: { type: string } }) => {
        if (part.type === 'start' || part.type === 'finish') {
          return { agent: agentId, agentName: def.name, reason, model: (answered as ModelNode | null)?.label ?? chain.nodes[0].label };
        }
        return undefined;
      },
    } as never);
  };

  try {
    let response: Response;
    try {
      response = await run(history);
    } catch (e) {
      if (!keepTools || !/validat|schema|tool/i.test(errMsg(e))) throw e;
      response = await run(prepareHistory(messages, { keepTools: false, maxMessages: 24, maxChars: 120000 }));
    }
    const headers = new Headers(response.headers);
    headers.set('x-agent-id', agentId);
    headers.set('x-agent-name', def.name);
    headers.set('x-agent-reason', reason);
    headers.set('x-agent-node', chain.nodes[0].label);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (e) {
    return json({ ok: false, code: 'agent-error', message: friendlyStreamError(e) }, 500);
  }
}