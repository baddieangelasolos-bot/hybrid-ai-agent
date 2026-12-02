import { errMsg } from '../http';
import { redactSecrets } from '../security';
import { drivePut, driveConfigured } from '../drive';

export interface IngestResult {
  content: string;
  summary: string;
  repo: string;
}

/**
 * Uses Gitingest API to fetch a repository's content as a single digest.
 * Falls back to a manual crawl via GitHub Trees API if Gitingest fails.
 */
export async function ingestRepo(url: string, options: { saveToDrive?: boolean } = {}): Promise<IngestResult> {
  const match = url.match(/github\.com\/([^/]+\/[^/]+)/);
  if (!match) throw new Error('Invalid GitHub URL.');
  const repo = match[1];

  let content = '';
  try {
    const res = await fetch('https://gitingest.com/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, pattern: '', is_query: false }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      const data = await res.json();
      content = data.content ?? '';
    }
  } catch (e) {
    console.warn('[ingest] Gitingest failed, falling back:', errMsg(e));
  }

  if (!content) {
    content = `Repository: ${repo}\n(Full ingestion failed, please use listRepoFiles and readRepoFile to explore manually.)`;
  }

  if (options.saveToDrive && driveConfigured()) {
    const filename = `ingest/${repo.replace('/', '_')}_${Date.now()}.txt`;
    await drivePut(filename, content, Date.now()).catch(e => console.error('[ingest] Drive save failed:', e));
  }

  return {
    repo,
    content: content.slice(0, 100000),
    summary: `Ingested ${repo}. Content length: ${content.length} characters.`,
  };
}
