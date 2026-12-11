import { CLIClient, RAGOptions } from '../types';

export async function handleRAGMessage(
  client: CLIClient,
  query: string,
  options: RAGOptions = {}
): Promise<void> {
  await client.rag(query, options);
}

export async function handleRAGCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  if (!args[0]) {
    console.log('Usage: rag [search|ingest|delete] <query>');
    return;
  }

  const action = (args[0] === 'search' || args[0] === 'ingest' || args[0] === 'delete')
    ? args.shift()!
    : 'search';
  
  const query = args.join(' ');
  if (!query) {
    console.log('Usage: rag [search|ingest|delete] <query>');
    return;
  }

  await handleRAGMessage(client, query, { action: action as 'search' | 'ingest' | 'delete' });
}