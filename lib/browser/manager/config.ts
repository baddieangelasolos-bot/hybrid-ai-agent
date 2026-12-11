import { BrowserViewport } from './types';

export interface BrowserConfig {
  headless: boolean;
  defaultViewport: BrowserViewport;
  launchArgs: string[];
  userAgent: string;
  navigationTimeout: number;
  actionTimeout: number;
  maxLogs: number;
}

export const DEFAULT_CONFIG: BrowserConfig = {
  headless: true,
  defaultViewport: { width: 1280, height: 720 },
  launchArgs: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  navigationTimeout: 30000,
  actionTimeout: 10000,
  maxLogs: 1000,
};