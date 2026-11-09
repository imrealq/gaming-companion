import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWikiCore, WikiCoreError, type WikiCore } from '../../src/index.js';
import { dbPath } from '../../src/paths.js';
import { openDb, setMeta } from '../../src/store/db.js';
import { createFixtureDb, FakeEmbedder } from '../../src/testing/index.js';

let fixture: ReturnType<typeof createFixtureDb>;
let core: WikiCore;
const embedder = new FakeEmbedder();

beforeAll(() => {
  fixture = createFixtureDb();
  core = createWikiCore({ dataDir: fixture.dataDir, retriever: 'fixture', embedder });
});
afterAll(() => {
  core.close();
  fixture.cleanup();
});

describe('PictureReader', () => {
  it('returns pictures keyed by the names as given, matching titles case-insensitively', async () => {
    const pictures = await core.pictures.getPictures(['Rope', 'rope', 'Log', 'Nope']);
    expect([...pictures.keys()]).toEqual(['Rope', 'rope', 'Log']);
    const rope = pictures.get('Rope')!;
    expect(rope).toMatchObject({
      name: 'Rope', pageTitle: 'Rope', fileName: 'Rope.png', mime: 'image/png', width: 64, height: 64,
      descriptionUrl: 'https://dontstarve.wiki.gg/wiki/File:Rope.png',
    });
    expect(rope.data.length).toBeGreaterThan(0);
    expect(pictures.get('rope')!.pageTitle).toBe('Rope');
  });

  it('resolves aliases to the target page picture', async () => {
    const pictures = await core.pictures.getPictures(['Board', 'Deerclops']);
    expect(pictures.get('Board')).toMatchObject({ pageTitle: 'Boards', fileName: 'Boards.png' });
    expect(pictures.has('Deerclops')).toBe(false); // Deerclops/DST has no picture in the fixture
  });

  it('treats _ as a space', async () => {
    const pictures = await core.pictures.getPictures(['Science_Machine']);
    expect(pictures.get('Science_Machine')).toMatchObject({ pageTitle: 'Science Machine' });
  });

  it('returns an empty map on a v1 file', async () => {
    const v1 = createFixtureDb();
    const db = openDb(dbPath(v1.dataDir, 'dst'));
    db.exec('DROP TABLE page_pictures; DROP TABLE picture_files;');
    setMeta(db, 'schema_version', '1');
    db.close();
    const old = createWikiCore({ dataDir: v1.dataDir, retriever: 'fixture', embedder });
    try {
      expect((await old.pictures.getPictures(['Rope'])).size).toBe(0);
    }
    finally {
      old.close();
      v1.cleanup();
    }
  });

  it('throws no_data without a wiki.db', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-nodata-'));
    const empty = createWikiCore({ dataDir: dir, retriever: 'fixture', embedder });
    try {
      const error = await empty.pictures.getPictures(['Rope']).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(WikiCoreError);
      expect((error as WikiCoreError).code).toBe('no_data');
    }
    finally {
      empty.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('matches exact titles only', async () => {
    const pictures = await core.pictures.getPictures(['Ropes', 'Rop', 'dig up with a shovel', 'Rope (item)', '', '   ']);
    expect(pictures.size).toBe(0);
  });

  it('trims the name after turning _ into spaces', async () => {
    expect((await core.pictures.getPictures(['Rope_'])).get('Rope_')).toMatchObject({ pageTitle: 'Rope' });
  });

  it('returns nothing for a page without a picture or with no downloaded bytes', async () => {
    expect((await core.pictures.getPictures(['Winter'])).size).toBe(0);
    const dir = createFixtureDb();
    const db = openDb(dbPath(dir.dataDir, 'dst'));
    db.prepare('UPDATE picture_files SET data = NULL WHERE file_name = \'Rope.png\'').run();
    db.close();
    const other = createWikiCore({ dataDir: dir.dataDir, retriever: 'fixture', embedder });
    try {
      expect((await other.pictures.getPictures(['Rope'])).size).toBe(0);
    }
    finally {
      other.close();
      dir.cleanup();
    }
  });
});
