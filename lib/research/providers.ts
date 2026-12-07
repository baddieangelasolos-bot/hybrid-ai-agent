export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  score?: number;
  metadata?: Record<string, unknown>;
}

export interface SearchOptions {
  maxResults?: number;
  recencyDays?: number;
  safeSearch?: boolean;
}

export interface SearchProvider {
  name: string;
  search(query: string, options?: SearchOptions): Promise<SearchResult[]>;
  rateLimit?: {
    requestsPerMinute: number;
    requestsPerDay: number;
  };
}

export class ProviderRegistry {
  private providers = new Map<string, SearchProvider>();
  private availability = new Map<string, boolean>();

  register(provider: SearchProvider): void {
    this.providers.set(provider.name, provider);
    this.availability.set(provider.name, true);
  }

  get(name: string): SearchProvider | undefined {
    return this.providers.get(name);
  }

  getAll(): SearchProvider[] {
    return Array.from(this.providers.values());
  }

  getAvailable(): SearchProvider[] {
    return this.getAll().filter((p) => this.availability.get(p.name) === true);
  }

  setAvailability(name: string, available: boolean): void {
    this.availability.set(name, available);
  }

  isAvailable(name: string): boolean {
    return this.availability.get(name) === true;
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  remove(name: string): boolean {
    this.availability.delete(name);
    return this.providers.delete(name);
  }

  clear(): void {
    this.providers.clear();
    this.availability.clear();
  }
}

export const providerRegistry = new ProviderRegistry();