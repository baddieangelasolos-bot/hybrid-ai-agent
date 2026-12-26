import { createAgentUIStreamResponse, type UIMessage } from 'ai';
import { AGENTS, effectiveEffort, normalizeAgent, type AgentId, type Effort } from '@/lib/agents';
import { requireAuth } from '@/lib/auth';
import { normalizeLocalBrain } from '@/lib/localbrain';
import { cleanKnowledge } from '@/lib/rag/prompt';
import { cleanMentions, connectorAllowed, normalizeControls } from '@/lib/connectors/modes';
import { resolvePermissions } from '@/lib/connectors/permissions';
import { FailoverError, absorbClientCooldowns, classifyModelError, createFailoverModel, describeShort, getChain, type ModelNode } from '@/lib/failover';
import { estimateTokens, historyChars, prepareHistory } from '@/lib/history';
import { errMsg, json } from '@/lib/http';
import { instantiateAgent, planAgent } from '@/lib/orchestrator';
import { wantsDelegation } from '@/lib/sdk/delegate';
import { chatDelegateHost } from '@/lib/sdk/delegate-host';
import { normalizePersona } from '@/lib/personas';
import { routeIntent, wantsMemoryTool } from '@/lib/router';
import { redactSecrets } from '@/lib/security';
import { detectSkill } from '@/lib/skills';
import { REPLY_MARK, replyForModel } from '@/lib/markers';
import { profileBlock } from '@/lib/profile';
import { MODEL_BY_KEY, PROVIDER_LABEL } from '@/lib/models';
import { BOARD_MAX } from '@/lib/board';
import { discoverMcp, listMcpServers, mcpEntries, mcpSummary } from '@/lib/mcp';
import { FILE_MARK } from '@/lib/markers';
import { cleanZone } from '@/lib/tools/utility';
import { after } from 'next/server';
import { pullCooldowns, pushCooldowns } from '@/lib/cooldown-sync';
import { loadRunnerConfig } from '@/lib/tasks/pairing';
import { customToDef, leadList, validateCustomAgent, type CustomAgent } from '@/lib/custom';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface Body {
  id?: unknown;
  messages?: unknown;
  permissions?: Record<string, unknown>;
  /** Connectors Mode switches and the connections tagged with @ in the last message. */
  connectorControls?: unknown;
  localBrain?: unknown;
  /** Passages from the user's own documents (chosen in the browser). */
  knowledge?: unknown;
  mentions?: unknown;
  persona?: string;
  memory?: unknown;
  agent?: string;
  incognito?: boolean;
  rotation?: number;
  cooldowns?: unknown;
  profile?: unknown;
  chains?: Record<string, unknown>;
  /** Providers the user switched off in Health (ids). */
  disabledProviders?: unknown;
  efforts?: Record<string, unknown>;
  /** Definition of the selected custom agent (the server has no settings store). */
  customAgent?: unknown;
  /** Custom agents the Lead may mention (name and tagline only). */
  leadAgents?: unknown;
  /** The client already expanded slash commands, so typed command names must not trigger built-in skills. */
  noSkills?: boolean;
  /** The user's whiteboard text and time zone. */
  whiteboard?: unknown;
  tz?: unknown;
}

interface PartLike {
  type: string;
  text?: string;
  mediaType?: string;
}

/** A quoted message is stored with a marker; the model gets it as one plain sentence. */
function withReadableReplies(m: UIMessage): UIMessage {
  const parts = m.parts as unknown as PartLike[];
  if (!parts.some((p) => p.type === 'text' && p.text?.startsWith(REPLY_MARK))) return m;
  return { ...m, parts: parts.map((p) => (p.type === 'text' && p.text?.startsWith(REPLY_MARK) ? { ...p, text: replyForModel(p.text) } : p)) as unknown as UIMessage['parts'] };
}

function lastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return messages[i];
  return undefined;
}

