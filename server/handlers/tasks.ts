import { CLIClient } from '@/server/types';
import { send } from '@/server/types';

export async function handleTasksMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const action = message.action || 'list';
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    
    let url = `${baseUrl}/api/tasks`;
    let method = 'GET';
    let body: string | undefined;
    
    if (action === 'create') {
      method = 'POST';
      body = JSON.stringify(message.options || {});
    } else if (action !== 'list') {
      url += `/${message.taskId}`;
      if (action === 'cancel') method = 'DELETE';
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
      command: 'tasks',
      args: [action],
      response: `Tasks ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Tasks task failed',
    });
  }
}