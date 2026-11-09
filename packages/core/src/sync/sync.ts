import fs from 'node:fs';
import path from 'node:path';
import type { Embedder } from '../embed/embedder.js';
import { PICTURE_FIELDS } from '../games.js';
import { dbPath, lockPath, stagingPath, type Game } from '../paths.js';
import type { PictureSource } from '../source/picture-source.js';
import { WikiSourceError, type FetchedPage, type ListedPage, type WikiSource } from '../source/wiki-source.js';
import { parseExclusivity, wikitextToText } from '../source/wikitext.js';
import { assertCompatible, createSchema, hasPictures, migrateToV2, openDb, setMeta, type Db, type EmbeddingSpec } from '../store/db.js';
import {
  deletePage, deleteSkipped, setAliases, setVector, upsertPage, upsertSkipped, type AliasKind,
} from '../store/pages.js';
import { pictureCounts } from '../store/pictures.js';
import { acquireLock } from './lock.js';
import { embeddingText, splitPassages, type SplitPassage } from './passages.js';
import { syncPictures } from './pictures.js';

const FETCH_BATCH = 50;
const EMBED_BATCH = 32;
const SHADOW_MIN_LENGTH = 500;
const DST = 'Don\'t Starve Together';

export interface SyncOptions {
  dataDir: string;
  game?: Game;
  source: WikiSource;
  /** Metadata and thumbnails for games with picture fields (spec 006). Without it, no picture step. */
  pictureSource?: PictureSource;
  embedder: Embedder;
  /** Delete any staging file and start from an empty DB. */
  rebuild?: boolean;
  /** Fetch only the first `limit` changed pages. */
  limit?: number;
  onProgress?: (message: string) => void;
}

export type SyncStatus = 'completed' | 'completed_with_errors';

export interface SyncSummary {
  syncId: number;
  status: SyncStatus;
  added: number;
  updated: number;
  removed: number;
  failed: number;
  skipped: number;
  vectorsMissing: number;
  /** Spec 006: files with current bytes, and files still waiting for them. 0 for games without pictures. */
  picturesStored: number;
  picturesFailed: number;
  failures: { title: string; error: string }[];
}

/** Opens `wiki.db.staging`: resumes it, or copies `wiki.db` into it, or creates it empty (research R6).
 *  `rebuild` discards staging and starts empty. */
function openStaging(staging: string, live: string, spec: EmbeddingSpec, rebuild: boolean): Db {
  if (rebuild) fs.rmSync(staging, { force: true });
  else if (!fs.existsSync(staging) && fs.existsSync(live)) {
    const tmp = `${staging}.tmp`;
    fs.rmSync(tmp, { force: true });
    const source = openDb(live, { readonly: true });
    try {
      source.prepare('VACUUM INTO ?').run(tmp);
    }
    finally {
      source.close();
    }
    fs.renameSync(tmp, staging);
  }
  const isNew = !fs.existsSync(staging);
  const db = openDb(staging);
  try {
    if (isNew) createSchema(db, spec);
    else {
      assertCompatible(db, spec);
      if (!hasPictures(db)) migrateToV2(db);
    }
  }
  catch (error) {
    db.close();
    throw error;
  }
  return db;
}

function startRun(db: Db): number {
  const running = db.prepare('SELECT id FROM sync_runs WHERE status = \'running\' ORDER BY id DESC LIMIT 1')
    .pluck().get() as number | undefined;
  if (running !== undefined) return running;
  return Number(db.prepare('INSERT INTO sync_runs (started_at, status) VALUES (?, \'running\')')
    .run(new Date().toISOString()).lastInsertRowid);
}

function addCounts(db: Db, syncId: number, counts: { added?: number; updated?: number; removed?: number }): void {
  db.prepare(`
    UPDATE sync_runs SET pages_added = pages_added + ?, pages_updated = pages_updated + ?,
      pages_removed = pages_removed + ? WHERE id = ?
  `).run(counts.added ?? 0, counts.updated ?? 0, counts.removed ?? 0, syncId);
}

const count = (db: Db, sql: string, ...params: unknown[]) => db.prepare(sql).pluck().get(...params) as number;

export async function runSync(options: SyncOptions): Promise<SyncSummary> {
  const game = options.game ?? 'dst';
  const progress = options.onProgress ?? (() => undefined);
  const live = dbPath(options.dataDir, game);
  const staging = stagingPath(options.dataDir, game);
  fs.mkdirSync(path.dirname(live), { recursive: true });

  const lock = acquireLock(lockPath(options.dataDir, game), { warn: progress });
  try {
    const spec = { embeddingModel: options.embedder.model, embeddingDim: options.embedder.dimension };
    const db = openStaging(staging, live, spec, options.rebuild ?? false);
    let summary: SyncSummary;
    try {
      const syncId = startRun(db);
      progress(`Sync #${syncId} running in ${staging}`);
      await syncPages(db, syncId, options, progress);
      const fields = PICTURE_FIELDS[game];
      const pictures = fields !== null && options.pictureSource !== undefined;
      if (pictures) await syncPictures(db, fields, options.pictureSource!, progress);
      await fillVectors(db, options.embedder, progress);
      summary = finish(db, syncId, pictures);
      const integrity = db.pragma('integrity_check', { simple: true }) as string;
      if (integrity !== 'ok') throw new Error(`Integrity check failed: ${integrity}`);
    }
    finally {
      db.close();
    }
    fs.renameSync(staging, live);
    return summary;
  }
  finally {
    lock.release();
  }
}

