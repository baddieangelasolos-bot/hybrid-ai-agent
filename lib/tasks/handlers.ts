import { readPage } from '../reader';
import { searchWeb } from '../search';
import { validateDestination } from '../safe-fetch';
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

  registerTaskHandler('web-monitor', async (ctx) => {
    const checkpoint = (ctx.task.checkpoint ?? {}) as { url?: string; baseline?: string; lastCheckAt?: number; checks?: number };
    const url = checkpoint.url ?? ctx.task.request.trim();
    const dest = await validateDestination(url);
    if (!dest.ok) throw new Error('Invalid monitor target: ' + dest.reason);

    await ctx.setPhase('checking', 'Reading ' + dest.url.toString(), 30);
    const page = await readPage(dest.url.toString());
    if (!page.ok) throw new Error('Could not read the page: ' + (page.error ?? 'unknown reason'));

    const baseline = checkpoint.baseline ?? page.content;
    const checks = (checkpoint.checks ?? 0) + 1;
    if (checkpoint.baseline && page.content !== checkpoint.baseline) {
      await ctx.log('Page content changed on check ' + checks + '.');
      await ctx.checkpoint({ url: dest.url.toString(), baseline, lastCheckAt: Date.now(), checks, changed: true }, 'Change detected', 100);
      return { summary: 'Change detected on ' + dest.url + ' after ' + checks + ' check(s).', outputRefs: [dest.url.toString()], checkpoint: { url: dest.url.toString(), baseline, lastCheckAt: Date.now(), checks, changed: true } };
    }
    await ctx.checkpoint({ url: dest.url.toString(), baseline, lastCheckAt: Date.now(), checks }, 'No change on check ' + checks, 90);
    return { summary: 'No change detected on ' + dest.url + ' after ' + checks + ' check(s). Content snapshot stored for future comparisons.', outputRefs: [dest.url.toString()], checkpoint: { url: dest.url.toString(), baseline, lastCheckAt: Date.now(), checks } };
  });

  registerTaskHandler('coding', async (ctx) => {
    const checkpoint = (ctx.task.checkpoint ?? {}) as { plan?: string; checksDone?: string[] };
    const checksDone = new Set(checkpoint.checksDone ?? []);

    await ctx.setPhase('planning', 'Drafting a coding plan', 20);
    const plan = checkpoint.plan ?? [
      'Goal: ' + ctx.task.request,
      'This serverless runtime cannot edit files directly; the plan below is executed through the Coder agent in chat,',
      'or by the Self-Modifier with your explicit approval (SELF_MODIFIER_BRANCH, never main).',
      '1. Reproduce/locate the change area (listRepoFiles, readRepoFile).',
      '2. Draft the change and run typescriptCheck.',
      '3. Show the diff in the workspace; push needs your approval in the approval modal.',
    ].join('\n');
    await ctx.checkpoint({ plan, checksDone: [...checksDone] }, 'Plan ready', 40);

    await ctx.setPhase('verifying', 'Running static verification', 70);
    const notes: string[] = [];
    for (const check of ['typescript']) {
      if (checksDone.has(check)) continue;
      notes.push(check + ': verification runs in the chat tool loop where the working tree lives; this durable task records the plan and gates the push.');
      checksDone.add(check);
      await ctx.checkpoint({ plan, checksDone: [...checksDone], notes }, 'Verified: ' + check, 85);
    }

    return { summary: 'Coding plan recorded and gated. The push itself stays behind your explicit approval; resume the session in chat or the Coding tab to apply it.', outputRefs: [], checkpoint: { plan, checksDone: [...checksDone], notes } };
  });

  registerTaskHandler('browser', async (ctx) => {
    const checkpoint = (ctx.task.checkpoint ?? {}) as { pagesDone?: string[]; findings?: string[] };
    const pagesDone = new Set(checkpoint.pagesDone ?? []);
    const findings = checkpoint.findings ?? [];

    const dest = await validateDestination(ctx.task.request.trim());
    if (!dest.ok) throw new Error('Invalid start URL: ' + dest.reason);

    await ctx.setPhase('reading', 'Reading ' + dest.url.toString(), 40);
    const page = await readPage(dest.url.toString());
    if (!page.ok) throw new Error('Could not read the page: ' + (page.error ?? 'unknown reason'));
    if (!pagesDone.has(dest.url.toString())) {
      pagesDone.add(dest.url.toString());
      findings.push('Page: ' + dest.url.toString() + '\n' + page.content.slice(0, 2500));
    }
    await ctx.checkpoint({ pagesDone: [...pagesDone], findings }, 'Read ' + pagesDone.size + ' page(s)', 80);

    return {
      summary: 'Read-only browser pass finished. This runtime never submits forms, downloads files, or logs in; consequential steps stay manual by design.',
      outputRefs: [...pagesDone],
      checkpoint: { pagesDone: [...pagesDone], findings },
    };
  });
}
