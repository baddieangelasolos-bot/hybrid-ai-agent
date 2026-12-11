import { CLIClient } from '@/server/types';
import { send } from '@/server/types';
import { browserManager } from '@/lib/browser/manager/manager';

export async function handleBrowseMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const url = message.url;
    
    send(ws, { type: 'stream', token: `🌐 Opening browser session for ${url}...\n` });
    
    const session = await browserManager.createSession({ initialUrl: url });
    
    send(ws, { type: 'stream', token: `✅ Browser session: ${session.id}\n` });
    send(ws, { type: 'stream', token: `📄 Title: ${session.title}\n` });
    send(ws, { type: 'stream', token: `🔗 URL: ${session.url}\n\n` });
    
    const logInterval = setInterval(async () => {
      const logs = await browserManager.getConsoleLogs(session.id);
      if (logs.ok && logs.data?.logs?.length) {
        const recent = logs.data.logs.slice(-5);
        for (const log of recent) {
          send(ws, { type: 'stream', token: `[console:${log.type}] ${log.text}\n` });
        }
      }
    }, 2000);
    
    await new Promise(resolve => setTimeout(resolve, 30000));
    clearInterval(logInterval);
    
    await browserManager.closeSession(session.id);
    
    send(ws, {
      type: 'complete',
      command: 'browse',
      args: [url],
      response: `Browser session completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Browse task failed',
    });
  }
}