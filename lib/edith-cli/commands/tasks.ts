import { CLIClient, TaskAction } from '../types';

export async function handleTasksMessage(
  client: CLIClient,
  action: TaskAction,
  options: Record<string, unknown> = {}
): Promise<void> {
  await client.tasks(action, options);
}

export async function handleTasksCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  const action = (args[0] as TaskAction) || 'list';
  const filter = args.slice(1).join(' ');
  await handleTasksMessage(client, action, { filter });
}