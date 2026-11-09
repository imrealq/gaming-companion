import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeEmbedder } from '../../src/embed/fake.js';
import { WikiCoreError } from '../../src/errors.js';
import { dbPath } from '../../src/paths.js';
import { createSchema, getMeta, hasPictures, migrateToV2, openDb, openReadable, setMeta, type Db } from '../../src/store/db.js';
import { findTitle, listRevisions, upsertPage, type PageInput } from '../../src/store/pages.js';
import { createFixtureDb } from '../../src/testing/index.js';

const spec = { embeddingModel: new FakeEmbedder().model, embeddingDim: 768 };
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach(fn => fn()));

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-db-test-'));
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function newDb(): Db {
  const db = openDb(path.join(tempDir(), 'wiki.db'));
  cleanups.unshift(() => db.close());
  createSchema(db, spec);
  db.prepare('INSERT INTO sync_runs (id, started_at, status) VALUES (1, \'t\', \'running\')').run();
  return db;
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  }
  catch (error) {
    return error instanceof WikiCoreError ? error.code : 'other';
  }
  return undefined;
}

const page: PageInput = {
  pageId: 1, title: 'Boards', url: 'u', revisionId: 10, revisionTime: 't', wikitext: 'w',
  contentText: 'c', syncedAt: 't', syncId: 1,
};

describe('schema', () => {
  it('creates every table and the meta rows', () => {
    const db = newDb();
    const names = db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\'').pluck().all();
    for (const t of ['meta', 'pages', 'aliases', 'skipped_pages', 'passages', 'passages_fts',
      'passage_vectors', 'sync_runs', 'sync_failures', 'page_pictures', 'picture_files']) {
      expect(names).toContain(t);
    }
    const meta = Object.fromEntries(db.prepare('SELECT key, value FROM meta').raw().all() as [string, string][]);
    expect(meta).toMatchObject({ schema_version: '2', game: 'dst', embedding_model: 'fake-hash', embedding_dim: '768' });
  });
});

describe('openReadable', () => {
  it('throws no_data when the file is missing', () => {
    expect(codeOf(() => openReadable(path.join(tempDir(), 'none.db'), spec))).toBe('no_data');
  });

  it('throws no_data when no sync has completed', () => {
    const dir = tempDir();
    const db = openDb(path.join(dir, 'wiki.db'));
    createSchema(db, spec);
    db.close();
    expect(codeOf(() => openReadable(path.join(dir, 'wiki.db'), spec))).toBe('no_data');
  });

  it('throws incompatible_data on schema, model or dimension mismatch', () => {
    const { dataDir, cleanup } = createFixtureDb();
    cleanups.push(cleanup);
    const file = dbPath(dataDir, 'dst');
    expect(codeOf(() => openReadable(file, { ...spec, embeddingModel: 'other' }))).toBe('incompatible_data');
    expect(codeOf(() => openReadable(file, { ...spec, embeddingDim: 384 }))).toBe('incompatible_data');
    const db = openDb(file);
    setMeta(db, 'schema_version', '99');
    db.close();
    expect(codeOf(() => openReadable(file, spec))).toBe('incompatible_data');
  });

  it('throws incompatible_data on a damaged file', () => {
    const file = path.join(tempDir(), 'wiki.db');
    fs.writeFileSync(file, Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7919) % 256)));
    expect(codeOf(() => openReadable(file, spec))).toBe('incompatible_data');
  });

  it('opens the fixture DB', () => {
    const { dataDir, cleanup } = createFixtureDb();
    cleanups.push(cleanup);
    const db = openReadable(dbPath(dataDir, 'dst'), spec);
    expect(db.prepare('SELECT COUNT(*) FROM pages').pluck().get()).toBe(8);
    expect(findTitle(db, 'board')).toEqual({ pageId: 159562, resolvedFrom: 'Board' });
    db.close();
  });
});

describe('upsertPage', () => {
  it('replaces passages, FTS rows and vectors with no duplicates', () => {
    const db = newDb();
    const vec = new Array<number>(768).fill(0.1);
    upsertPage(db, page, [{ section: '', text: 'one', embedding: vec }, { section: 'A', text: 'two' }]);
    upsertPage(db, { ...page, revisionId: 11 }, [{ section: '', text: 'three', embedding: vec }]);

    const count = (sql: string) => db.prepare(sql).pluck().get();
    expect(count('SELECT COUNT(*) FROM passages')).toBe(1);
    expect(count('SELECT COUNT(*) FROM passages_fts')).toBe(1);
    expect(count('SELECT COUNT(*) FROM passage_vectors')).toBe(1);
    expect(count('SELECT text FROM passages')).toBe('three');
    expect(count('SELECT has_vector FROM passages')).toBe(1);
    expect(listRevisions(db).get(1)).toBe(11);
  });
});

/** Turns a v2 file into what a 0.1.x sync wrote: no picture tables, schema_version 1. */
function downgradeToV1(db: Db): void {
  db.exec('DROP TABLE page_pictures; DROP TABLE picture_files;');
  setMeta(db, 'schema_version', '1');
}

describe('schema v2 migration', () => {
  it('reads a v1 file and reports no pictures', () => {
    const { dataDir, cleanup } = createFixtureDb();
    cleanups.push(cleanup);
    const file = dbPath(dataDir, 'dst');
    const rw = openDb(file);
    downgradeToV1(rw);
    rw.close();
    const db = openReadable(file, spec);
    expect(hasPictures(db)).toBe(false);
    db.close();
  });

  it('migrates v1 to v2 once', () => {
    const db = newDb();
    downgradeToV1(db);
    migrateToV2(db);
    migrateToV2(db);
    expect(getMeta(db, 'schema_version')).toBe('2');
    expect(hasPictures(db)).toBe(true);
    const names = db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\'').pluck().all();
    expect(names).toEqual(expect.arrayContaining(['page_pictures', 'picture_files']));
  });

  it('still rejects an unknown version', () => {
    const { dataDir, cleanup } = createFixtureDb();
    cleanups.push(cleanup);
    const file = dbPath(dataDir, 'dst');
    const db = openDb(file);
    setMeta(db, 'schema_version', '3');
    db.close();
    expect(codeOf(() => openReadable(file, spec))).toBe('incompatible_data');
  });
});
