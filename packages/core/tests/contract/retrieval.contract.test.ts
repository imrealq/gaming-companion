import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWikiCore, WikiCoreError, type WikiCore, type WikiCoreOptions } from '../../src/index.js';
import { dbPath, stagingPath } from '../../src/paths.js';
import { openDb, setMeta } from '../../src/store/db.js';
import { createFixtureDb, FakeEmbedder } from '../../src/testing/index.js';

type RetrieverName = NonNullable<WikiCoreOptions['retriever']>;

async function isStub(name: RetrieverName): Promise<boolean> {
  const { dataDir, cleanup } = createFixtureDb();
  const core = createWikiCore({ dataDir, retriever: name, embedder: new FakeEmbedder() });
  try {
    await core.retriever.search('boards');
    return false;
  }
  catch (error) {
    return error instanceof Error && error.message === 'not implemented';
  }
  finally {
    core.close();
    cleanup();
  }
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  }
  catch (error) {
    if (error instanceof WikiCoreError) return `${error.code}: ${error.message}`;
    throw error;
  }
  return 'resolved';
}

function tempDataDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gc-contract-'));
}

class OtherModelEmbedder extends FakeEmbedder {
  override readonly model = 'other-model';
}

const names: RetrieverName[] = ['fixture', 'maintainer'];

