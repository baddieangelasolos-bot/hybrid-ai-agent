import { CLIClient } from '@/server/types';
import { send } from '@/server/types';
import { Orchestrator } from '@/lib/orchestrator';
import { createAgentUIStreamResponse, type UIMessage } from 'ai';
import { getChain, createFailoverModel } from '@/lib/failover/index';
import { effectiveEffort, type Effort, AGENTS, normalizeAgent, type AgentId } from '@/lib/agents';
import { planAgent, instantiateAgent } from '@/lib/orchestrator';
import { resolvePermissions } from '@/lib/connectors/permissions';
import { prepareHistory, estimateTokens, historyChars } from '@/lib/history';
import { routeIntent, wantsMemoryTool } from '@/lib/router';
import { normalizePersona } from '@/lib/personas';
import { profileBlock } from '@/lib/profile';
import { MODEL_BY_KEY } from '@/lib/models';
import { detectSkill } from '@/lib/skills';
import { loadSkill } from '@/lib/skills/lazy';
import { redactSecrets } from '@/lib/security';
import { REPLY_MARK, replyForModel } from '@/lib/markers';

function withReadableReplies(m: UIMessage): UIMessage {
  const parts = (m.parts ?? []) as unknown as { type: string; text?: string; mediaType?: string }[];
  if (!parts.some((p) => p.type === 'text' && p.text?.startsWith(REPLY_MARK))) return m;
  return { ...m, parts: parts.map((p) => (p.type === 'text' && p.text?.startsWith(REPLY_MARK) ? { ...p, text: replyForModel(p.text) } : p)) as unknown as UIMessage['parts'] };
}

function lastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return messages[i];
  return undefined;
}

export async function handleChatMessage(client: CLIClient, message: any): Promise<void> {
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