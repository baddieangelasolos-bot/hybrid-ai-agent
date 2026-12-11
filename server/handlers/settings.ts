import { CLIClient } from '@/server/types';
import { send } from '@/server/types';

export async function handleSettingsMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const action = message.action || 'get';
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    
    let url = `${baseUrl}/api/settings`;
    let method = 'GET';
    let body: string | undefined;
    
    if (action === 'set') {
      method = 'POST';
      body = JSON.stringify(message.options || {});
    }
    
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': client.cookies,
      },
      body,
    });
    
    const data = await response.json();
    
    if (data.ok) {
      send(ws, { type: 'stream', token: JSON.stringify(data, null, 2) + '\n' });
    } else {
      send(ws, { type: 'stream', token: `Error: ${data.message}\n` });
    }
    
    send(ws, {
      type: 'complete',
      command: 'settings',
      args: [action],
      response: `Settings ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Settings task failed',
    });
  }
}