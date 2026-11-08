import type { Db } from './db.js';

// Reads and writes only. Search queries over passages_fts / passage_vectors are maintainer-owned.

export interface PageInput {
  pageId: number;
  title: string;
  url: string;
  revisionId: number;
  revisionTime: string;
  wikitext: string;
  contentText: string;
  syncedAt: string;
  syncId: number;
}

export interface PassageInput {
  section: string;
  text: string;
  /** null or absent: stored without a vector (`has_vector = 0`). */
  embedding?: number[] | null;
}

export interface PageRow {
  pageId: number;
  title: string;
  url: string;
  revisionId: number;
  revisionTime: string;
  contentText: string;
  syncedAt: string;
}

export type AliasKind = 'redirect' | 'dst_variant';
export type SkipReason = 'other_game' | 'shadowed';

export function vectorBlob(embedding: number[]): Buffer {
  return Buffer.from(new Float32Array(embedding).buffer);
}

function deletePassages(db: Db, pageId: number): void {
  const ids = db.prepare('SELECT passage_id FROM passages WHERE page_id = ?').pluck().all(pageId) as number[];
  const deleteFts = db.prepare('DELETE FROM passages_fts WHERE rowid = ?');
  const deleteVector = db.prepare('DELETE FROM passage_vectors WHERE passage_id = ?');
  for (const id of ids) {
    deleteFts.run(id);
    deleteVector.run(BigInt(id));
  }
  db.prepare('DELETE FROM passages WHERE page_id = ?').run(pageId);
}

/** Writes the page and replaces its passages, FTS rows and vectors, in one transaction. */
export function upsertPage(db: Db, page: PageInput, passages: PassageInput[]): void {
  db.transaction(() => {
    // A page renamed upstream can leave another page_id holding the same title.
    const clash = db.prepare('SELECT page_id FROM pages WHERE title = ? AND page_id <> ?')
      .pluck().get(page.title, page.pageId) as number | undefined;
    if (clash !== undefined) deletePage(db, clash);

    deletePassages(db, page.pageId);
    db.prepare(`
      INSERT INTO pages (page_id, title, url, revision_id, revision_time, wikitext, content_text, synced_at, sync_id)
      VALUES (@pageId, @title, @url, @revisionId, @revisionTime, @wikitext, @contentText, @syncedAt, @syncId)
      ON CONFLICT(page_id) DO UPDATE SET
        title = excluded.title, url = excluded.url, revision_id = excluded.revision_id,
        revision_time = excluded.revision_time, wikitext = excluded.wikitext,
        content_text = excluded.content_text, synced_at = excluded.synced_at, sync_id = excluded.sync_id
    `).run(page);

    const insertPassage = db.prepare(
      'INSERT INTO passages (page_id, ordinal, section, text, has_vector) VALUES (?, ?, ?, ?, ?)',
    );
    const insertFts = db.prepare('INSERT INTO passages_fts (rowid, title, section, text) VALUES (?, ?, ?, ?)');
    passages.forEach((passage, ordinal) => {
      const hasVector = passage.embedding ? 1 : 0;
      const { lastInsertRowid } = insertPassage.run(page.pageId, ordinal, passage.section, passage.text, hasVector);
      insertFts.run(lastInsertRowid, page.title, passage.section, passage.text);
      if (passage.embedding) setVector(db, Number(lastInsertRowid), passage.embedding);
    });
  })();
}

export function setVector(db: Db, passageId: number, embedding: number[]): void {
  db.prepare('INSERT OR REPLACE INTO passage_vectors (passage_id, embedding) VALUES (?, ?)')
    .run(BigInt(passageId), vectorBlob(embedding));
  db.prepare('UPDATE passages SET has_vector = 1 WHERE passage_id = ?').run(passageId);
}

export function deletePage(db: Db, pageId: number): void {
  db.transaction(() => {
    deletePassages(db, pageId);
    db.prepare('DELETE FROM pages WHERE page_id = ?').run(pageId);
  })();
}

/** Replaces every alias. Aliases whose target page is not stored are dropped. */
export function setAliases(db: Db, aliases: { alias: string; pageId: number; kind: AliasKind }[]): void {
  db.transaction(() => {
    db.prepare('DELETE FROM aliases').run();
    const insert = db.prepare(`
      INSERT OR IGNORE INTO aliases (alias, page_id, kind)
      SELECT ?, page_id, ? FROM pages WHERE page_id = ?
    `);
    for (const a of aliases) insert.run(a.alias, a.kind, a.pageId);
  })();
}

export function upsertSkipped(
  db: Db,
  skipped: { pageId: number; title: string; revisionId: number; reason: SkipReason },
): void {
  db.prepare(`
    INSERT INTO skipped_pages (page_id, title, revision_id, reason) VALUES (@pageId, @title, @revisionId, @reason)
    ON CONFLICT(page_id) DO UPDATE SET
      title = excluded.title, revision_id = excluded.revision_id, reason = excluded.reason
  `).run(skipped);
}

export function deleteSkipped(db: Db, pageId: number): void {
  db.prepare('DELETE FROM skipped_pages WHERE page_id = ?').run(pageId);
}

/** Stored revision of every known page, over both `pages` and `skipped_pages`. */
export function listRevisions(db: Db): Map<number, number> {
  const rows = db.prepare(`
    SELECT page_id AS pageId, revision_id AS revisionId FROM pages
    UNION ALL SELECT page_id, revision_id FROM skipped_pages
  `).all() as { pageId: number; revisionId: number }[];
  return new Map(rows.map(r => [r.pageId, r.revisionId]));
}

export function getPageRow(db: Db, pageId: number): PageRow | undefined {
  return db.prepare(`
    SELECT page_id AS pageId, title, url, revision_id AS revisionId, revision_time AS revisionTime,
           content_text AS contentText, synced_at AS syncedAt
    FROM pages WHERE page_id = ?
  `).get(pageId) as PageRow | undefined;
}

/** Case-insensitive match on `pages.title`, then on `aliases.alias`. */
export function findTitle(db: Db, title: string): { pageId: number; resolvedFrom?: string } | undefined {
  const page = db.prepare('SELECT page_id FROM pages WHERE title = ? COLLATE NOCASE')
    .pluck().get(title) as number | undefined;
  if (page !== undefined) return { pageId: page };
  const alias = db.prepare('SELECT page_id AS pageId, alias FROM aliases WHERE alias = ? COLLATE NOCASE')
    .get(title) as { pageId: number; alias: string } | undefined;
  return alias && { pageId: alias.pageId, resolvedFrom: alias.alias };
}
