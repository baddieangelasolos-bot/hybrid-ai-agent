import type { ModelDef } from '../models';
import type { Effort } from '../agents';

export function effortOptions(def: ModelDef, effort: Effort): Record<string, Record<string, unknown>> | null {
  switch (def.reasoning) {
    case 'gemini':
      return { google: { thinkingConfig: { thinkingLevel: effort === 'minimal' ? 'low' : effort } } };
    case 'gpt-oss':
      return { groq: { reasoningEffort: effort === 'minimal' ? 'low' : effort } };
    case 'qwen':
      return { groq: { reasoningEffort: effort === 'high' || effort === 'medium' ? 'default' : 'none' } };
    default:
      return null;
  }
}