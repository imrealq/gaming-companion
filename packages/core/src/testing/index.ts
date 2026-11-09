import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FakeEmbedder, hashEmbed } from '../embed/fake.js';
import { dbPath } from '../paths.js';
import { createSchema, openDb, setMeta, SOURCE_BASE_URL } from '../store/db.js';
import { pageUrl } from '../source/url.js';
import { setAliases, upsertPage } from '../store/pages.js';

export { FakeEmbedder };

interface FixturePage {
  pageId: number;
  title: string;
  revisionId: number;
  revisionTime: string;
  sections: { section: string; text: string }[];
}

interface FixtureWiki {
  pages: FixturePage[];
  aliases: { alias: string; target: string; kind: 'redirect' | 'dst_variant' }[];
}

/** A 2×2 PNG, generated (not wiki art). Stored for the fixture pages below (spec 006). */
const FIXTURE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGM4YWQERAwQCgAjNgSxRnwWMwAAAABJRU5ErkJggg==', 'base64');
const FIXTURE_PICTURES = ['Boards', 'Log', 'Rope', 'Science Machine'];

function loadFixtureWiki(): FixtureWiki {
  const file = new URL('fixtures/wiki/pages.json', import.meta.url);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as FixtureWiki;
}

function sectionsToText(sections: FixturePage['sections']): string {
  return sections.map(s => (s.section ? `${s.section}\n${s.text}` : s.text)).join('\n\n');
}

/** Writes a complete `wiki.db` built from the bundled fixture wiki into a new temp `dataDir`. */
export function createFixtureDb(): { dataDir: string; cleanup: () => void } {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-fixture-'));
  const file = dbPath(dataDir, 'dst');
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const embedder = new FakeEmbedder();
  const wiki = loadFixtureWiki();
  const db = openDb(file);
  try {
    createSchema(db, { embeddingModel: embedder.model, embeddingDim: embedder.dimension });
    const now = new Date().toISOString();
    const syncId = Number(db.prepare(
      'INSERT INTO sync_runs (started_at, finished_at, status, pages_added) VALUES (?, ?, \'completed\', ?)',
    ).run(now, now, wiki.pages.length).lastInsertRowid);

    for (const page of wiki.pages) {
      const contentText = sectionsToText(page.sections);
      upsertPage(db, {
        pageId: page.pageId,
        title: page.title,
        url: pageUrl(page.title),
        revisionId: page.revisionId,
        revisionTime: page.revisionTime,
        wikitext: page.sections.map(s => (s.section ? `== ${s.section} ==\n${s.text}` : s.text)).join('\n\n'),
        contentText,
        syncedAt: now,
        syncId,
      }, page.sections.map(s => ({ ...s, embedding: hashEmbed(`${page.title} ${s.text}`) })));
    }

    const ids = new Map(wiki.pages.map(p => [p.title, p.pageId]));
    setAliases(db, wiki.aliases.map(a => ({ alias: a.alias, kind: a.kind, pageId: ids.get(a.target)! })));
    const files = db.prepare(`
      INSERT INTO picture_files (file_name, url, thumb_url, description_url, width, height, thumb_width, thumb_height,
        mime, sha1, uploaded_at, data, data_mime, fetched_sha1)
      VALUES (?, ?, ?, ?, 64, 64, 64, 64, 'image/png', ?, ?, ?, 'image/png', ?)
    `);
    const pagePictures = db.prepare('INSERT INTO page_pictures (page_id, revision_id, field, file_name) VALUES (?, ?, \'icon\', ?)');
    for (const title of FIXTURE_PICTURES) {
      const page = wiki.pages.find(p => p.title === title)!;
      const fileName = `${title}.png`;
      const slug = fileName.replace(/ /g, '_');
      const sha1 = `fixture-${slug}`;
      files.run(fileName, `${SOURCE_BASE_URL}/images/${slug}`, `${SOURCE_BASE_URL}/images/${slug}`,
        `${SOURCE_BASE_URL}/wiki/File:${slug}`, sha1, now, FIXTURE_PNG, sha1);
      pagePictures.run(page.pageId, page.revisionId, fileName);
    }
    setMeta(db, 'last_completed_sync_id', String(syncId));
  }
  finally {
    db.close();
  }

  return {
    dataDir,
    cleanup: () => fs.rmSync(dataDir, { recursive: true, force: true }),
  };
}
