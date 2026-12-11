import { QueryPlan, SubQuery } from './types';

export class QueryPlanner {
  private model: string;

  constructor(model?: string) {
    this.model = model ?? 'kilo-auto/free';
  }

  async plan(query: string, context?: string): Promise<QueryPlan> {
    const subQueries = await this.decomposeQuery(query);
    const strategy = this.determineStrategy(subQueries);

    return {
      originalQuery: query,
      subQueries,
      strategy,
      estimatedSteps: subQueries.length,
    };
  }

  private async decomposeQuery(query: string): Promise<SubQuery[]> {
    const lower = query.toLowerCase();
    const subQueries: SubQuery[] = [];

    if (lower.includes('compare') || lower.includes('vs') || lower.includes('versus') || lower.includes('difference')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Compare and contrast: ${query}`,
        type: 'comparison',
        priority: 1,
      });
    }

    if (lower.includes('summary') || lower.includes('summarize') || lower.includes('overview')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Provide a comprehensive summary of: ${query}`,
        type: 'summary',
        priority: 1,
      });
    }

    if (lower.includes('how') || lower.includes('why') || lower.includes('what') || lower.includes('when') || lower.includes('who')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: query,
        type: 'fact',
        priority: 2,
      });
    }

    if (lower.includes('latest') || lower.includes('recent') || lower.includes('current') || lower.includes('2024') || lower.includes('2025')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Latest information about: ${query}`,
        type: 'exploration',
        priority: 1,
      });
    }

    if (subQueries.length === 0) {
      subQueries.push({
        id: crypto.randomUUID(),
        query,
        type: 'fact',
        priority: 1,
      });
    }

    return subQueries.slice(0, 3);
  }

  private determineStrategy(subQueries: SubQuery[]): 'parallel' | 'sequential' | 'adaptive' {
    const hasDependencies = subQueries.some(q => q.dependsOn && q.dependsOn.length > 0);
    if (hasDependencies) return 'sequential';
    if (subQueries.length > 1) return 'parallel';
    return 'adaptive';
  }
}

export function planQuery(query: string, model?: string): Promise<QueryPlan> {
  const planner = new QueryPlanner(model);
  return planner.plan(query);
}