async function syncPages(db: Db, syncId: number, options: SyncOptions, progress: (m: string) => void) {
  const listing = await options.source.listPages();
  const articles = listing.filter(p => !p.isRedirect);
  const byTitle = new Map(articles.map(p => [p.title, p]));
  // Research R1 rule 2: a base page is shadowed by a substantial `X/DST` page.
  const isShadowed = (p: ListedPage) =>
    !p.title.endsWith('/DST') && (byTitle.get(`${p.title}/DST`)?.length ?? 0) > SHADOW_MIN_LENGTH;

  const stored = new Map(db.prepare('SELECT page_id, revision_id FROM pages').raw().all() as [number, number][]);
  const skipped = new Map((db.prepare('SELECT page_id, revision_id, reason FROM skipped_pages').all() as
    { page_id: number; revision_id: number; reason: string }[]).map(r => [r.page_id, r]));
  const listed = new Set(articles.map(p => p.pageId));

  let removed = 0;
  db.transaction(() => {
    for (const pageId of stored.keys()) {
      if (!listed.has(pageId)) {
        deletePage(db, pageId);
        removed++;
      }
    }
    for (const pageId of skipped.keys()) if (!listed.has(pageId)) deleteSkipped(db, pageId);
    for (const p of articles.filter(isShadowed)) {
      if (stored.has(p.pageId)) {
        deletePage(db, p.pageId);
        removed++;
      }
      upsertSkipped(db, { pageId: p.pageId, title: p.title, revisionId: p.lastRevId, reason: 'shadowed' });
    }
    addCounts(db, syncId, { removed });
  })();

  // A page previously skipped as `shadowed` has no stored content, so it is fetched once unshadowed.
  const knownRevision = (pageId: number) =>
    stored.get(pageId) ?? (skipped.get(pageId)?.reason === 'other_game' ? skipped.get(pageId)!.revision_id : undefined);
  let toFetch = articles.filter(p => !isShadowed(p) && knownRevision(p.pageId) !== p.lastRevId);
  if (options.limit !== undefined) toFetch = toFetch.slice(0, options.limit);
  progress(`Listed ${listing.length} pages: ${toFetch.length} to fetch, ${removed} removed`);

  const batches: ListedPage[][] = [];
  for (let i = 0; i < toFetch.length; i += FETCH_BATCH) batches.push(toFetch.slice(i, i + FETCH_BATCH));
  // Fetch the next batch while the current one is converted and written.
  const start = (batch: ListedPage[]) => options.source.fetchPages(batch.map(p => p.pageId))
    .then(pages => ({ pages }), (error: unknown) => ({ error }));
  let next = batches.length > 0 ? start(batches[0]!) : undefined;
  for (const [i, batch] of batches.entries()) {
    const result = await next!;
    if ('error' in result && !(result.error instanceof WikiSourceError)) throw result.error;
    next = i + 1 < batches.length ? start(batches[i + 1]!) : undefined;
    if ('error' in result) {
      const message = (result.error as WikiSourceError).message;
      const insert = db.prepare('INSERT INTO sync_failures (sync_id, title, error) VALUES (?, ?, ?)');
      db.transaction(() => batch.forEach(p => insert.run(syncId, p.title, message)))();
      progress(`Batch ${i + 1}/${batches.length} failed: ${message}`);
      continue;
    }
    const prepared = await Promise.all(result.pages.map(async page => ({ page, passages: await prepare(page) })));
    writeBatch(db, syncId, prepared);
    progress(`Batch ${i + 1}/${batches.length} written`);
  }

  writeAliases(db, listing, byTitle, isShadowed);
}

/** Research R1 rules 1, 3, 4: null when the page applies to another game only. */
async function prepare(page: FetchedPage): Promise<{ text: string; passages: SplitPassage[] } | null> {
  const games = parseExclusivity(page.wikitext);
  if (!page.title.endsWith('/DST') && games !== null && !games.includes(DST)) return null;
  const text = wikitextToText(page.wikitext);
  return { text, passages: await splitPassages(text) };
}

