import { CLIClient } from '../types';

export async function handleResearchMessage(
  client: CLIClient,
  query: string
): Promise<void> {
  await client.research(query);
}

export async function handleResearchCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  const query = args.join(' ');
  if (!query) {
    console.log('Usage: research <query>');
    return;
  }
  await handleResearchMessage(client, query);
}