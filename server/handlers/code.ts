import { CLIClient } from '@/server/types';
import { send } from '@/server/types';
import { edithCodeManager } from '@/lib/edith-code/manager';

export async function handleCodeMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const task = message.task;
    const repository = message.repository;
    const branch = message.branch || `edith-code-${Date.now()}`;
    const mode = message.mode || 'plan';
    
    send(ws, { type: 'stream', token: '🔧 Creating coding session...\n' });
    
    const session = await edithCodeManager.createSession({
      userId: client.userId,
      title: task,
      goal: task,
      repository,
      branch,
      mode: mode as 'plan' | 'build',
    });
    
    send(ws, { type: 'stream', token: `✅ Session created: ${session.id}\n` });
    send(ws, { type: 'stream', token: `📝 Mode: ${session.mode}\n` });
    send(ws, { type: 'stream', token: `🌿 Branch: ${session.branch}\n` });
    send(ws, { type: 'stream', token: `📁 Repository: ${session.repository || 'current'}\n\n` });
    
    if (mode === 'plan') {
      send(ws, { type: 'stream', token: '📋 Plan mode - session ready for planning\n' });
    } else if (mode === 'build') {
      send(ws, { type: 'stream', token: '🏗️ Build mode - session ready for execution\n' });
    }
    
    send(ws, {
      type: 'complete',
      command: 'code',
      args: [task],
      response: `Coding session ${session.id} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'Code task failed',
    });
  }
}