import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWikiCore } from '../../src/index.js';
import { dbPath, lockPath, stagingPath } from '../../src/paths.js';
import { pageUrl } from '../../src/source/url.js';
import { WikiSourceError, type FetchedPage, type ListedPage, type WikiSource } from '../../src/source/wiki-source.js';
import { openDb } from '../../src/store/db.js';
import { acquireLock, LockHeldError } from '../../src/sync/lock.js';
import { runSync } from '../../src/sync/sync.js';
import { FakeEmbedder } from '../../src/testing/index.js';

interface UpstreamPage {
  pageId: number;
  title: string;
  revisionId: number;
  wikitext: string;
  length?: number;
  redirectTarget?: string;
}

class FakeWikiSource implements WikiSource {
  readonly pages = new Map<number, UpstreamPage>();
  fetched: number[] = [];
  batches = 0;
  interruptAtBatch: number | undefined;
  failingIds = new Set<number>();

  constructor(pages: UpstreamPage[]) {
    for (const p of pages) this.pages.set(p.pageId, p);
  }

  set(page: UpstreamPage): void {
    this.pages.set(page.pageId, page);
  }

  listPages(): Promise<ListedPage[]> {
    return Promise.resolve([...this.pages.values()].map(p => ({
      pageId: p.pageId,
      title: p.title,
      lastRevId: p.revisionId,
      length: p.length ?? p.wikitext.length,
      isRedirect: p.redirectTarget !== undefined,
      ...(p.redirectTarget ? { redirectTarget: p.redirectTarget } : {}),
    })));
  }

  fetchPages(pageIds: number[]): Promise<FetchedPage[]> {
    this.batches++;
    if (this.batches === this.interruptAtBatch) return Promise.reject(new Error('interrupted'));
    if (pageIds.some(id => this.failingIds.has(id))) {
      return Promise.reject(new WikiSourceError('HTTP 500 after 8 attempts'));
    }
    this.fetched.push(...pageIds);
    return Promise.resolve(pageIds.flatMap((id) => {
      const p = this.pages.get(id);
      return p
        ? [{
            pageId: p.pageId, title: p.title, revisionId: p.revisionId,
            revisionTime: '2026-11-01T00:00:00Z', wikitext: p.wikitext, url: pageUrl(p.title),
          }]
        : [];
    }));
  }
}

const DST = '{{Exclusivity|Don\'t Starve|Shipwrecked|Don\'t Starve Together}}';

function upstream(): UpstreamPage[] {
  return [
    { pageId: 1, title: 'Boards', revisionId: 10, wikitext: `${DST}\n'''Boards''' are made from [[Log]]s.\n== Usage ==\nBoards make a Chest.` },
    { pageId: 2, title: 'Board', revisionId: 11, wikitext: '#REDIRECT [[Boards]]', redirectTarget: 'Boards' },
    { pageId: 3, title: 'Cutlass', revisionId: 12, wikitext: '{{Exclusivity|Shipwrecked}}\nThe Cutlass is a sword.' },
    { pageId: 4, title: 'Deerclops', revisionId: 13, wikitext: 'Deerclops has 2000 health.', length: 30000 },
    { pageId: 5, title: 'Deerclops/DST', revisionId: 14, wikitext: 'Deerclops has 4000 health in DST.', length: 25000 },
    { pageId: 6, title: 'Spider', revisionId: 15, wikitext: 'Spiders live in dens.' },
    { pageId: 7, title: 'Spider/DST', revisionId: 16, wikitext: 'Spider stub.', length: 312 },
    { pageId: 8, title: 'Wilson', revisionId: 17, wikitext: 'Wilson is a scientist.' },
  ];
}

function fillers(from: number, count: number): UpstreamPage[] {
  return Array.from({ length: count }, (_, i) => ({
    pageId: from + i, title: `Filler ${from + i}`, revisionId: 1, wikitext: `Filler page ${from + i} text.`,
  }));
}

let dataDir: string;
let source: FakeWikiSource;
const embedder = new FakeEmbedder();

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-sync-'));
  source = new FakeWikiSource(upstream());
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

function sync(options: { embedder?: FakeEmbedder; limit?: number; rebuild?: boolean } = {}) {
  return runSync({ dataDir, source, embedder: options.embedder ?? embedder, ...options });
}

function query<T>(sql: string): T[] {
  const db = openDb(dbPath(dataDir, 'dst'), { readonly: true });
  try {
    return db.prepare(sql).all() as T[];
  }
  finally {
    db.close();
  }
}

const titles = () => query<{ title: string }>('SELECT title FROM pages ORDER BY title').map(r => r.title);

