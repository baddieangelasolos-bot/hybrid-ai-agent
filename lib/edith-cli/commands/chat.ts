import { CLIClient, ChatOptions } from '../types';

export async function handleChatMessage(
  client: CLIClient,
  message: string,
  options: ChatOptions = {}
): Promise<string> {
  return client.chat(message, options);
}

export async function handleChatCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  const message = args.join(' ');
  if (!message) {
    console.log('Usage: chat <message>');
    return;
  }
  await handleChatMessage(client, message);
}