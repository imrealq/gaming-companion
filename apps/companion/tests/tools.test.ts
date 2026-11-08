import type { StructuredToolInterface } from '@langchain/core/tools';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWikiTools, type ToolCollector } from '../src/answer/tools.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';

let t: TestCore;
let collector: ToolCollector;
let tools: ReturnType<typeof createWikiTools>;

beforeEach(() => {
  t = createTestCore();
  collector = { passages: [], degraded: false };
  tools = createWikiTools(t.core, collector);
});
afterEach(() => t.cleanup());

const run = (tool: StructuredToolInterface, args: object) => tool.invoke(args) as Promise<string>;

describe('search_wiki', () => {
  it('formats up to 5 results as [title › section] excerpt (url)', async () => {
    const text = await run(tools.searchWiki, { query: 'rope' });
    const blocks = text.split('\n\n');
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.length).toBeLessThanOrEqual(5);
    expect(blocks[0]).toMatch(/^\[.+( › .*)?\] [\s\S]+ \(https:\/\/dontstarve\.wiki\.gg\/wiki\/.+\)$/);
    expect(collector.passages.length).toBe(blocks.length);
  });

  it('says it is written in English', () => {
    expect(tools.searchWiki.description).toContain('English');
  });

  it('does not add duplicate passages', async () => {
    await run(tools.searchWiki, { query: 'rope' });
    const count = collector.passages.length;
    await run(tools.searchWiki, { query: 'rope' });
    expect(collector.passages.length).toBe(count);
  });

  it('returns invalid_query as tool text', async () => {
    t.failNext('invalid_query');
    expect(await run(tools.searchWiki, { query: 'x' })).toContain('The search query is empty.');
  });

  it('re-throws no_data and incompatible_data', async () => {
    t.failNext('no_data');
    await expect(run(tools.searchWiki, { query: 'x' })).rejects.toMatchObject({ code: 'no_data' });
    t.failNext('incompatible_data');
    await expect(run(tools.getPage, { title: 'Log' })).rejects.toMatchObject({ code: 'incompatible_data' });
  });

  it('records degraded search', async () => {
    t.degrade();
    await run(tools.searchWiki, { query: 'rope' });
    expect(collector.degraded).toBe(true);
  });
});

describe('get_page', () => {
  it('returns page content and records one passage with an empty section', async () => {
    const text = await run(tools.getPage, { title: 'Rope' });
    expect(text).toContain('Rope');
    expect(text.length).toBeLessThanOrEqual(6_200);
    expect(collector.passages).toEqual([
      expect.objectContaining({ title: 'Rope', section: '', url: 'https://dontstarve.wiki.gg/wiki/Rope' }),
    ]);
  });

  it('trims content to 6,000 characters', async () => {
    const long = { status: 'found', page: { title: 'Big', url: 'u', content: 'y'.repeat(9_000) } };
    const big = createWikiTools({ ...t.core, pages: { getPage: () => Promise.resolve(long as never) } }, collector);
    const text = await run(big.getPage, { title: 'Big' });
    expect(text.match(/y/g)!.length).toBe(6_000);
  });

  it('returns not_found with suggestions', async () => {
    const text = await run(tools.getPage, { title: 'Ropp' });
    expect(text).toMatch(/not_found/);
    expect(collector.passages).toEqual([]);
  });
});
