export async function handleChatMessage(client, message, options = {}) {
    return client.chat(message, options);
}
export async function handleChatCommand(client, args) {
    const message = args.join(' ');
    if (!message) {
        console.log('Usage: chat <message>');
        return;
    }
    await handleChatMessage(client, message);
}
