import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dbPath } from '../../src/paths.js';
import type { FileInfo, PictureSource } from '../../src/source/picture-source.js';
import { pageUrl } from '../../src/source/url.js';
import { WikiSourceError, type FetchedPage, type ListedPage, type WikiSource } from '../../src/source/wiki-source.js';
import { openDb } from '../../src/store/db.js';
import { runSync } from '../../src/sync/sync.js';
import { FakeEmbedder } from '../../src/testing/index.js';

const fixtureBytes = (name: string) =>
  new Uint8Array(fs.readFileSync(new URL(`../fixtures/mediawiki/${name}`, import.meta.url)));
const PNG = fixtureBytes('thumb-spear.png');
const SVG = fixtureBytes('thumb-fake.svg');

interface UpstreamPage { pageId: number; title: string; revisionId: number; wikitext: string }

class FakeWikiSource implements WikiSource {
  readonly pages = new Map<number, UpstreamPage>();
  fetched: number[] = [];

  constructor(pages: UpstreamPage[]) {
    for (const p of pages) this.pages.set(p.pageId, p);
  }

  listPages(): Promise<ListedPage[]> {
    return Promise.resolve([...this.pages.values()].map(p => ({
      pageId: p.pageId, title: p.title, lastRevId: p.revisionId, length: p.wikitext.length, isRedirect: false,
    })));
  }

  fetchPages(pageIds: number[]): Promise<FetchedPage[]> {
    this.fetched.push(...pageIds);
    return Promise.resolve(pageIds.flatMap((id) => {
      const p = this.pages.get(id);
      return p
        ? [{ pageId: p.pageId, title: p.title, revisionId: p.revisionId, revisionTime: '2026-11-01T00:00:00Z', wikitext: p.wikitext, url: pageUrl(p.title) }]
        : [];
    }));
  }
}

class FakePictureSource implements PictureSource {
  readonly files = new Map<string, { sha1: string; bytes: Uint8Array }>();
  infoCalls: string[][] = [];
  downloads: string[] = [];
  failing = new Set<string>();

  set(fileName: string, sha1: string, bytes: Uint8Array = PNG): void {
    this.files.set(fileName, { sha1, bytes });
  }

  private url(fileName: string): string {
    return `https://wiki.test/images/${fileName.replace(/ /g, '_')}`;
  }

  fetchFileInfo(fileNames: string[]): Promise<FileInfo[]> {
    this.infoCalls.push(fileNames);
    return Promise.resolve(fileNames.flatMap((fileName) => {
      const file = this.files.get(fileName);
      return file
        ? [{
            fileName, url: this.url(fileName), thumbUrl: this.url(fileName),
            descriptionUrl: `https://wiki.test/wiki/File:${fileName.replace(/ /g, '_')}`,
            width: 64, height: 64, thumbWidth: 64, thumbHeight: 64, mime: 'image/png', sha1: file.sha1,
            uploadedAt: '2023-07-28T04:06:15Z',
          }]
        : [];
    }));
  }

  fetchThumbnail(url: string): Promise<Uint8Array> {
    this.downloads.push(url);
    const name = decodeURIComponent(url.split('/').pop()!).replace(/_/g, ' ');
    if (this.failing.has(name)) return Promise.reject(new WikiSourceError('HTTP 500 after 8 attempts'));
    return Promise.resolve(this.files.get(name)!.bytes);
  }
}

const infobox = (file: string) => `{{Object Infobox\n|icon = ${file}\n}}\nBody text.`;

function upstreamWithPictures(): UpstreamPage[] {
  return [
    { pageId: 1, title: 'Spear', revisionId: 10, wikitext: infobox('Spear.png') },
    { pageId: 2, title: 'Twigs', revisionId: 11, wikitext: infobox('Twigs.png') },
    { pageId: 3, title: 'Spider', revisionId: 12, wikitext: '{{Object Infobox\n|image = File:Spider Build.png\n}}\nSpiders.' },
    { pageId: 4, title: 'Winter', revisionId: 13, wikitext: 'A season without an infobox.' },
  ];
}

function picturesFor(source: FakePictureSource): void {
  source.set('Spear.png', 'sha-spear');
  source.set('Twigs.png', 'sha-twigs');
  source.set('Spider Build.png', 'sha-spider');
}

let dataDir: string;
let wiki: FakeWikiSource;
let pictures: FakePictureSource;
const embedder = new FakeEmbedder();

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-pictures-'));
  wiki = new FakeWikiSource(upstreamWithPictures());
  pictures = new FakePictureSource();
  picturesFor(pictures);
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

const sync = (options: { pictureSource?: PictureSource } = { pictureSource: pictures }) =>
  runSync({ dataDir, source: wiki, embedder, ...options });

function query<T>(sql: string): T[] {
  const db = openDb(dbPath(dataDir, 'dst'), { readonly: true });
  try {
    return db.prepare(sql).all() as T[];
  }
  finally {
    db.close();
  }
}

describe('picture sync', () => {
  it('first sync stores one picture per page with an infobox picture', async () => {
    const summary = await sync();
    expect(summary).toMatchObject({ status: 'completed', picturesStored: 3, picturesFailed: 0 });
    expect(query('SELECT page_id, revision_id, field, file_name FROM page_pictures ORDER BY page_id')).toEqual([
      { page_id: 1, revision_id: 10, field: 'icon', file_name: 'Spear.png' },
      { page_id: 2, revision_id: 11, field: 'icon', file_name: 'Twigs.png' },
      { page_id: 3, revision_id: 12, field: 'image', file_name: 'Spider Build.png' },
    ]);
    const files = query<{ file_name: string; data: Buffer; data_mime: string; sha1: string; fetched_sha1: string; description_url: string }>(
      'SELECT * FROM picture_files ORDER BY file_name',
    );
    expect(files.map(f => f.file_name)).toEqual(['Spear.png', 'Spider Build.png', 'Twigs.png']);
    for (const f of files) {
      expect(f.data.length).toBeGreaterThan(0);
      expect(f.data_mime).toBe('image/png');
      expect(f.fetched_sha1).toBe(f.sha1);
    }
    expect(files[0]!.description_url).toBe('https://wiki.test/wiki/File:Spear.png');
  });

  it('does not store an SVG or an oversized download, and counts them as failed', async () => {
    pictures.set('Spear.png', 'sha-spear', SVG);
    const big = new Uint8Array(524_289);
    big.set(PNG);
    pictures.set('Twigs.png', 'sha-twigs', big);
    const summary = await sync();
    expect(summary).toMatchObject({ status: 'completed_with_errors', picturesStored: 1, picturesFailed: 2 });
    expect(query('SELECT file_name FROM picture_files WHERE data IS NULL ORDER BY file_name'))
      .toEqual([{ file_name: 'Spear.png' }, { file_name: 'Twigs.png' }]);
  });

  it('keeps no file row for a file missing upstream', async () => {
    pictures.files.delete('Twigs.png');
    const summary = await sync();
    expect(summary).toMatchObject({ status: 'completed', picturesStored: 2, picturesFailed: 0 });
    expect(query('SELECT file_name FROM picture_files WHERE file_name = \'Twigs.png\'')).toEqual([]);
  });
});
