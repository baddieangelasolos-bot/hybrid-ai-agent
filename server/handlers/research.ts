import { CLIClient } from '@/server/types';
import { send } from '@/server/types';

export async function handleResearchMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const query = message.query;
    
    send(ws, { type: 'stream', token: `🔍 Starting research on: ${query}\n\n` });
    
    const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': client.cookies,
      },
      body: JSON.stringify({ query, fullResearch: true }),
    });
    
    if (!response.ok) {
      throw new Error('Research API request failed');
    }
    
    const data = await response.json();
    
    if (data.ok && data.session) {
      send(ws, { type: 'stream', token: `📚 Research session: ${data.session.id}\n` });
      send(ws, { type: 'stream', token: `📋 Plan: ${data.session.plan}\n\n` });
      
      if (data.session.synthesis) {
        send(ws, { type: 'stream', token: data.session.synthesis + '\n\n' });
      }
      
      if (data.session.citations && data.session.citations.length > 0) {
        send(ws, { type: 'stream', token: '📖 Citations:\n' });
        for (const citation of data.session.citations) {
          send(ws, { type: 'stream', token: `[${citation.id}] ${citation.title} - ${citation.url}\n` });
        }
      }
    }
    
    send(ws, {
      type: 'complete',
      command: 'research',
      args: [query],
      response: 'Research completed',
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Research task failed',
    });
  }
}