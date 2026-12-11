import { AGENTS, effectiveChain, type AgentId } from '../agents';
import { catalogHas, kickCatalogRefresh, type Catalog } from '../catalog';
import { MODEL_BY_KEY, providerConfigured, type ModelDef, type Provider } from '../models';
import { cooldownRemaining } from './cooldown';
import type { ModelNode } from './types';
import { createNode } from './node-factory';
import type { Chain, ChainRequest } from './types';
import { getLocalBrainManager } from '../local-brain/manager';

export function getChain(req: ChainRequest): Chain {
  kickCatalogRefresh();
  void AGENTS[req.agent as AgentId];
  const skipped: Chain['skipped'] = [];
  const keys = [...effectiveChain(req.agent as AgentId, req.order)];
  const primaryGemini = process.env.AGENT_PRIMARY_GEMINI?.trim();
  const primaryGroq = process.env.AGENT_PRIMARY_GROQ?.trim();
  const override = req.agent === 'auto' ? primaryGroq && 'groq:' + primaryGroq : primaryGemini && 'gemini:' + primaryGemini;
  if (override && MODEL_BY_KEY[override]) keys.unshift(override);

  const localManager = getLocalBrainManager();
  const localEnabled = localManager.isEnabled();
  const localAvailable = localEnabled && localManager.shouldUseLocal();

  if (localAvailable) {
    const localModels = localManager.getAllModels();
    for (const model of localModels) {
      if (model.status === 'available') {
        const key = `local:${model.id}`;
        if (!keys.includes(key)) {
          keys.push(key);
        }
      }
    }
  }

  const nodes: ModelNode[] = [];
  for (const key of [...new Set(keys)]) {
    const def = MODEL_BY_KEY[key];
    if (!def) continue;
    if (def.provider !== 'kilo' && def.provider !== 'local' && !providerConfigured(def.provider)) {
      skipped.push({ key, why: 'no API key' });
      continue;
    }
    if (req.vision && !def.vision) {
      skipped.push({ key, why: 'no image input' });
      continue;
    }
    if (req.docs && !def.docs) {
      skipped.push({ key, why: 'no PDF/audio input' });
      continue;
    }
    if (req.tools && !def.tools) {
      skipped.push({ key, why: 'no tool calling' });
      continue;
    }
    if (def.provider !== 'local' && !catalogHas(def.provider, def.id)) {
      skipped.push({ key, why: 'not in provider catalog' });
      continue;
    }
    if (def.inTpm && req.estTokens && req.estTokens + Math.min(def.maxOut, 1500) > def.inTpm) {
      skipped.push({ key, why: 'request too large for its free per-minute limit' });
      continue;
    }
    const node = createNode(def);
    if (node) nodes.push(node);
  }

  const healthy = nodes.filter((n) => cooldownRemaining(n.key) === 0);
  const cooled = nodes.filter((n) => cooldownRemaining(n.key) > 0);
  const r = Number.isFinite(req.rotation) && healthy.length > 1 ? Math.abs(Math.floor(req.rotation as number)) % healthy.length : 0;
  return { nodes: [...healthy.slice(r), ...healthy.slice(0, r), ...cooled], skipped };
}