/** Turns any stream error into a short, safe, readable message for the chat UI. */
function friendlyStreamError(error: unknown): string {
  console.error('[chat] stream error:', redactSecrets(errMsg(error)).slice(0, 800));
  if (error instanceof FailoverError) return redactSecrets(error.message);
  return redactSecrets('The model call failed: ' + describeShort(classifyModelError(error)));
}

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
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
  const rawMessages = body.messages as UIMessage[];
  const messages = rawMessages.map(withReadableReplies);
  absorbClientCooldowns(body.cooldowns);
  await pullCooldowns();
  after(() => pushCooldowns());

  const lastUser = lastUserMessage(rawMessages);
  const lastParts = (lastUser?.parts ?? []) as unknown as PartLike[];
  // Quoted text (reply marker) must not steer routing: only what the person typed does.
  const userText = lastParts.map((p) => (p.type === 'text' && !p.text?.startsWith(REPLY_MARK) ? (p.text ?? '') : '')).join(' ');
  const hasImage = lastParts.some((p) => p.type === 'file' && (p.mediaType ?? '').startsWith('image/'));
  const hasDoc = lastParts.some((p) => p.type === 'file' && !(p.mediaType ?? '').startsWith('image/'));

  const skill = body.noSkills === true ? null : detectSkill(userText).skill;
  let custom: CustomAgent | null = null;
  if (typeof body.agent === 'string' && body.agent.startsWith('custom:')) {
    const v = validateCustomAgent(body.customAgent);
    if (!v.ok || v.agent.id !== body.agent) return json({ ok: false, code: 'bad-agent', message: 'This custom agent is not valid: ' + (v.ok ? 'its id does not match.' : v.error) }, 400);
    custom = v.agent;
  }
  const customDef = custom ? customToDef(custom) : undefined;
  const requested = normalizeAgent(body.agent);
  let agentId: AgentId;
  let reason: string;
  if (custom) {
    agentId = 'quick';
    reason = 'You chose ' + custom.name;
  } else if (requested !== 'auto') {
    agentId = requested;
    reason = 'You chose ' + AGENTS[requested].name;
  } else if (skill) {
    agentId = skill.agent;
    reason = 'Command ' + skill.command;
  } else {
    const r = routeIntent(userText, { image: hasImage, doc: hasDoc });
    agentId = r.agent;
    reason = r.reason;
  }

  const shownId: string = custom ? custom.id : agentId;
  const archiveInChat = messages.some((m) => m.role === 'user' && (m.parts as { type: string; text?: string }[]).some((p) => p.type === 'text' && typeof p.text === 'string' && p.text.startsWith(FILE_MARK) && /^=== FILE .+ \[\d+\] ===$/m.test(p.text)));
  const incognito = body.incognito === true;
  const memory = !incognito && Array.isArray(body.memory)
    ? (body.memory as unknown[]).filter((m): m is string => typeof m === 'string').map((m) => redactSecrets(m).slice(0, 300)).slice(0, 10)
    : [];

  // MCP servers are only contacted for agents that can use them (and only when some are configured).
  const permissionsResolved = resolvePermissions(body.permissions);
  const mcpServers = (customDef ?? AGENTS[agentId]).tools.includes('mcp') ? listMcpServers().filter((s) => (permissionsResolved['mcp:' + s.id] ?? 'ask') !== 'blocked' && connectorAllowed('mcp:' + s.id, normalizeControls(body.connectorControls))) : [];
  const mcpFound = mcpServers.length > 0 ? await discoverMcp(mcpServers) : [];
  const mcpTools = mcpEntries(mcpFound);
  const disabled = Array.isArray(body.disabledProviders) ? body.disabledProviders.filter((p): p is string => typeof p === 'string' && p in PROVIDER_LABEL) : [];
  const runner = await loadRunnerConfig();
  const plan = planAgent({
    phone: !incognito && runner.bridgeSecret ? (typeof body.id === 'string' ? body.id.slice(0, 80) : 'chat') : undefined,
    agent: agentId,
    mcp: mcpTools,
    controls: normalizeControls(body.connectorControls),
    mentions: cleanMentions(body.mentions),
    knowledge: cleanKnowledge(body.knowledge),
    delegate: agentId === 'auto' && !custom && wantsDelegation(userText) ? chatDelegateHost({ disabled, local: normalizeLocalBrain(body.localBrain), rotation: typeof body.rotation === 'number' ? body.rotation : 0, chains: body.chains && typeof body.chains === 'object' ? (body.chains as Record<string, unknown>) : undefined }) : undefined,
    mcpSummary: mcpSummary(mcpFound, mcpTools),
    def: customDef,
    extraGroups: archiveInChat && !custom && ['coder', 'researcher', 'study'].includes(agentId) ? ['files'] : [],
    whiteboard: typeof body.whiteboard === 'string' ? body.whiteboard.slice(0, BOARD_MAX) : '',
    tz: typeof body.tz === 'string' ? (cleanZone(body.tz) ?? undefined) : undefined,
    messages,
    extraSpecialists: agentId === 'auto' && !custom ? leadList(body.leadAgents) : [],
    persona: normalizePersona(body.persona),
    skill,
    permissions: permissionsResolved,
    memory,
    incognito,
    wantMemoryTool: agentId === 'auto' && wantsMemoryTool(userText),
    profile: incognito ? '' : profileBlock(body.profile),
  });
  const savedChain = body.chains && typeof body.chains === 'object' ? (body.chains as Record<string, unknown>)[agentId] : undefined;
  const order = custom ? custom.chain : Array.isArray(savedChain) ? (savedChain as unknown[]).filter((k): k is string => typeof k === 'string' && k in MODEL_BY_KEY).slice(0, 20) : undefined;
  
  const savedEffort = body.efforts && typeof body.efforts === 'object' ? (body.efforts as Record<string, unknown>)[agentId] : undefined;
  const effort = custom ? custom.effort : effectiveEffort(agentId, typeof savedEffort === 'string' ? (savedEffort as Effort) : null);

  const keepTools = plan.toolset.activeNames.length > 0;
  const tight = !custom && (agentId === 'auto' || agentId === 'quick');
  const history = prepareHistory(messages, { keepTools, maxMessages: tight ? 10 : 24, maxChars: tight ? 12000 : 120000 });
  const estTokens = plan.baseTokens + estimateTokens(historyChars(history));

  const chain = getChain({
    agent: agentId,
    disabled,
    local: normalizeLocalBrain(body.localBrain),
    vision: hasImage,
    docs: hasDoc,
    tools: keepTools,
    estTokens,
    rotation: typeof body.rotation === 'number' ? body.rotation : 0,
    order,
    exact: Boolean(custom),
  });
  if (chain.nodes.length === 0) {
    const why = chain.skipped.length > 0 ? ' (' + chain.skipped.slice(0, 4).map((s) => s.key.split(':')[1] + ': ' + s.why).join('; ') + ')' : '';
    return json(
      { ok: false, code: 'no-model', message: (hasDoc ? 'PDF and audio input need a Google AI Studio key (GEMINI_API_KEY). ' : hasImage ? 'Image input needs GEMINI_API_KEY (or a Groq key for Qwen vision). ' : 'No AI model is available for this request. Set GROQ_API_KEY and GEMINI_API_KEY in Vercel.') + why },
      503,
    );
  }

  const def = customDef ?? AGENTS[agentId];
  let answered: ModelNode | null = null;
  const model = createFailoverModel(chain.nodes, { effort, ttftMs: def.ttftMs, onModel: (n) => (answered = n) });
  const agent = instantiateAgent(plan, model);
  console.log('[chat]', agentId, '~' + estTokens + ' tok', chain.nodes.map((n) => n.def.id).join(' > '), '(' + effort + ')');

  const run = (uiMessages: UIMessage[]) =>
    createAgentUIStreamResponse({
      agent,
      uiMessages,
      onError: friendlyStreamError,
      messageMetadata: ({ part }: { part: { type: string } }) =>
        part.type === 'start' || part.type === 'finish'
          ? { agent: shownId, agentName: def.name, reason, model: (answered as ModelNode | null)?.label ?? chain.nodes[0].label }
          : undefined,
    } as never);

  try {
    let response: Response;
    try {
      response = await run(history);
    } catch (e) {
      if (!keepTools || !/validat|schema|tool/i.test(errMsg(e))) throw e;
      response = await run(prepareHistory(messages, { keepTools: false, maxMessages: 24, maxChars: 120000 }));
    }
    const headers = new Headers(response.headers);
    headers.set('x-agent-id', shownId);
    headers.set('x-agent-name', def.name);
    headers.set('x-agent-reason', reason);
    headers.set('x-agent-node', chain.nodes[0].label);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (e) {
    return json({ ok: false, code: 'agent-error', message: friendlyStreamError(e) }, 500);
  }
}
