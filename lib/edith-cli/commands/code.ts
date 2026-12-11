import { CLIClient, CodeOptions } from '../types';

export async function handleCodeMessage(
  client: CLIClient,
  task: string,
  options: CodeOptions = {}
): Promise<void> {
  await client.code(task, options);
}

export async function handleCodeCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  const task = args.join(' ');
  if (!task) {
    console.log('Usage: code <task>');
    return;
  }
  await handleCodeMessage(client, task);
}