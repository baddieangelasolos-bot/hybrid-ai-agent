export async function handleTasksMessage(client, action, options = {}) {
    await client.tasks(action, options);
}
export async function handleTasksCommand(client, args) {
    const action = args[0] || 'list';
    const filter = args.slice(1).join(' ');
    await handleTasksMessage(client, action, { filter });
}
