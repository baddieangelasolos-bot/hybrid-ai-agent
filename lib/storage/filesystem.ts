import { StorageAdapter } from './types';

export class FileSystemStorageAdapter implements StorageAdapter {
  private basePath: string;
  private fs: typeof import('fs/promises') | null = null;
  private path: typeof import('path') | null = null;

  constructor(basePath: string = './data') {
    this.basePath = basePath;
  }

  private async getFs() {
    if (!this.fs) {
      this.fs = await import('fs/promises');
      this.path = await import('path');
    }
    return { fs: this.fs!, path: this.path! };
  }

  private async getPath(key: string): Promise<string> {
    const { path } = await this.getFs();
    return path.join(this.basePath, `${key}.json`);
  }

  async load<T>(key: string): Promise<T | null> {
    try {
      const { fs, path } = await this.getFs();
      const filePath = await this.getPath(key);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      console.error(`[storage:filesystem] could not load ${key}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const { fs, path } = await this.getFs();
    const filePath = await this.getPath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  async delete(key: string): Promise<void> {
    try {
      const { fs, path } = await this.getFs();
      const filePath = await this.getPath(key);
      await fs.unlink(filePath);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
  }

  async list(prefix?: string): Promise<string[]> {
    try {
      const { fs, path } = await this.getFs();
      const dirPath = path.join(this.basePath, prefix || '');
      await fs.mkdir(dirPath, { recursive: true });
      const files = await fs.readdir(dirPath);
      return files
        .filter(f => f.endsWith('.json'))
        .map(f => f.slice(0, -5));
    } catch {
      return [];
    }
  }

  async isConfigured(): Promise<boolean> {
    return Boolean(typeof process !== 'undefined' && process.versions?.node);
  }

  getType(): string {
    return 'filesystem';
  }
}