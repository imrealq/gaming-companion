import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWikiCore, PAGE_CONTENT_LIMIT, WikiCoreError, type WikiCore } from '../../src/index.js';
import { dbPath } from '../../src/paths.js';
import { openDb } from '../../src/store/db.js';
import { upsertPage } from '../../src/store/pages.js';
import { createFixtureDb, FakeEmbedder } from '../../src/testing/index.js';

let fixture: ReturnType<typeof createFixtureDb>;
let core: WikiCore;

beforeAll(() => {
  fixture = createFixtureDb();
  const db = openDb(dbPath(fixture.dataDir, 'dst'));
  upsertPage(db, {
    pageId: 1, title: 'Long Page', url: 'https://dontstarve.wiki.gg/wiki/Long_Page', revisionId: 1,
    revisionTime: '2026-01-01T00:00:00Z', wikitext: '', contentText: 'x'.repeat(PAGE_CONTENT_LIMIT + 10),
    syncedAt: '2026-01-01T00:00:00Z', syncId: 1,
  }, []);
  db.close();
  core = createWikiCore({ dataDir: fixture.dataDir, retriever: 'fixture', embedder: new FakeEmbedder() });
});
afterAll(() => {
  core.close();
  fixture.cleanup();
});

describe('PageReader', () => {
  it('matches case-insensitively and returns the full view', async () => {
    const result = await core.pages.getPage('cAmPfIrE');
    expect(result).toEqual({
      status: 'found',
      page: {
        pageId: 165097,
        title: 'Campfire',
        url: 'https://dontstarve.wiki.gg/wiki/Campfire',
        content: expect.stringContaining('Light Source') as string,
        truncated: false,
        revisionTime: '2026-09-30T09:47:16Z',
        syncedAt: expect.any(String) as string,
      },
    });
  });

  it('sets resolvedFrom when an alias matches', async () => {
    const result = await core.pages.getPage('board');
    expect(result).toMatchObject({ status: 'found', page: { title: 'Boards', resolvedFrom: 'Board' } });
  });

  it('returns at most 5 suggestions for an unknown title', async () => {
    const result = await core.pages.getPage('Spiderz');
    expect(result.status).toBe('not_found');
    if (result.status !== 'not_found') return;
    expect(result.suggestions).toContain('Spider/DST');
    expect(result.suggestions.length).toBeLessThanOrEqual(5);
    expect(await core.pages.getPage('Qqqqqq')).toEqual({ status: 'not_found', suggestions: [] });
  });

  it('truncates content over 20,000 characters', async () => {
    const result = await core.pages.getPage('Long Page');
    expect(result).toMatchObject({ status: 'found', page: { truncated: true } });
    if (result.status === 'found') expect(result.page.content).toHaveLength(PAGE_CONTENT_LIMIT);
  });

  it('rejects titles that are empty or over 255 characters', async () => {
    for (const title of ['', '   ', 'a'.repeat(256)]) {
      await expect(core.pages.getPage(title)).rejects.toSatisfy(
        (error: unknown) => error instanceof WikiCoreError && error.code === 'invalid_query',
      );
    }
    expect((await core.pages.getPage('a'.repeat(255))).status).toBe('not_found');
  });
});
