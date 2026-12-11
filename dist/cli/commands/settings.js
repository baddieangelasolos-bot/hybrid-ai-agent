export async function handleSettingsMessage(client, action, options = {}) {
    await client.settings(action, options);
}
export async function handleSettingsCommand(client, args) {
    const action = args[0] || 'get';
    const key = args[1];
    const value = args.slice(2).join(' ');
    await handleSettingsMessage(client, action, { key, value });
}
