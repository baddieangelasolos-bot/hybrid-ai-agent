import { setupHTTPServer } from './http';

async function main() {
  try {
    await setupHTTPServer();
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

main();