describe('runSync', () => {
  it('first run stores DST pages, reports counts and becomes searchable', async () => {
    const summary = await sync();
    expect(summary).toMatchObject({
      status: 'completed', added: 5, updated: 0, removed: 0, failed: 0, skipped: 2, vectorsMissing: 0, failures: [],
    });
    expect(titles()).toEqual(['Boards', 'Deerclops/DST', 'Spider', 'Spider/DST', 'Wilson']);
    expect(fs.existsSync(stagingPath(dataDir, 'dst'))).toBe(false);
    expect(fs.existsSync(lockPath(dataDir, 'dst'))).toBe(false);

    const [page] = query<{ url: string; synced_at: string; sync_id: number }>('SELECT * FROM pages WHERE title = \'Boards\'');
    expect(page).toMatchObject({ url: 'https://dontstarve.wiki.gg/wiki/Boards', sync_id: summary.syncId });
    expect(Date.parse(page!.synced_at)).not.toBeNaN();

    const core = createWikiCore({ dataDir, retriever: 'fixture', embedder });
    const { results } = await core.retriever.search('chest');
    expect(results.map(r => [r.metadata.title, r.metadata.section])).toEqual([['Boards', 'Usage']]);
    core.close();
  });

  it('applies the DST selection rule and writes aliases', async () => {
    await sync();
    expect(source.fetched).not.toContain(4); // Deerclops is shadowed: never fetched
    expect(query('SELECT title, reason FROM skipped_pages ORDER BY title')).toEqual([
      { title: 'Cutlass', reason: 'other_game' },
      { title: 'Deerclops', reason: 'shadowed' },
    ]);
    expect(query('SELECT alias, page_id, kind FROM aliases ORDER BY alias')).toEqual([
      { alias: 'Board', page_id: 1, kind: 'redirect' },
      { alias: 'Deerclops', page_id: 5, kind: 'dst_variant' },
    ]);

    const core = createWikiCore({ dataDir, retriever: 'fixture', embedder });
    expect(await core.pages.getPage('Board')).toMatchObject({ status: 'found', page: { title: 'Boards' } });
    expect(await core.pages.getPage('deerclops')).toMatchObject({ status: 'found', page: { title: 'Deerclops/DST' } });
    core.close();
  });

  it('a re-run with no upstream changes processes 0 pages (SC-002)', async () => {
    await sync();
    source.fetched = [];
    const summary = await sync();
    expect(source.fetched).toEqual([]);
    expect(summary).toMatchObject({ status: 'completed', added: 0, updated: 0, removed: 0, skipped: 2 });
  });

  it('a changed revision causes exactly one update', async () => {
    await sync();
    source.fetched = [];
    source.set({ pageId: 8, title: 'Wilson', revisionId: 99, wikitext: 'Wilson is a gentleman scientist.' });
    const summary = await sync();
    expect(source.fetched).toEqual([8]);
    expect(summary).toMatchObject({ added: 0, updated: 1, removed: 0 });
  });

  it('a page missing upstream is removed and leaves search', async () => {
    await sync();
    source.pages.delete(8);
    expect(await sync()).toMatchObject({ removed: 1 });
    const core = createWikiCore({ dataDir, retriever: 'fixture', embedder });
    expect((await core.retriever.search('scientist')).results).toEqual([]);
    expect((await core.pages.getPage('Wilson')).status).toBe('not_found');
    core.close();
  });

  it('a kept page that becomes Shipwrecked-only is removed and skipped', async () => {
    await sync();
    source.set({ pageId: 1, title: 'Boards', revisionId: 20, wikitext: '{{Exclusivity|Shipwrecked}}\nBoards.' });
    expect(await sync()).toMatchObject({ removed: 1, skipped: 3 });
    expect(titles()).not.toContain('Boards');
    expect(query('SELECT alias FROM aliases')).toEqual([{ alias: 'Deerclops' }]);
  });

  it('a base page is fetched again once its /DST page stops shadowing it', async () => {
    await sync();
    source.set({ pageId: 5, title: 'Deerclops/DST', revisionId: 30, wikitext: 'Stub.', length: 100 });
    source.fetched = [];
    await sync();
    expect(source.fetched.sort()).toEqual([4, 5]);
    expect(titles()).toContain('Deerclops');
    expect(query('SELECT alias FROM aliases')).toEqual([{ alias: 'Board' }]);
  });

  it('resumes an interrupted run from staging with no duplicates, leaving wiki.db untouched (SC-003)', async () => {
    await sync();
    const published = fs.readFileSync(dbPath(dataDir, 'dst'));
    for (const p of fillers(1000, 120)) source.set(p);
    source.batches = 0;
    source.interruptAtBatch = 2;
    source.fetched = [];

    await expect(sync()).rejects.toThrow('interrupted');
    expect(fs.readFileSync(dbPath(dataDir, 'dst')).equals(published)).toBe(true);
    expect(fs.existsSync(stagingPath(dataDir, 'dst'))).toBe(true);
    const firstBatch = [...source.fetched];
    expect(firstBatch).toHaveLength(50);

    source.interruptAtBatch = undefined;
    source.fetched = [];
    const summary = await sync();
    expect(summary).toMatchObject({ status: 'completed', added: 120 });
    expect(source.fetched).toHaveLength(70);
    expect(source.fetched.some(id => firstBatch.includes(id))).toBe(false);
    expect(fs.existsSync(stagingPath(dataDir, 'dst'))).toBe(false);

    expect(query('SELECT page_id, ordinal FROM passages GROUP BY 1, 2 HAVING COUNT(*) > 1')).toEqual([]);
    const [counts] = query<Record<string, number>>(`SELECT
      (SELECT COUNT(*) FROM passages) AS passages,
      (SELECT COUNT(*) FROM passages_fts) AS fts,
      (SELECT COUNT(*) FROM passage_vectors) AS vectors,
      (SELECT COUNT(*) FROM pages) AS pages`);
    expect(counts).toEqual({ passages: counts!.passages, fts: counts!.passages, vectors: counts!.passages, pages: 125 });
    expect(query('SELECT status FROM sync_runs ORDER BY id')).toEqual([{ status: 'completed' }, { status: 'completed' }]);
  });

  it('an unavailable embedder stores passages without vectors; the next run fills them in', async () => {
    const offline = await sync({ embedder: new FakeEmbedder({ available: false }) });
    expect(offline.status).toBe('completed_with_errors');
    expect(offline.vectorsMissing).toBeGreaterThan(0);
    expect(query('SELECT COUNT(*) AS n FROM passage_vectors')).toEqual([{ n: 0 }]);

    const online = await sync();
    expect(online).toMatchObject({ status: 'completed', vectorsMissing: 0, added: 0 });
    expect(query('SELECT COUNT(*) AS n FROM passages WHERE has_vector = 0')).toEqual([{ n: 0 }]);
  });

  it('records failed pages, keeps their previous content and retries them next time', async () => {
    await sync();
    source.set({ pageId: 8, title: 'Wilson', revisionId: 50, wikitext: 'New Wilson text.' });
    source.failingIds.add(8);
    const failed = await sync();
    expect(failed).toMatchObject({
      status: 'completed_with_errors', failed: 1, failures: [{ title: 'Wilson', error: 'HTTP 500 after 8 attempts' }],
    });
    expect(query('SELECT content_text FROM pages WHERE page_id = 8')).toEqual([{ content_text: 'Wilson is a scientist.' }]);

    source.failingIds.clear();
    expect(await sync()).toMatchObject({ status: 'completed', updated: 1 });
  });

  it('--limit processes only the first n changed pages, and the run is published', async () => {
    const summary = await sync({ limit: 2 });
    expect(source.fetched).toHaveLength(2);
    expect(summary.added + summary.skipped).toBeGreaterThanOrEqual(2);
    expect(fs.existsSync(dbPath(dataDir, 'dst'))).toBe(true);
  });

  it('--rebuild discards staging and starts from an empty DB', async () => {
    await sync();
    source.interruptAtBatch = source.batches + 1;
    source.set({ pageId: 8, title: 'Wilson', revisionId: 60, wikitext: 'Changed.' });
    await expect(sync()).rejects.toThrow('interrupted');
    source.interruptAtBatch = undefined;
    source.fetched = [];
    const summary = await sync({ rebuild: true });
    expect(summary).toMatchObject({ added: 5, updated: 0 });
    expect(query('SELECT COUNT(*) AS n FROM sync_runs')).toEqual([{ n: 1 }]);
  });

  it('stops when another sync holds the lock', async () => {
    fs.mkdirSync(path.join(dataDir, 'dst'), { recursive: true });
    const lock = acquireLock(lockPath(dataDir, 'dst'));
    await expect(sync()).rejects.toBeInstanceOf(LockHeldError);
    lock.release();
  });
});

describe('runSync without a picture source', () => {
  it('sends no picture requests and stores no pictures (spec 006 FR-000)', async () => {
    source.set({ pageId: 9, title: 'Spear', revisionId: 1, wikitext: '{{Object Infobox\n|icon = Spear.png\n}}' });
    const summary = await sync();
    expect(summary).toMatchObject({ status: 'completed', picturesStored: 0, picturesFailed: 0 });
    expect(query('SELECT * FROM page_pictures')).toEqual([]);
    expect(query('SELECT * FROM picture_files')).toEqual([]);
  });
});
