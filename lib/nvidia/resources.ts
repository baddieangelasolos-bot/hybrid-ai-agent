/**
 * NVIDIA Resources Integration
 * Inspects build.nvidia.com for free skills, blueprints, and NIM models.
 * Provides a catalog of free NVIDIA NIM models that can be used as local or
 * remote model backends for EDITH.
 */

export interface NvidiaResource {
  id: string;
  name: string;
  type: 'nim-model' | 'blueprint' | 'skill' | 'microservice';
  provider: 'nvidia';
  url: string;
  description: string;
  free: boolean;
  gpuRequired?: string;
  contextLength?: number;
  capabilities: ('chat' | 'code' | 'vision' | 'embedding' | 'audio' | 'reasoning' | 'docs')[];
  tags: string[];
  lastChecked: number;
}

export interface NvidiaCatalog {
  resources: NvidiaResource[];
  totalFree: number;
  totalPaid: number;
  lastUpdated: number;
}

/** Known free NVIDIA NIM models and resources from build.nvidia.com. */
const KNOWN_NVIDIA_RESOURCES: NvidiaResource[] = [
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b',
    name: 'Nemotron 3 Ultra 550B',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/nvidia/nemotron-3-ultra-550b-a55b',
    description: 'Large language model for deep reasoning, coding, and research. 1M context.',
    free: true,
    contextLength: 1_000_000,
    capabilities: ['chat', 'code', 'reasoning'],
    tags: ['nvidia', 'nim', 'free', 'reasoning', 'coding', 'research'],
    lastChecked: 0,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl',
    name: 'Nemotron 3.5 Super VL',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/nvidia/nemotron-3.5-super-vl',
    description: 'Multimodal vision-language model. 1M context, image and document understanding.',
    free: true,
    contextLength: 1_000_000,
    capabilities: ['chat', 'vision', 'code', 'docs'],
    tags: ['nvidia', 'nim', 'free', 'vision', 'multimodal', 'coding'],
    lastChecked: 0,
  },
  {
    id: 'nvidia/nemotron-3.5-lightning',
    name: 'Nemotron 3.5 Lightning',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/nvidia/nemotron-3.5-lightning',
    description: 'Fast 1M context text model for agent fallback and quick responses.',
    free: true,
    contextLength: 1_000_000,
    capabilities: ['chat', 'code', 'reasoning'],
    tags: ['nvidia', 'nim', 'free', 'fast', 'agent-fallback'],
    lastChecked: 0,
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    name: 'Nemotron 3 Nano Omni 30B',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    description: 'Compact multimodal reasoning model for fallback and edge deployment.',
    free: true,
    contextLength: 256_000,
    capabilities: ['chat', 'vision', 'code', 'reasoning'],
    tags: ['nvidia', 'nim', 'free', 'compact', 'multimodal', 'reasoning'],
    lastChecked: 0,
  },
  {
    id: 'nvidia/baidu/ernie-5.5-flash-preview',
    name: 'ERNIE 5.5 Flash',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/baidu/ernie-5.5-flash-preview',
    description: 'Fast general-purpose model with 128K context.',
    free: true,
    contextLength: 128_000,
    capabilities: ['chat', 'code'],
    tags: ['nvidia', 'nim', 'free', 'fast', 'general-purpose'],
    lastChecked: 0,
  },
  {
    id: 'nvidia/liquid/lfm-3-1.7b',
    name: 'Liquid LFM 3 1.7B',
    type: 'nim-model',
    provider: 'nvidia',
    url: 'https://build.nvidia.com/liquid/lfm-3-1.7b',
    description: 'Ultra-light instant fallback model with 262K context.',
    free: true,
    contextLength: 262_144,
    capabilities: ['chat', 'code'],
    tags: ['nvidia', 'nim', 'free', 'ultra-light', 'fallback'],
    lastChecked: 0,
  },
];

/**
 * NVIDIA Resources Manager
 * Fetches and manages NVIDIA NIM model catalog from build.nvidia.com.
 */
export class NvidiaResourcesManager {
  private resources: NvidiaResource[] = [...KNOWN_NVIDIA_RESOURCES];
  private lastFetch: number = 0;
  private fetchInterval = 60 * 60 * 1000; // 1 hour

  /** Get all known NVIDIA resources. */
  getResources(): NvidiaResource[] {
    return [...this.resources];
  }

  /** Get only free NVIDIA resources. */
  getFreeResources(): NvidiaResource[] {
    return this.resources.filter((r) => r.free);
  }

  /** Get resources by capability. */
  getResourcesByCapability(capability: 'chat' | 'code' | 'vision' | 'embedding' | 'audio'): NvidiaResource[] {
    return this.resources.filter((r) => r.capabilities.includes(capability));
  }

  /** Get a resource by ID. */
  getResource(id: string): NvidiaResource | undefined {
    return this.resources.find((r) => r.id === id);
  }

  /** Simulate fetching from build.nvidia.com (metadata only, no tokens spent). */
  async refreshFromBuildNvidia(): Promise<NvidiaCatalog> {
    const now = Date.now();
    if (now - this.lastFetch < this.fetchInterval) {
      return this.getCatalog();
    }

    try {
      // Try to fetch from build.nvidia.com (metadata endpoint, free, no auth)
      const res = await fetch('https://build.nvidia.com/api/nims', {
        signal: AbortSignal.timeout(10000),
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        // Merge remote resources with known ones
        this.mergeRemoteResources(data);
      }
    } catch {
      // Fall back to known resources if fetch fails
    }

    this.lastFetch = now;
    return this.getCatalog();
  }

  private mergeRemoteResources(remoteData: any): void {
    if (!remoteData || !Array.isArray(remoteData)) return;
    for (const item of remoteData) {
      if (!item.id || !item.name) continue;
      const existing = this.resources.find((r) => r.id === item.id);
      if (existing) {
        existing.lastChecked = Date.now();
        if (item.description) existing.description = item.description;
        if (item.contextLength) existing.contextLength = item.contextLength;
      } else {
        this.resources.push({
          id: item.id,
          name: item.name || item.id,
          type: item.type ?? 'nim-model',
          provider: 'nvidia',
          url: item.url ?? `https://build.nvidia.com/${item.id}`,
          description: item.description ?? '',
          free: item.free ?? true,
          gpuRequired: item.gpuRequired,
          contextLength: item.contextLength,
          capabilities: item.capabilities ?? ['chat'],
          tags: item.tags ?? [],
          lastChecked: Date.now(),
        });
      }
    }
  }

  /** Get catalog summary. */
  getCatalog(): NvidiaCatalog {
    const free = this.getFreeResources();
    return {
      resources: [...this.resources],
      totalFree: free.length,
      totalPaid: this.resources.length - free.length,
      lastUpdated: this.lastFetch,
    };
  }

  /** Check if a specific NVIDIA model is free. */
  isFree(modelId: string): boolean {
    const r = this.resources.find((x) => x.id === modelId || x.name === modelId);
    return r ? r.free : false;
  }
}

export const nvidiaResources = new NvidiaResourcesManager();
