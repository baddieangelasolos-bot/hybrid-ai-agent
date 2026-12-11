export async function handleResearchMessage(client, query) {
    await client.research(query);
}
export async function handleResearchCommand(client, args) {
    const query = args.join(' ');
    if (!query) {
        console.log('Usage: research <query>');
        return;
    }
    await handleResearchMessage(client, query);
}
