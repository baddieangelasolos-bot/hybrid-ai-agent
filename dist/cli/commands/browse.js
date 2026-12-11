export async function handleBrowseMessage(client, url) {
    await client.browse(url);
}
export async function handleBrowseCommand(client, args) {
    if (!args[0]) {
        console.log('Usage: browse <url>');
        return;
    }
    await handleBrowseMessage(client, args[0]);
}
