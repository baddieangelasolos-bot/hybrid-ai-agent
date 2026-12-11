import { CLIClient, SettingsAction } from '../types';

export async function handleSettingsMessage(
  client: CLIClient,
  action: SettingsAction,
  options: Record<string, unknown> = {}
): Promise<void> {
  await client.settings(action, options);
}

export async function handleSettingsCommand(
  client: CLIClient,
  args: string[]
): Promise<void> {
  const action = (args[0] as SettingsAction) || 'get';
  const key = args[1];
  const value = args.slice(2).join(' ');
  await handleSettingsMessage(client, action, { key, value });
}