function writeBatch(
  db: Db,
  syncId: number,
  prepared: { page: FetchedPage; passages: { text: string; passages: SplitPassage[] } | null }[],
): void {
  const exists = db.prepare('SELECT 1 FROM pages WHERE page_id = ?').pluck();
  const clearFailure = db.prepare('DELETE FROM sync_failures WHERE sync_id = ? AND title = ?');
  const syncedAt = new Date().toISOString();
  db.transaction(() => {
    const counts = { added: 0, updated: 0, removed: 0 };
    for (const { page, passages } of prepared) {
      const wasStored = exists.get(page.pageId) !== undefined;
      clearFailure.run(syncId, page.title);
      if (passages === null) {
        if (wasStored) {
          deletePage(db, page.pageId);
          counts.removed++;
        }
        upsertSkipped(db, { pageId: page.pageId, title: page.title, revisionId: page.revisionId, reason: 'other_game' });
        continue;
      }
      upsertPage(db, {
        pageId: page.pageId,
        title: page.title,
        url: page.url,
        revisionId: page.revisionId,
        revisionTime: page.revisionTime,
        wikitext: page.wikitext,
        contentText: passages.text,
        syncedAt,
        syncId,
      }, passages.passages);
      deleteSkipped(db, page.pageId);
      counts[wasStored ? 'updated' : 'added']++;
    }
    addCounts(db, syncId, counts);
  })();
}

function writeAliases(
  db: Db,
  listing: ListedPage[],
  byTitle: Map<string, ListedPage>,
  isShadowed: (p: ListedPage) => boolean,
): void {
  const ids = new Map(db.prepare('SELECT title, page_id FROM pages').raw().all() as [string, number][]);
  // A redirect to a shadowed base page points at its `/DST` page.
  const resolve = (title: string) => {
    const page = byTitle.get(title);
    return ids.get(page && isShadowed(page) ? `${title}/DST` : title);
  };
  const aliases: { alias: string; pageId: number | undefined; kind: AliasKind }[] = [
    ...listing.filter(p => p.isRedirect && p.redirectTarget)
      .map(p => ({ alias: p.title, pageId: resolve(p.redirectTarget!), kind: 'redirect' as const })),
    ...listing.filter(p => !p.isRedirect && isShadowed(p))
      .map(p => ({ alias: p.title, pageId: ids.get(`${p.title}/DST`), kind: 'dst_variant' as const })),
  ];
  setAliases(db, aliases.flatMap(a => (a.pageId === undefined ? [] : [{ ...a, pageId: a.pageId }])));
}

/** Embeds every passage that has no vector, 32 at a time with one request in flight. */
async function fillVectors(db: Db, embedder: Embedder, progress: (m: string) => void): Promise<void> {
  const missing = db.prepare(`
    SELECT p.passage_id AS id, g.title, p.section, p.text
    FROM passages p JOIN pages g ON g.page_id = p.page_id
    WHERE p.has_vector = 0 ORDER BY p.passage_id
  `).all() as { id: number; title: string; section: string; text: string }[];
  if (missing.length === 0) return;
  if (!await embedder.isAvailable()) {
    progress(`Embedder ${embedder.model} is unavailable or not pulled: ${missing.length} passages stored without vectors`);
    return;
  }
  for (let i = 0; i < missing.length; i += EMBED_BATCH) {
    const batch = missing.slice(i, i + EMBED_BATCH);
    let vectors: number[][];
    try {
      vectors = await embedder.embedDocuments(batch.map(p => embeddingText(p.title, p.section, p.text)));
    }
    catch (error) {
      progress(`Embedding failed (${error instanceof Error ? error.message : String(error)}); the next sync retries`);
      return;
    }
    db.transaction(() => batch.forEach((p, j) => setVector(db, p.id, vectors[j]!)))();
    progress(`Embedded ${Math.min(i + EMBED_BATCH, missing.length)}/${missing.length} passages`);
  }
}

function finish(db: Db, syncId: number, pictures: boolean): SyncSummary {
  const failures = db.prepare('SELECT title, error FROM sync_failures WHERE sync_id = ? ORDER BY rowid')
    .all(syncId) as { title: string; error: string }[];
  const skipped = count(db, 'SELECT COUNT(*) FROM skipped_pages');
  const vectorsMissing = count(db, 'SELECT COUNT(*) FROM passages WHERE has_vector = 0');
  const picture = pictures ? pictureCounts(db) : { stored: 0, failed: 0 };
  const status: SyncStatus = failures.length > 0 || vectorsMissing > 0 || picture.failed > 0
    ? 'completed_with_errors'
    : 'completed';
  db.transaction(() => {
    db.prepare(`
      UPDATE sync_runs SET status = ?, finished_at = ?, pages_failed = ?, pages_skipped = ?, vectors_missing = ?
      WHERE id = ?
    `).run(status, new Date().toISOString(), failures.length, skipped, vectorsMissing, syncId);
    setMeta(db, 'last_completed_sync_id', String(syncId));
  })();
  const row = db.prepare('SELECT pages_added, pages_updated, pages_removed FROM sync_runs WHERE id = ?')
    .get(syncId) as { pages_added: number; pages_updated: number; pages_removed: number };
  return {
    syncId,
    status,
    added: row.pages_added,
    updated: row.pages_updated,
    removed: row.pages_removed,
    failed: failures.length,
    skipped,
    vectorsMissing,
    picturesStored: picture.stored,
    picturesFailed: picture.failed,
    failures,
  };
}
