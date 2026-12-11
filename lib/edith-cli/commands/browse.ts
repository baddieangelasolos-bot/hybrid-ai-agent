import { CLIClient } from '../types';

export async function handleBrowseMessage(
  client: CLIClient,
  url: string
): Promise<void> {
  await client.browse(url);
}

export async function handleBrowseCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  if (!args[0]) {
    console.log('Usage: browse <url>');
    return;
  }
  await handleBrowseMessage(client, args[0]);
}