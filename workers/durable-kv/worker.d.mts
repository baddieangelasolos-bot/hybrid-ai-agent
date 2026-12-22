export function handle(request: Request, env: { EDITH_KV_TOKEN?: string; DB?: unknown }, now?: () => number): Promise<Response>;
declare const worker: { fetch(request: Request, env: { EDITH_KV_TOKEN?: string; DB?: unknown }): Promise<Response> };
export default worker;
