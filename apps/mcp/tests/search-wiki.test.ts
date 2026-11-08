import { describe, expect, it } from 'vitest';
import { MAX_QUERY_LENGTH } from '@gaming-companion/core';
import { call, connect, createFakeCore, sampleResult, text } from './fake-core.js';

describe('search_wiki', () => {
  it('maps core results in core order, without internal ids', async () => {
    const core = createFakeCore({
      search: () => Promise.resolve({
        degraded: false,
        results: [
          sampleResult({ rank: 1, title: 'Boards', section: 'Crafting', excerpt: 'Boards are made from logs.' }),
          sampleResult({ rank: 2, title: 'Log', section: 'Uses', excerpt: 'Logs make boards.', url: 'https://dontstarve.wiki.gg/wiki/Log' }),
        ],
      }),
    });
    const result = await call(await connect(core), 'search_wiki', { query: 'craft boards' });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      status: 'ok',
      query: 'craft boards',
      degraded: false,
      results: [
        { rank: 1, title: 'Boards', section: 'Crafting', excerpt: 'Boards are made from logs.', url: 'https://dontstarve.wiki.gg/wiki/Boards' },
        { rank: 2, title: 'Log', section: 'Uses', excerpt: 'Logs make boards.', url: 'https://dontstarve.wiki.gg/wiki/Log' },
      ],
    });
    expect(result.structuredContent).toEqual(JSON.parse(text(result)));
  });

  it('returns no_results for an empty core result, not an error', async () => {
    const result = await call(await connect(createFakeCore()), 'search_wiki', { query: 'nothing' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: 'no_results', results: [] });
  });

  it('passes degraded through', async () => {
    const core = createFakeCore({ search: () => Promise.resolve({ results: [sampleResult()], degraded: true }) });
    const result = await call(await connect(core), 'search_wiki', { query: 'boards' });
    expect(result.structuredContent).toMatchObject({ status: 'ok', degraded: true });
  });

  it('defaults k to 5 and passes an explicit k', async () => {
    const core = createFakeCore();
    const client = await connect(core);
    await call(client, 'search_wiki', { query: 'boards' });
    await call(client, 'search_wiki', { query: 'boards', k: 10 });
    expect(core.searchCalls).toEqual([['boards', { k: 5 }], ['boards', { k: 10 }]]);
  });

  it('passes the lead section through as ""', async () => {
    const core = createFakeCore({ search: () => Promise.resolve({ results: [sampleResult({ section: '' })], degraded: false }) });
    const result = await call(await connect(core), 'search_wiki', { query: 'boards' });
    const { results } = result.structuredContent as { results: { section: string }[] };
    expect(results[0]?.section).toBe('');
  });

  it('rejects a query over MAX_QUERY_LENGTH without calling the core', async () => {
    const core = createFakeCore();
    const result = await call(await connect(core), 'search_wiki', { query: 'a'.repeat(MAX_QUERY_LENGTH + 1) });
    expect(result.isError).toBe(true);
    expect(core.searchCalls).toEqual([]);
  });
});
