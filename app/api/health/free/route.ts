import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { MODELS } from '@/lib/models';
import { providerResilience, getProviderHealth } from '@/lib/provider-resilience';
import { freeOnlyPolicy, getFreeModelsByProvider, freeModelCounts } from '@/lib/free-only-router';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  try {
    const providerHealth = providerResilience.getProviderHealth();
    const anyHealthy = providerResilience.anyProviderHealthy();
    const freeCounts = freeModelCounts();

    const freeModelsByProvider = getFreeModelsByProvider(freeOnlyPolicy);

    const blockedKeys = [...freeOnlyPolicy.blockedModelKeys];
    const blockedProviders = [...freeOnlyPolicy.blockedProviders];

    return json({
      ok: true,
      at: Date.now(),
      policy: {
        enforceFreeOnly: freeOnlyPolicy.enforceFreeOnly,
        blockedModelKeys: blockedKeys,
        blockedProviders: blockedProviders,
      },
      providers: providerHealth,
      anyProviderHealthy: anyHealthy,
      freeModelCounts: freeCounts,
      freeModelsByProvider: freeModelsByProvider,
      totalModels: MODELS.length,
      freeModels: MODELS.filter((m) => m.free.toLowerCase().includes('free') || m.free.includes('$0.00')).length,
      paidModels: MODELS.filter((m) => !m.free.toLowerCase().includes('free') && !m.free.includes('$0.00')).length,
    });
  } catch (e) {
    return json({ ok: false, code: 'internal-error', message: errMsg(e) }, 500);
  }
}
