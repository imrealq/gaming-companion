import { describe, expect, it } from 'vitest';
import type { WikiPageView } from '@gaming-companion/core';
import { call, connect, createFakeCore, text } from './fake-core.js';

function page(overrides: Partial<WikiPageView> = {}): WikiPageView {
  return {
    pageId: 101,
    title: 'Boards',
    url: 'https://dontstarve.wiki.gg/wiki/Boards',
    content: 'Boards are a Refined item.',
    truncated: false,
    revisionTime: '2026-01-01T00:00:00Z',
    syncedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('get_wiki_page', () => {
  it('maps a found page exactly', async () => {
    const core = createFakeCore({ getPage: () => Promise.resolve({ status: 'found', page: page() }) });
    const result = await call(await connect(core), 'get_wiki_page', { title: 'Boards' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      status: 'found',
      title: 'Boards',
      url: 'https://dontstarve.wiki.gg/wiki/Boards',
      content: 'Boards are a Refined item.',
      hasMore: false,
    });
    expect(result.structuredContent).toEqual(JSON.parse(text(result)));
  });

  it('maps truncated to hasMore', async () => {
    const core = createFakeCore({ getPage: () => Promise.resolve({ status: 'found', page: page({ truncated: true }) }) });
    const result = await call(await connect(core), 'get_wiki_page', { title: 'Boards' });
    expect(result.structuredContent).toMatchObject({ hasMore: true });
  });

  it('passes resolvedFrom through', async () => {
    const core = createFakeCore({ getPage: () => Promise.resolve({ status: 'found', page: page({ resolvedFrom: 'Board' }) }) });
    const result = await call(await connect(core), 'get_wiki_page', { title: 'Board' });
    expect(result.structuredContent).toMatchObject({ status: 'found', resolvedFrom: 'Board' });
  });

  it('maps not_found exactly, not as an error', async () => {
    const core = createFakeCore({ getPage: () => Promise.resolve({ status: 'not_found', suggestions: ['Boards'] }) });
    const result = await call(await connect(core), 'get_wiki_page', { title: 'Bords' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ status: 'not_found', title: 'Bords', suggestions: ['Boards'] });
  });
});