for (const name of names) {
  describe.skipIf(await isStub(name))(`retrieval contract: ${name}`, () => {
    let fixture: ReturnType<typeof createFixtureDb>;
    let core: WikiCore;

    beforeAll(() => {
      fixture = createFixtureDb();
      core = createWikiCore({ dataDir: fixture.dataDir, retriever: name, embedder: new FakeEmbedder() });
    });
    afterAll(() => {
      core.close();
      fixture.cleanup();
    });

    it('C1: results carry every metadata field, ranked 1…n', async () => {
      const { results } = await core.retriever.search('boards');
      expect(results.length).toBeGreaterThan(0);
      results.forEach((result, i) => {
        expect(result.excerpt.length).toBeGreaterThan(0);
        expect(result.excerpt.length).toBeLessThanOrEqual(1200);
        expect(result.metadata).toEqual({
          rank: i + 1,
          pageId: expect.any(Number) as number,
          passageId: expect.any(Number) as number,
          title: expect.any(String) as string,
          section: expect.any(String) as string,
          url: expect.stringMatching(/^https:\/\/dontstarve\.wiki\.gg\/wiki\//) as string,
        });
      });
    });

    it('C2: k limits the result count', async () => {
      const { results } = await core.retriever.search('boards', { k: 3 });
      expect(results.length).toBeLessThanOrEqual(3);
    });

    it('C3: rejects empty or long queries and k out of range', async () => {
      for (const call of [
        core.retriever.search('   '),
        core.retriever.search('a'.repeat(501)),
        core.retriever.search('boards', { k: 0 }),
        core.retriever.search('boards', { k: 51 }),
        core.retriever.search('boards', { k: 2.5 }),
      ]) {
        expect(await errorCode(call)).toMatch(/^invalid_query/);
      }
      await expect(core.retriever.search(` ${'a'.repeat(500)} `)).resolves.toBeDefined();
      await expect(core.retriever.search('boards', { k: 50 })).resolves.toBeDefined();
    });

    it('C4: no DB or an unfinished sync gives no_data naming pnpm sync', async () => {
      const empty = tempDataDir();
      const unfinished = tempDataDir();
      fs.mkdirSync(path.dirname(stagingPath(unfinished, 'dst')), { recursive: true });
      fs.copyFileSync(dbPath(fixture.dataDir, 'dst'), stagingPath(unfinished, 'dst'));
      for (const dataDir of [empty, unfinished]) {
        const other = createWikiCore({ dataDir, retriever: name, embedder: new FakeEmbedder() });
        expect(await errorCode(other.retriever.search('boards'))).toMatch(/^no_data: .*pnpm sync/);
        expect(await errorCode(other.pages.getPage('Boards'))).toMatch(/^no_data: .*pnpm sync/);
        other.close();
        fs.rmSync(dataDir, { recursive: true });
      }
    });

    it('C5: wrong schema, wrong model or a damaged file gives incompatible_data', async () => {
      const wrongModel = createWikiCore({ dataDir: fixture.dataDir, retriever: name, embedder: new OtherModelEmbedder() });
      expect(await errorCode(wrongModel.retriever.search('boards'))).toMatch(/^incompatible_data: .*pnpm sync --rebuild/);
      wrongModel.close();

      const wrongSchema = createFixtureDb();
      const db = openDb(dbPath(wrongSchema.dataDir, 'dst'));
      setMeta(db, 'schema_version', '0');
      db.close();

      const damaged = tempDataDir();
      fs.mkdirSync(path.join(damaged, 'dst'));
      fs.writeFileSync(dbPath(damaged, 'dst'), Buffer.from(Array.from({ length: 8192 }, (_, i) => (i * 31) % 251)));

      for (const dataDir of [wrongSchema.dataDir, damaged]) {
        const other = createWikiCore({ dataDir, retriever: name, embedder: new FakeEmbedder() });
        expect(await errorCode(other.retriever.search('boards'))).toMatch(/^incompatible_data/);
        expect(await errorCode(other.pages.getPage('Boards'))).toMatch(/^incompatible_data/);
        other.close();
      }
      wrongSchema.cleanup();
      fs.rmSync(damaged, { recursive: true });
    });

    it('C6: getPage matches the title in any letter case', async () => {
      for (const title of ['science machine', 'SCIENCE MACHINE', 'Science Machine']) {
        const result = await core.pages.getPage(title);
        expect(result.status).toBe('found');
        if (result.status === 'found') expect(result.page.title).toBe('Science Machine');
      }
    });

    it('C7: redirect and DST-variant aliases resolve to the target page', async () => {
      for (const [request, target] of [['Board', 'Boards'], ['Deerclops', 'Deerclops/DST']] as const) {
        const result = await core.pages.getPage(request);
        expect(result).toMatchObject({ status: 'found', page: { title: target, resolvedFrom: request } });
      }
    });

    it('C8: an unknown title gives not_found with close suggestions', async () => {
      const result = await core.pages.getPage('Boardz');
      expect(result.status).toBe('not_found');
      if (result.status === 'not_found') expect(result.suggestions).toContain('Boards');
    });

    it.runIf(name === 'maintainer')('C9: an unavailable embedder degrades to keyword results', async () => {
      const offline = createWikiCore({
        dataDir: fixture.dataDir, retriever: name, embedder: new FakeEmbedder({ available: false }),
      });
      const response = await offline.retriever.search('boards');
      expect(response.degraded).toBe(true);
      expect(response.results.length).toBeGreaterThan(0);
      offline.close();
    });

    it('C10: invoke() returns the same passages as search()', async () => {
      const { results, degraded } = await core.retriever.search('boards');
      const documents = await core.retriever.invoke('boards');
      expect(documents.map(d => ({ pageContent: d.pageContent, metadata: d.metadata }))).toEqual(
        results.map(r => ({ pageContent: r.excerpt, metadata: { ...r.metadata, degraded } })),
      );
    });

    it('C11: the network is disabled for the suite', () => {
      expect(() => fetch('https://dontstarve.wiki.gg')).toThrow('network disabled in tests');
    });

    it('C12: version is a stable non-empty string', () => {
      expect(core.retriever.version).toMatch(/\S/);
      expect(core.retriever.version).toBe(core.retriever.version);
    });

    if (name === 'fixture') {
      it('fixture: drops stopwords, matches every term, never degraded', async () => {
        const response = await core.retriever.search('How to make Boards?');
        expect(response.degraded).toBe(false);
        expect(response.results.length).toBeGreaterThan(0);
        for (const r of response.results) expect(r.excerpt.toLowerCase()).toMatch(/make[\s\S]*boards|boards[\s\S]*make/);
        const ids = response.results.map(r => r.metadata.passageId);
        expect(ids).toEqual([...ids].sort((a, b) => a - b));
        expect((await core.retriever.search('the of to')).results).toEqual([]);
        expect(core.retriever.version).toBe('fixture-1');
      });
    }
  });
}
