import { redactSecrets } from '../../security';

export interface GhCfg {
  token: string;
  repo: string;
  branch: string;
}

export function ghConfig(): GhCfg {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || 'main';
  if (!token || !repo) throw new Error('GitHub is not configured: set GITHUB_TOKEN and GITHUB_REPO.');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('GITHUB_REPO must look like owner/name.');
  return { token, repo, branch };
}

export function createGhClient(cfgOf: () => GhCfg) {
  return async (path: string, init: { method?: string; body?: string; params?: Record<string, string>; accept?: string; raw?: boolean } = {}): Promise<unknown> => {
    const { token } = cfgOf();
    let url = 'https://api.github.com' + path;
    if (init.params) {
      const sp = new URLSearchParams(init.params);
      url += '?' + sp.toString();
    }
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      body: init.body,
      headers: {
        Accept: init.accept ?? 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error('GitHub ' + res.status + ': ' + redactSecrets(text).slice(0, 300));
    if (init.raw) return text;
    return text ? (JSON.parse(text) as unknown) : null;
  };
}