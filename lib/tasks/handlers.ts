import { readPage } from '../reader';
import { searchWeb } from '../search';
import { registerTaskHandler } from './engine';

/**
 * Built-in durable task handlers. Each one is resumable: progress and partial results
 * are checkpointed after every step, so an interrupted worker tick can continue where
 * it stopped without repeating side effects.
 */

export function registerBuiltinTaskHandlers(): void {
  registerTaskHandler('research', async (ctx) => {
    const sources: { title: string; url: string; snippet: string }[] = [];
    const checkpoint = (ctx.task.checkpoint ?? {}) as { queriesDone?: string[]; sources?: typeof sources };
    const done = new Set(checkpoint.queriesDone ?? []);
    if (checkpoint.sources) sources.push(...checkpoint.sources);

    const queries = [ctx.task.request]
      .concat(((ctx.task.checkpoint?.extraQueries as string[]) ?? []).slice(0, 2))
      .map((q) => q.slice(0, 300));

    await ctx.setPhase('searching', 'Looking for sources', 10);
    let provider = '';
    for (const q of queries) {
      if (done.has(q)) continue;
      const out = await searchWeb(q, 5);
      if (out.ok) {
        provider = out.provider;
        for (const r of out.results) {
          if (!sources.some((s) => s.url === r.url)) sources.push(r);
        }
      } else {
        await ctx.log('Search failed for "' + q + '": ' + (out.error ?? 'unknown reason'));
      }
      done.add(q);
      await ctx.checkpoint({ queriesDone: [...done], sources }, 'Searched: ' + q, Math.min(60, 10 + done.size * 20));
    }

    if (sources.length === 0) {
      throw new Error('No search provider returned results; research is unavailable rather than invented.');
    }

    await ctx.setPhase('reading', 'Reading the most relevant pages', 70);
    const readNotes: string[] = [];
    const pagesDone = new Set(((ctx.task.checkpoint?.pagesDone as string[]) ?? []));
    for (const s of sources.slice(0, 3)) {
      if (pagesDone.has(s.url)) continue;
      const page = await readPage(s.url);
      if (page.ok) {
        readNotes.push('Source: ' + s.url + '\n' + page.content.slice(0, 2000));
      } else {
        await ctx.log('Could not read ' + s.url + ': ' + (page.error ?? 'unknown reason'));
      }
      pagesDone.add(s.url);
      await ctx.checkpoint({ queriesDone: [...done], sources, pagesDone: [...pagesDone], readNotes }, 'Read ' + pagesDone.size + ' page(s)', Math.min(90, 70 + pagesDone.size * 7));
    }

    const cited = sources.map((s, i) => (i + 1) + '. ' + s.title + ' - ' + s.url).join('\n');
    const summary =
      'Research collected ' + sources.length + ' source(s)' + (provider ? ' via ' + provider : '') + '.\n\nSources:\n' + cited +
      (readNotes.length > 0 ? '\n\nPage extracts:\n' + readNotes.join('\n---\n') : '\n\n(Page reads failed; snippets only.)');

    return { summary, outputRefs: sources.map((s) => s.url), checkpoint: { queriesDone: [...done], sources, pagesDone: [...pagesDone], readNotes } };
  });
}
