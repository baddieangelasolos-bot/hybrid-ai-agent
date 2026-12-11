import { CLIClient } from '@/server/types';
import { send } from '@/server/types';
import { searchNative, initializeNativeRag } from '@/lib/rag/index';

export async function handleRAGMessage(client: CLIClient, message: any): Promise<void> {
  const { ws } = client;
  
  try {
    const query = message.query;
    const action = message.action || 'search';
    const collection = message.collection || 'default';
    
    await initializeNativeRag();
    
    if (action === 'search') {
      send(ws, { type: 'stream', token: `🔍 Searching knowledge base for: ${query}\n\n` });
      
      const results = await searchNative(query, {
        topK: 10,
        useAgentic: false,
        useReranker: true,
      });
      
      if (results.length === 0) {
        send(ws, { type: 'stream', token: 'No results found.\n' });
      } else {
        for (const [i, result] of results.entries()) {
          send(ws, { type: 'stream', token: `[${i + 1}] ${result.document.slice(0, 300)}...\n` });
          send(ws, { type: 'stream', token: `    Source: ${result.metadata.source}, Score: ${result.score.toFixed(3)}\n\n` });
        }
      }
    } else if (action === 'ingest') {
      send(ws, { type: 'stream', token: `📥 Ingesting document...\n` });
      send(ws, { type: 'stream', token: 'Ingest not implemented in CLI bridge yet.\n' });
    } else if (action === 'delete') {
      send(ws, { type: 'stream', token: `🗑️ Deleting from knowledge base...\n` });
      send(ws, { type: 'stream', token: 'Delete not implemented in CLI bridge yet.\n' });
    }
    
    send(ws, {
      type: 'complete',
      command: 'rag',
      args: [query],
      response: `RAG ${action} completed`,
    });
  } catch (error) {
    send(ws, {
      type: 'error',
      error: error instanceof Error ? error.message : 'RAG task failed',
    });
  }
}