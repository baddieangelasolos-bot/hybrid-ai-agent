export async function handleCodeMessage(client, task, options = {}) {
    await client.code(task, options);
}
export async function handleCodeCommand(client, args) {
    const task = args.join(' ');
    if (!task) {
        console.log('Usage: code <task>');
        return;
    }
    await handleCodeMessage(client, task);
}
