import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Mock environment variables
vi.stubGlobal('process', {
  ...process,
  env: {
    ...process.env,
    APP_PASSWORD: 'testpassword123',
    GEMINI_API_KEY: 'test-gemini-key',
    GROQ_API_KEY: 'test-groq-key',
    TAVILY_API_KEY: 'test-tavily-key',
  },
});

// Mock fetch globally
global.fetch = vi.fn();