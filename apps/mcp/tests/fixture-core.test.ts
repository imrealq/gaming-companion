import { afterAll, describe, expect, it } from 'vitest';
import { createWikiCore } from '@gaming-companion/core';
import { createFixtureDb, FakeEmbedder } from '@gaming-companion/core/testing';
import { call, connect } from './fake-core.js';

// The real core with the fixture retriever over the bundled fixture DB.
describe('real core, fixture retriever', async () => {
  const { dataDir, cleanup } = createFixtureDb();
  const core = createWikiCore({ dataDir, retriever: 'fixture', embedder: new FakeEmbedder() });
  const client = await connect(core);

  afterAll(() => {
    core.close();
    cleanup();
  });

  it('search_wiki finds Boards for a natural question', async () => {
    const result = await call(client, 'search_wiki', { query: 'how to craft boards' });
    expect(result.isError).toBeFalsy();
    const content = result.structuredContent as { status: string; results: { title: string }[] };
    expect(content.status).toBe('ok');
    expect(content.results.some(r => r.title.includes('Boards'))).toBe(true);
  });

  it('get_wiki_page resolves the DST variant', async () => {
    const result = await call(client, 'get_wiki_page', { title: 'Deerclops' });
    expect(result.structuredContent).toMatchObject({
      status: 'found',
      title: 'Deerclops/DST',
      resolvedFrom: 'Deerclops',
    });
  });
});
