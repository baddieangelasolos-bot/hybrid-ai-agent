import { requireAuth } from '@/lib/auth';
import { getLocalBrainManager } from '@/lib/local-brain/manager';
import { getModelRegistry } from '@/lib/local-brain/registry';
import { errMsg, json } from '@/lib/http';
import { redactSecrets } from '@/lib/security';

export const runtime = 'nodejs';
export const maxDuration = 300;

function safe(e: unknown): string {
  return redactSecrets(errMsg(e)).slice(0, 160);
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') ?? 'health';

  const manager = getLocalBrainManager();
  const registry = getModelRegistry();

  try {
    switch (action) {
      case 'health': {
        const health = await manager.checkHealth();
        return json({ ok: true, health: manager.getHealth(), ...health });
      }

      case 'models': {
        const forceRefresh = searchParams.get('refresh') === 'true';
        const models = await manager.listModels(forceRefresh);
        return json({ ok: true, models });
      }

      case 'model': {
        const modelId = searchParams.get('id');
        if (!modelId) {
          return json({ ok: false, error: 'Model ID required' }, 400);
        }
        const model = manager.getModel(modelId);
        if (!model) {
          return json({ ok: false, error: 'Model not found' }, 404);
        }
        return json({ ok: true, model });
      }

      case 'registry': {
        const models = registry.getAllModels();
        return json({ ok: true, models });
      }

      case 'available': {
        const models = registry.getAvailableModels();
        return json({ ok: true, models });
      }

      case 'capabilities': {
        const capability = searchParams.get('capability') as 'chat' | 'code' | 'vision' | 'embedding' | null;
        if (!capability) {
          return json({ ok: false, error: 'Capability required' }, 400);
        }
        const models = registry.getModelsByCapability(capability);
        return json({ ok: true, models });
      }

      case 'config': {
        return json({ ok: true, config: manager.getConfig() });
      }

      default: {
        return json({ ok: false, error: 'Unknown action' }, 400);
      }
    }
  } catch (error) {
    console.error('[local-brain] GET error:', error);
    return json({ ok: false, error: safe(error) }, 500);
  }
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') ?? 'config';

  const manager = getLocalBrainManager();
  const registry = getModelRegistry();

  try {
    switch (action) {
      case 'config': {
        const body = await req.json();
        const config = manager.updateConfig(body);
        return json({ ok: true, config });
      }

      case 'pull': {
        const body = await req.json();
        const { model, onProgress } = body;
        if (!model) {
          return json({ ok: false, error: 'Model name required' }, 400);
        }

        await manager.pullModel(model, onProgress ? (progress) => {
          // Progress callback would need SSE or WebSocket for real-time updates
          console.log('[local-brain] Pull progress:', progress);
        } : undefined);

        const pulledModel = manager.getModel(model);
        return json({ ok: true, model: pulledModel });
      }

      case 'remove': {
        const body = await req.json();
        const { model } = body;
        if (!model) {
          return json({ ok: false, error: 'Model name required' }, 400);
        }

        await manager.removeModel(model);
        return json({ ok: true });
      }

      case 'set-default': {
        const body = await req.json();
        const { model } = body;
        if (!model) {
          return json({ ok: false, error: 'Model name required' }, 400);
        }

        manager.setDefaultModel(model);
        return json({ ok: true, defaultModel: model });
      }

      case 'refresh': {
        await registry.refresh();
        return json({ ok: true, models: registry.getAllModels() });
      }

      case 'health-check': {
        const results = await registry.checkAllModelsHealth();
        return json({ ok: true, health: Object.fromEntries(results) });
      }

      default: {
        return json({ ok: false, error: 'Unknown action' }, 400);
      }
    }
  } catch (error) {
    console.error('[local-brain] POST error:', error);
    return json({ ok: false, error: safe(error) }, 500);
  }
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const model = searchParams.get('model');

  if (!model) {
    return json({ ok: false, error: 'Model name required' }, 400);
  }

  const manager = getLocalBrainManager();

  try {
    await manager.removeModel(model);
    return json({ ok: true });
  } catch (error) {
    console.error('[local-brain] DELETE error:', error);
    return json({ ok: false, error: safe(error) }, 500);
  }
}