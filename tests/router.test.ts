import { describe, expect, it } from 'vitest';
import { isMemoryIntent, routeIntent, wantsMemoryTool } from '@/lib/router';

describe('routeIntent', () => {
  it('maps image requests to the image-gen agent', () => {
    expect(routeIntent('draw a neon city picture', { image: false, doc: false }).agent).toBe('image-gen');
  });

  it('maps research requests to the crawl agent', () => {
    expect(routeIntent('search for the latest news about space', { image: false, doc: false }).agent).toBe('crawl');
  });

  it('maps reasoning to expert and writing to expert', () => {
    expect(routeIntent('solve this integral step by step', { image: false, doc: false }).agent).toBe('expert');
    expect(routeIntent('write an essay about rivers', { image: false, doc: false }).agent).toBe('expert');
  });

  it('sends memory statements to the lead orchestrator, not a specialist', () => {
    expect(routeIntent('remember that my exam is on Dec 5', { image: false, doc: false }).agent).toBe('auto');
  });

  it('uses a vision-capable agent for attachments but never the image generator', () => {
    const r = routeIntent('what is in this picture', { image: true, doc: false });
    expect(r.agent).toBe('expert');
    expect(r.agent).not.toBe('image-gen');
  });
});

describe('isMemoryIntent', () => {
  it('recognises saving and forgetting', () => {
    expect(isMemoryIntent('remember that I study in college')).toBe(true);
    expect(isMemoryIntent("don't forget my name is Anna")).toBe(true);
  });

  it('does not hijack study or code requests that merely mention memory', () => {
    expect(isMemoryIntent('memorize this chemistry chapter')).toBe(false);
  });

  it('flags standing instructions', () => {
    expect(wantsMemoryTool('from now on always reply in Bangla')).toBe(true);
  });
});
